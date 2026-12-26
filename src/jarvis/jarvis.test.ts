import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import type { Programas } from "./agentes.js";
import { mostrar, remendo } from "./remendo.js";
import { Jarvis, type Opcoes, type Pedaco } from "./modelo.js";

interface Registro {
  quem: string;
  args: string[];
  pedido: string;
  pasta: string;
}

function montar(t: TestContext, ajustes: object = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "jarvis-")));
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 10 }));
  const projeto = join(base, "projeto");
  mkdirSync(projeto);
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd: projeto, encoding: "utf8", stdio: "pipe" });
  git("init", "-q");
  writeFileSync(join(projeto, "frete.txt"), "um\ndois\ntres\n");
  writeFileSync(join(projeto, "chave.pem"), "SEGREDO-DO-DONO\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  writeFileSync(join(base, "jarvis.json"), JSON.stringify(ajustes));
  const registro = join(base, "registro.jsonl");
  const falso = (quem: string) => ({ exe: process.execPath, antes: [resolve("testes/equipe-falsa.mjs"), quem, registro] });
  const programas: Programas = { claude: falso("claude"), gemini: falso("gemini"), chatgpt: falso("chatgpt"), buildersbot: falso("buildersbot") };
  const jarvis = new Jarvis({ projeto, ajustes: base, dados: join(base, "dados"), programas });

  const dizer = async (texto: string | Opcoes["prompt"], ferramentas = ["patch"], sinal?: AbortSignal) => {
    const prompt = typeof texto === "string" ? [{ role: "system", content: "x" }, { role: "user", content: [{ type: "text", text: texto }] }] : texto;
    const pedacos: Pedaco[] = [];
    await jarvis.responder({ prompt, tools: ferramentas.map((name) => ({ name })), abortSignal: sinal }, (p) => pedacos.push(p));
    const fala = pedacos.filter((p) => p.type === "text-delta").map((p) => p["delta"]).join("");
    const chamada = pedacos.find((p) => p.type === "tool-call");
    const patch = chamada && (JSON.parse(chamada["input"] as string) as { patchText?: string }).patchText;
    return { pedacos, fala, chamada, patch, fim: (pedacos.at(-1)?.["finishReason"] as { unified: string } | undefined)?.unified };
  };
  const chamados = (): Registro[] =>
    existsSync(registro) ? readFileSync(registro, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Registro) : [];
  return { base, projeto, git, dizer, chamados, programas };
}

test("conversa: o JARVIS escolhe, todos respondem, so replica quem discorda, e ele fecha", async (t) => {
  const { dizer, chamados } = montar(t);
  const { fala, fim } = await dizer("O frete esta certo?");
  for (const parte of ["**Claude**\n\nOpinião do claude.", "**Gemini**", "**ChatGPT**", "Discordo do Claude.", "**JARVIS**\n\nConclusão da equipe."]) {
    assert.ok(fala.includes(parte), `faltou ${parte}`);
  }
  assert.doesNotMatch(fala, /sil[eê]ncio/);
  assert.equal(fim, "stop");
  assert.equal(chamados().length, 8); // plano, 3 respostas, 3 replicas e fecho
  assert.match(chamados().at(-1)?.pedido ?? "", /Discordo do Claude/);
});

test("pergunta simples chama um so, e @agente fala direto, sem plano nem fecho", async (t) => {
  const { dizer, chamados } = montar(t);
  assert.doesNotMatch((await dizer("SO-CLAUDE oi")).fala, /JARVIS|Gemini/);
  assert.equal(chamados().length, 2);
  assert.match((await dizer("@gemini oi")).fala, /^\*\*Gemini\*\*/);
  assert.equal(chamados().length, 3);
});

test("o ChatGPT recebe o retrato sem os segredos, e nao abre a pasta", async (t) => {
  const { dizer, chamados, projeto } = montar(t);
  await dizer("@chatgpt oi");
  const [{ pedido, pasta, args }] = chamados() as [Registro];
  assert.match(pedido, /frete\.txt[\s\S]*um\ndois/);
  assert.doesNotMatch(pedido, /SEGREDO-DO-DONO|chave\.pem/);
  assert.notEqual(pasta, projeto);
  assert.ok(args.includes("shell_tool"));
});

test("o BuildersBot so entra pelo nome, e so recebe as palavras do dono", async (t) => {
  const { dizer, chamados } = montar(t, { botBuilders: "loja" });
  await dizer("@todos oi");
  assert.ok(!chamados().some((c) => c.quem === "buildersbot"));
  await dizer("@buildersbot confira o estoque");
  assert.equal(chamados().at(-1)?.pedido, "confira o estoque");
});

test("quem bate no limite descansa, o motivo aparece e o texto do erro nao", async (t) => {
  const { dizer, chamados } = montar(t);
  const { fala } = await dizer("@claude LIMITE-claude");
  assert.match(fala, /Claude não respondeu: chegou ao limite do plano/);
  assert.doesNotMatch(fala, /segredo-123/);
  assert.match((await dizer("@claude oi")).fala, /volta a tentar em 30 min/);
  assert.equal(chamados().length, 1);
});

test("agente desligado nos ajustes nao e chamado", async (t) => {
  const { dizer, chamados } = montar(t, { agentes: { gemini: false } });
  await dizer("oi");
  assert.ok(!chamados().some((c) => c.quem === "gemini"));
  assert.match((await dizer("@gemini oi")).fala, /desligado nos ajustes/);
});

test("editar: nada muda no projeto, os outros revisam e sai um unico pedido de mudanca", async (t) => {
  const { base, projeto, dizer, chamados } = montar(t);
  writeFileSync(join(projeto, "frete.txt"), "um\ndois\nMEU TRABALHO\n"); // ainda sem commit
  const { fala, chamada, patch, fim } = await dizer("ESCREVA frete.txt dois=>DOIS\nESCREVA novo.txt =>ola");
  assert.equal(chamada?.["toolName"], "patch");
  assert.equal(fim, "tool-calls");
  assert.equal(
    patch,
    "*** Begin Patch\n*** Update File: frete.txt\n@@\n um\n-dois\n+DOIS\n MEU TRABALHO\n*** Add File: novo.txt\n+ola\n*** End Patch",
  );
  assert.ok(fala.includes("```diff\nfrete.txt\n@@\n um\n-dois\n+DOIS\n MEU TRABALHO\nnovo.txt (novo)\n+ola\n```"), fala); // a janela nao mostra a mudanca no pedido
  assert.match(fala, /\*\*Gemini\*\*\n\nVEREDITO: aprovo[\s\S]*\*\*ChatGPT\*\*|\*\*ChatGPT\*\*[\s\S]*\*\*Gemini\*\*/);
  assert.equal(readFileSync(join(projeto, "frete.txt"), "utf8"), "um\ndois\nMEU TRABALHO\n");
  assert.equal(existsSync(join(projeto, "novo.txt")), false);
  const editor = chamados().find((c) => c.args.join(" ").includes("Edit,Write"));
  assert.notEqual(editor?.pasta, projeto);
  assert.deepEqual(readdirSync(join(base, "dados", "copias")).filter((n) => /^\d+$/.test(n)), []);
});

test("mudanca grande aparece cortada, com aviso, e nao volta para os agentes", async (t) => {
  assert.match(mostrar("*** Begin Patch\n*** Add File: a.md\n" + "+```\n".repeat(900) + "*** End Patch"), /^Atenção: .*301 linhas.*\n\n````diff\na\.md \(novo\)\n/);
  const { dizer, chamados } = montar(t);
  const antes = { role: "assistant", content: [{ type: "text", text: "Pronto.\n\n**Para aprovar**\n\n````diff\n+SEGREDO\n````\n\nFim." }] };
  const dono = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
  await dizer([dono("mude"), antes, dono("@claude e agora?")]);
  const visto = JSON.stringify(chamados());
  assert.match(visto, /Pronto\./);
  assert.doesNotMatch(visto, /SEGREDO/);
});

test("problema grave leva a uma correcao so, revisada de novo", async (t) => {
  const { dizer, chamados } = montar(t);
  const { patch } = await dizer("PIORE\nESCREVA frete.txt dois=>RUIM");
  assert.match(patch ?? "", /\+CORRIGIDO/);
  assert.equal(chamados().filter((c) => c.args.join(" ").includes("Edit,Write")).length, 2);
});

test("trecho que se repete no arquivo so e aceito quando aponta o lugar certo", () => {
  const arquivo = { nome: "r.txt", tipo: "mudado" as const, mais: 1, menos: 1, atencao: false };
  const antes = ["a", "b", "c", "a", "b", "c", ""];
  const curto = ["@@ -4,3 +4,3 @@", " a", "-b", "+B", " c"];
  assert.equal(remendo([{ arquivo, antes, linhas: curto }]), null);
  const inteiro = ["@@ -1,6 +1,6 @@", " a", " b", " c", " a", "-b", "+B", " c"];
  assert.match(remendo([{ arquivo, antes, linhas: inteiro }]) ?? "", /\n c\n a\n-b\n\+B\n c\n/);
});

test("no modo Plan a equipe nao edita e diz como fazer", async (t) => {
  const { dizer, chamados } = montar(t);
  const { fala, chamada } = await dizer("ESCREVA frete.txt dois=>DOIS", ["read"]);
  assert.equal(chamada, undefined);
  assert.match(fala, /modo Build/);
  assert.ok(!chamados().some((c) => c.args.join(" ").includes("Edit,Write")));
});

test("so diz que aplicou quando os arquivos mudaram de verdade", async (t) => {
  const { projeto, dizer, chamados } = montar(t);
  const user = { role: "user", content: [{ type: "text", text: "mude" }] };
  const volta = [user, { role: "tool", content: [{ type: "tool-result", output: { type: "json", value: "ok" } }] }];
  await dizer("ESCREVA frete.txt dois=>DOIS");
  const antes = chamados().length;
  assert.match((await dizer(volta)).fala, /Nada foi aplicado/); // a ferramenta disse que deu certo, mas nada mudou
  await dizer("ESCREVA frete.txt dois=>DOIS");
  writeFileSync(join(projeto, "frete.txt"), "um\nDOIS\ntres\n");
  assert.match((await dizer(volta)).fala, /Mudança aplicada/);
  assert.ok(chamados().length > antes);
});

test("dar titulo a conversa nao gasta chamada", async (t) => {
  const { dizer, chamados } = montar(t);
  const pedido = "Here is the first message of the conversation:\n\n<message>\nCorrigir o frete da loja\n</message>\n\nReply with only the title.";
  assert.equal((await dizer(pedido, [])).fala.trim(), "Corrigir o frete da loja");
  assert.equal(chamados().length, 0);
});

test("cancelar para os agentes e nao deixa copia para tras", async (t) => {
  const { dizer } = montar(t);
  const controle = new AbortController();
  setTimeout(() => controle.abort(), 700);
  const inicio = Date.now();
  await assert.rejects(dizer("DEMORE", ["patch"], controle.signal), { name: "AbortError" });
  assert.ok(Date.now() - inicio < 10_000);
});
