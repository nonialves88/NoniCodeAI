import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { agenteClaude, agenteGemini, localizar, type Ajustes } from "./agentes.js";
import type { Contexto } from "./nucleo.js";

const FALSO = resolve("testes/programa-falso.mjs");
const falso = (modo: string) => ({ exe: process.execPath, antes: [FALSO, modo] });

function ajustes(t: TestContext, modo: string, extra: Partial<Ajustes> = {}): Ajustes {
  const pasta = realpathSync(mkdtempSync(join(tmpdir(), "agente-")));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  return { pasta, programa: falso(modo), ...extra };
}

const contexto = (sinal = new AbortController().signal): Contexto => ({
  sinal,
  escrever: async () => {},
  mensagens: [
    { autor: "dono", texto: "o que e isto?" },
    { autor: "claude", texto: "um projeto" },
  ],
});

const esperar = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms));

test("claude recebe as travas de leitura e o pedido pela entrada", async (t) => {
  const a = ajustes(t, "claude");
  const lido = JSON.parse(await agenteClaude(a).responder(contexto()));

  assert.deepEqual(lido.args, [
    "-p", "--output-format", "json", "--permission-mode", "dontAsk",
    "--allowedTools", "Read,Grep,Glob", "--tools", "Read,Grep,Glob",
    "--strict-mcp-config", "--safe-mode", "--restricted",
  ]);
  assert.match(lido.entrada, /o que e isto\?/);
  assert.match(lido.entrada, /um projeto/);
  assert.equal(lido.pasta, a.pasta);
});

test("gemini recebe a politica de leitura, mesmo com aviso antes do JSON", async (t) => {
  const a = ajustes(t, "gemini");
  const lido = JSON.parse(await agenteGemini(a).responder(contexto()));

  assert.deepEqual(lido.args.slice(0, -1), [
    "-o", "json", "--approval-mode", "plan", "--allowed-mcp-server-names", "nenhum",
    "--extensions", "none", "--admin-policy", resolve("config/gemini-leitura.toml"),
    "--include-directories", a.pasta, "-p",
  ]);
  assert.match(readFileSync("config/gemini-leitura.toml", "utf8"), /toolName = "\*"\r?\ndecision = "deny"/);
  assert.match(lido.args.at(-1), /o que e isto\?/);
});

// Aberto na pasta do projeto, o Gemini executa os ganchos do .gemini/settings.json dela, apesar da politica.
test("gemini abre numa pasta vazia, que some depois, e recebe o projeto so para leitura", async (t) => {
  const a = ajustes(t, "gemini");
  const lido = JSON.parse(await agenteGemini(a).responder(contexto()));

  assert.notEqual(lido.pasta, a.pasta);
  assert.equal(existsSync(lido.pasta), false);
  assert.ok(lido.args.at(-1).includes(a.pasta));
});

test("gemini recusa pasta com virgula, que ele leria como duas", async (t) => {
  const a = ajustes(t, "gemini", { pasta: "/projetos/um,dois" });

  assert.equal(await agenteGemini(a).responder(contexto()), "(nao respondi: o Gemini nao aceita pasta com virgula no nome)");
});

test("gemini nao roda se a politica de leitura sumiu", async (t) => {
  const resposta = await agenteGemini(ajustes(t, "gemini"), "nao-existe.toml").responder(contexto());

  assert.equal(resposta, "(nao respondi: falta o arquivo da trava de leitura)");
});

test("gemini nao recebe um pedido grande demais para a linha de comando", async (t) => {
  const grande: Contexto = { ...contexto(), mensagens: [{ autor: "dono", texto: "a".repeat(40_000) }] };
  const resposta = await agenteGemini(ajustes(t, "gemini")).responder(grande);

  assert.equal(resposta, "(nao respondi: o pedido ficou grande demais)");
});

test("erro do programa vira motivo curto, sem repetir o texto dele", async (t) => {
  const resposta = await agenteClaude(ajustes(t, "erro")).responder(contexto());

  assert.equal(resposta, "(nao respondi: o login precisa ser refeito no proprio programa)");
});

test("programa que nao existe vira motivo curto", async (t) => {
  const a = ajustes(t, "claude", { programa: { exe: "programa-que-nao-existe-123" } });

  assert.equal(await agenteClaude(a).responder(contexto()), "(nao respondi: nao consegui abrir o programa)");
});

test("tempo esgotado encerra o programa e os filhos dele", async (t) => {
  const a = ajustes(t, "preso", { tempoMs: 700 });

  assert.equal(await agenteClaude(a).responder(contexto()), "(nao respondi: passou do tempo maximo)");
  await esperar(1500);
  assert.equal(existsSync(join(a.pasta, "neto.txt")), false);
});

test("cancelar encerra o programa e os filhos dele", async (t) => {
  const a = ajustes(t, "preso");
  const controle = new AbortController();
  const resposta = agenteClaude(a).responder(contexto(controle.signal));
  const recusada = assert.rejects(resposta, { name: "AbortError" });

  while (!existsSync(join(a.pasta, "comecou.txt"))) await esperar(50);
  controle.abort();
  await recusada;
  await esperar(2000);
  assert.equal(existsSync(join(a.pasta, "neto.txt")), false);
});

test("conversa longa perde as falas antigas, nunca o pedido atual", async (t) => {
  const longa: Contexto = {
    ...contexto(),
    mensagens: [
      { autor: "dono", texto: "ANTIGA " + "a".repeat(20_000) },
      { autor: "claude", texto: "RECENTE " + "b".repeat(15_000) },
      { autor: "dono", texto: "PEDIDO ATUAL" },
      { autor: "claude", texto: "RESPOSTA ATUAL" },
    ],
  };
  const pedido = JSON.parse(await agenteGemini(ajustes(t, "gemini")).responder(longa)).args.at(-1);

  assert.doesNotMatch(pedido, /ANTIGA/);
  assert.match(pedido, /falas mais antigas ficaram de fora/);
  assert.match(pedido, /RECENTE[^]*PEDIDO ATUAL[^]*RESPOSTA ATUAL/);
});

test("aspas contam em dobro no limite, porque o Windows as escapa", async (t) => {
  const aspas: Contexto = { ...contexto(), mensagens: [{ autor: "dono", texto: '"'.repeat(16_000) }] };

  assert.equal(await agenteGemini(ajustes(t, "gemini")).responder(aspas), "(nao respondi: o pedido ficou grande demais)");
});

test("programa ausente vira motivo curto, sem tentar abrir nada", async (t) => {
  const a = ajustes(t, "claude", { programa: null });

  for (const fabrica of [agenteClaude, agenteGemini]) {
    assert.equal(await fabrica(a).responder(contexto()), "(nao respondi: nao encontrei o programa neste computador)");
  }
});

// Nome solto seria procurado tambem na pasta do projeto lido.
test("localiza os programas so por caminho completo, e nunca pela pasta atual", (t) => {
  const { pasta } = ajustes(t, "claude");
  const fim = process.platform === "win32" ? ".exe" : "";
  for (const nome of ["claude", "node", "gemini"]) writeFileSync(join(pasta, nome + fim), "");

  const achados = localizar({ PATH: ["", ".", pasta].join(delimiter), APPDATA: pasta });
  assert.equal(achados.claude?.exe, join(pasta, `claude${fim}`));
  const nada = localizar({ PATH: ["", "."].join(delimiter), APPDATA: pasta });
  assert.deepEqual(nada, { claude: null, gemini: null });
});
