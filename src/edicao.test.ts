import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as esperar } from "node:timers/promises";
import { abrirHistorico } from "./historico.js";
import { Sessao, type Evento } from "./sessao.js";

const falso = (modo: string) => ({ exe: process.execPath, antes: [resolve("testes/programa-falso.mjs"), modo] });
const LINHAS = ["um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];
const texto = (troca: Record<string, string> = {}) => LINHAS.map((l) => troca[l] ?? l).join("\n") + "\n";
const pedido = (arquivo: string, conteudo: string) => `ESCREVA ${arquivo} ${conteudo.replaceAll("\n", "\\n")}`;

function montar(t: TestContext, { claude = "edita", gemini = "gemini" } = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "edicao-")));
  const projeto = join(base, "projeto");
  const raiz = join(base, "copias");
  mkdirSync(projeto);
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: projeto, encoding: "utf8", stdio: "pipe" });
  const commit = () => (git("add", "-A"), git("commit", "-qm", "base"));
  git("init", "-q");
  writeFileSync(join(projeto, "a.txt"), texto());
  writeFileSync(join(projeto, "b.txt"), "b\n");
  writeFileSync(join(projeto, ".gitignore"), ".env\n");
  commit();
  writeFileSync(join(projeto, ".env"), "SEGREDO=1\n");

  const historico = abrirHistorico(join(base, "h.db"));
  const eventos: Evento[] = [];
  const abrir = (qual = claude) =>
    new Sessao(historico, (e) => eventos.push(e), { claude: falso(qual), gemini: falso(gemini) }, raiz);
  const sessao = abrir();
  sessao.usarPasta(projeto);
  t.after(() => {
    historico.fechar();
    rmSync(base, { recursive: true, force: true, maxRetries: 10 });
  });
  const ler = (nome: string) => readFileSync(join(projeto, nome), "utf8").replaceAll("\r\n", "\n");
  const versao = () => sessao.mudanca.pendente?.versao ?? "";
  const copias = () => (existsSync(raiz) ? readdirSync(raiz, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d+$/.test(e.name)) : []);
  return { base, projeto, raiz, historico, eventos, sessao, abrir, git, commit, ler, versao, copias };
}

test("editar so mexe na copia; aplicar muda o projeto sem commit; desfazer volta", async (t) => {
  const { projeto, sessao, git, ler, versao, copias, historico } = montar(t);
  const antes = git("rev-parse", "HEAD");

  assert.equal(await sessao.editar(`${pedido("a.txt", texto({ dois: "DOIS" }))}\n${pedido("novo/n.txt", "novo\n")}\nAPAGUE b.txt`), "ok");
  assert.equal(ler("a.txt"), texto());
  assert.equal(existsSync(join(projeto, "novo")), false);
  const { pendente } = sessao.mudanca;
  assert.deepEqual(pendente?.arquivos, [
    { nome: "a.txt", tipo: "mudado", mais: 1, menos: 1, atencao: false },
    { nome: "b.txt", tipo: "apagado", mais: 0, menos: 1, atencao: false },
    { nome: "novo/n.txt", tipo: "novo", mais: 1, menos: 0, atencao: false },
  ]);
  assert.equal(pendente?.revisada, true);
  assert.match(sessao.verArquivo("a.txt"), /^-dois\n\+DOIS$/m);
  assert.doesNotMatch(sessao.verArquivo("a.txt"), /novo/);

  writeFileSync(join(projeto, "a.txt"), texto({ dez: "MEU" })); // o dono mexeu em outro trecho
  await sessao.aplicar(versao());
  assert.equal(ler("a.txt"), texto({ dois: "DOIS", dez: "MEU" }));
  assert.equal(ler("novo/n.txt"), "novo\n");
  assert.equal(existsSync(join(projeto, "b.txt")), false);
  assert.equal(git("rev-parse", "HEAD"), antes);
  assert.equal(git("diff", "--cached", "--name-only"), "");
  assert.equal(sessao.mudanca.pendente, null);
  assert.equal(copias().length, 0);

  await sessao.desfazer();
  assert.equal(ler("a.txt"), texto({ dez: "MEU" }));
  assert.equal(ler("b.txt"), "b\n");
  assert.equal(existsSync(join(projeto, "novo/n.txt")), false);
  assert.equal(sessao.mudanca.aplicada, null);
  assert.match(historico.ler(1).map((m) => m.texto).join("\n"), /aplicada[\s\S]*desfeita/i);
});

test("conflito em um arquivo nao altera nenhum, diz qual foi e mantem a mudanca pendente", async (t) => {
  const { projeto, sessao, ler, versao } = montar(t);
  await sessao.editar(`${pedido("a.txt", texto({ dois: "DOIS" }))}\n${pedido("b.txt", "B\n")}`);
  writeFileSync(join(projeto, "b.txt"), "do dono\n");

  await assert.rejects(sessao.aplicar(versao()), /b\.txt/);
  assert.equal(ler("a.txt"), texto());
  assert.equal(ler("b.txt"), "do dono\n");
  assert.ok(sessao.mudanca.pendente);

  writeFileSync(join(projeto, "b.txt"), "b\n");
  await sessao.aplicar(versao());
  writeFileSync(join(projeto, "b.txt"), "depois\n");
  await assert.rejects(sessao.desfazer(), /b\.txt/);
  assert.equal(ler("a.txt"), texto({ dois: "DOIS" }));
  assert.ok(sessao.mudanca.aplicada);
});

test("ajuste continua na mesma copia, e so se aplica a versao que foi vista", async (t) => {
  const { sessao, ler, versao } = montar(t);
  await sessao.editar(pedido("a.txt", texto({ dois: "DOIS" })));
  const vista = versao();
  await sessao.editar(pedido("b.txt", "B\n"));

  assert.deepEqual(sessao.mudanca.pendente?.arquivos.map((a) => a.nome), ["a.txt", "b.txt"]);
  await assert.rejects(sessao.aplicar(vista), /mudou/);
  assert.equal(ler("b.txt"), "b\n");
  await sessao.aplicar(versao());
  assert.equal(ler("a.txt"), texto({ dois: "DOIS" }));
  assert.equal(ler("b.txt"), "B\n");
});

test("falha ou cancelamento do claude joga fora o que ficou pela metade", async (t) => {
  const { raiz, sessao, abrir, versao, copias } = montar(t);
  await sessao.editar(pedido("b.txt", "B\n"));
  const boa = versao();

  const comFalha = abrir("edita-falha");
  comFalha.abrir(1);
  await comFalha.editar(pedido("a.txt", "lixo\n"));
  assert.equal(comFalha.mudanca.pendente?.versao, boa);

  const presa = abrir("edita-preso");
  presa.abrir(1);
  const resposta = presa.editar(pedido("a.txt", "lixo\n"));
  while (!existsSync(join(raiz, "1", "copia", "comecou.txt"))) await esperar(50);
  presa.parar();
  assert.equal(await resposta, "cancelado");
  assert.equal(presa.mudanca.pendente?.versao, boa);
  assert.equal(readFileSync(join(raiz, "1", "copia", "a.txt"), "utf8").replaceAll("\r\n", "\n"), texto());
  assert.equal(existsSync(join(raiz, "1", "copia", "comecou.txt")), false);

  await sessao.descartar();
  assert.equal(sessao.mudanca.pendente, null);
  assert.equal(copias().length, 0);

  comFalha.nova();
  await comFalha.editar(pedido("a.txt", "lixo\n"));
  assert.equal(comFalha.mudanca.pendente, null);
  assert.equal(copias().length, 0);
});

test("sem mudanca nao ha o que aplicar nem revisar; gemini que falha nao impede aplicar", async (t) => {
  const { sessao, eventos, versao, ler } = montar(t, { gemini: "erro" });
  await sessao.editar("so explique");
  assert.equal(versao(), "");
  assert.equal(eventos.some((e) => e.tipo === "chamando" && e.agente === "gemini"), false);

  await sessao.editar(pedido("b.txt", "B\n"));
  assert.equal(sessao.mudanca.pendente?.revisada, false);
  await sessao.aplicar(versao());
  assert.equal(ler("b.txt"), "B\n");
});

test("claude recebe so a copia, sem terminal; gemini revisa a copia so lendo", async (t) => {
  const { raiz, projeto, sessao, historico } = montar(t);
  await sessao.editar(pedido("b.txt", "B\n"));
  const [, claude, gemini] = historico.ler(1).map((m) => (m.autor === "dono" ? null : JSON.parse(m.texto)));
  const copia = join(raiz, "1", "copia");

  assert.equal(claude.pasta, copia);
  assert.equal(claude.args[claude.args.indexOf("--tools") + 1], "Read,Grep,Glob,Edit,Write");
  assert.ok(claude.args.includes("--restricted") && claude.args.includes("--safe-mode"));
  assert.doesNotMatch(claude.entrada, /modo leitura/);
  assert.equal(gemini.args[gemini.args.indexOf("--include-directories") + 1], copia);
  assert.ok(gemini.args.includes("--admin-policy"));
  assert.match(gemini.args.at(-1), /NONICODE-MUDANCAS\.diff/);
  assert.equal(JSON.stringify([claude.args, gemini.args]).includes(JSON.stringify(projeto).slice(1, -1)), false);
  assert.deepEqual([existsSync(join(copia, ".env")), existsSync(join(copia, ".git"))], [false, false]);
});

test("avisa do que ficou sem commit e marca arquivo que pode rodar comandos", async (t) => {
  const { projeto, sessao, eventos } = montar(t);
  writeFileSync(join(projeto, "b.txt"), "sem commit\n");
  await sessao.editar(`${pedido("package.json", "{}\n")}\n${pedido("sub/.vscode/tasks.json", "{}\n")}\n${pedido(".env", "X=1\n")}`);

  const ordem = eventos.map((e) => (e.tipo === "aviso" ? e.texto : e.tipo));
  assert.ok(ordem.findIndex((x) => /sem commit/.test(x)) < ordem.indexOf("chamando"));
  assert.ok(ordem.some((x) => /\.env/.test(x)));
  assert.deepEqual(sessao.mudanca.pendente?.arquivos.map((a) => [a.nome, a.atencao]), [["package.json", true], ["sub/.vscode/tasks.json", true]]);
});

test("recusa repositorio plantado na copia e pasta que nao e a raiz de um git com commit", async (t) => {
  const { base, projeto, sessao, copias } = montar(t);
  await assert.rejects(sessao.editar(pedido("sub/.git/config", "[core]\\n")), /repositório git/);
  assert.equal(sessao.mudanca.pendente, null);
  assert.equal(copias().length, 0);

  mkdirSync(join(projeto, "dentro"));
  mkdirSync(join(base, "vazio"));
  for (const pasta of [join(projeto, "dentro"), join(base, "vazio")]) {
    sessao.usarPasta(pasta);
    await assert.rejects(sessao.editar("oi"), /git/);
  }
  execFileSync("git", ["init", "-q"], { cwd: join(base, "vazio") });
  await assert.rejects(sessao.editar("oi"), /commit/);
});

test("mudanca pendente sobrevive a fechar, e outra janela nao mexe nela ao mesmo tempo", async (t) => {
  const { base, raiz, projeto, sessao, abrir, ler } = montar(t);
  await sessao.editar(pedido("b.txt", "B\n"));

  const outroHistorico = abrirHistorico(join(base, "h.db"));
  const outra = new Sessao(outroHistorico, () => {}, { claude: falso("edita"), gemini: falso("gemini") }, raiz);
  outra.abrir(1);
  const versao = outra.mudanca.pendente?.versao ?? "";
  const presa = abrir("edita-preso");
  presa.abrir(1);
  const resposta = presa.editar("espere");
  while (!existsSync(join(raiz, "1", "copia", "comecou.txt"))) await esperar(50);
  await assert.rejects(outra.aplicar(versao), /outra janela/);
  presa.parar();
  await resposta;

  await outra.aplicar(versao);
  assert.equal(ler("b.txt"), "B\n");
  await assert.rejects(sessao.aplicar(versao), /pendente/);
  outroHistorico.fechar();
  assert.ok(existsSync(projeto));
});

test("preserva CRLF e arquivo que nao e UTF-8", async (t) => {
  const { projeto, sessao, git, commit, versao } = montar(t);
  git("config", "core.autocrlf", "false");
  const antes = Buffer.concat([Buffer.from("a\r\nb\r\n"), Buffer.from([0xe7, 0xe3, 0x0d, 0x0a]), Buffer.from("fim\r\n")]);
  writeFileSync(join(projeto, "latino.txt"), antes);
  commit();
  await sessao.editar(`APAGUE latino.txt`);
  await sessao.aplicar(versao());
  await sessao.desfazer();
  assert.deepEqual(readFileSync(join(projeto, "latino.txt")), antes);
});

test("se o git parar no meio da gravacao, os arquivos ja mudados voltam", async (t) => {
  const { projeto, sessao, ler, versao } = montar(t);
  await sessao.editar(`${pedido("a.txt", texto({ dois: "DOIS" }))}\n${pedido("pasta/n.txt", "novo\n")}`);
  writeFileSync(join(projeto, "pasta"), "aqui o dono tem um arquivo\n"); // o git so descobre ao gravar

  await assert.rejects(sessao.aplicar(versao()), /Nada foi alterado|nada foi alterado/);
  assert.equal(ler("a.txt"), texto());
  assert.equal(ler("pasta"), "aqui o dono tem um arquivo\n");
  assert.ok(sessao.mudanca.pendente);
});

test("ajuste que devolve tudo ao original encerra a mudanca", async (t) => {
  const { sessao, eventos, copias } = montar(t);
  await sessao.editar(pedido("b.txt", "B\n"));
  await sessao.editar(pedido("b.txt", "b\n"));

  assert.equal(sessao.mudanca.pendente, null);
  assert.equal(copias().length, 0);
  assert.ok(eventos.some((e) => e.tipo === "aviso" && /original/.test(e.texto)));
});
