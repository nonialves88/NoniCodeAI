import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { abrirHistorico } from "./historico.js";
import { conversar, type Agente } from "./nucleo.js";

const escrever = async () => {};

test("guarda cada conversa separada e le de volta depois de reabrir", () => {
  const pasta = mkdtempSync(join(tmpdir(), "nonicode-"));
  const arquivo = join(pasta, "historico.db");
  try {
    const antes = abrirHistorico(arquivo);
    const primeira = antes.novaConversa();
    const segunda = antes.novaConversa();
    primeira.registrar({ autor: "dono", texto: "ola" });
    segunda.registrar({ autor: "dono", texto: "outra 'aspas'" });
    primeira.registrar({ autor: "um", texto: "oi" });
    antes.fechar();

    const depois = abrirHistorico(arquivo);
    assert.deepEqual(depois.ler(primeira.id), [
      { autor: "dono", texto: "ola" },
      { autor: "um", texto: "oi" },
    ]);
    assert.deepEqual(depois.ler(segunda.id), [{ autor: "dono", texto: "outra 'aspas'" }]);
    depois.fechar();
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("conversa cancelada deixa no historico o que ja tinha sido dito", async () => {
  const historico = abrirHistorico(":memory:");
  const conversa = historico.novaConversa();
  const controle = new AbortController();
  const um: Agente = { nome: "um", responder: async () => "oi" };
  const dois: Agente = {
    nome: "dois",
    responder: () => {
      controle.abort();
      return new Promise<string>(() => {});
    },
  };

  await assert.rejects(
    conversar([um, dois], "ola", {
      escrever,
      sinal: controle.signal,
      registrar: conversa.registrar,
    }),
    { name: "AbortError" },
  );

  assert.deepEqual(historico.ler(conversa.id), [
    { autor: "dono", texto: "ola" },
    { autor: "um", texto: "oi" },
  ]);
  historico.fechar();
});

test("ultima conversa ignora as vazias e continua recebendo mensagens", () => {
  const historico = abrirHistorico(":memory:");
  assert.equal(historico.ultimaConversa(), null);

  const usada = historico.novaConversa();
  usada.registrar({ autor: "dono", texto: "ola" });
  historico.novaConversa(); // vazia

  const ultima = historico.ultimaConversa();
  assert.equal(ultima?.id, usada.id);
  ultima?.registrar({ autor: "um", texto: "oi" });
  assert.deepEqual(historico.ler(usada.id), [
    { autor: "dono", texto: "ola" },
    { autor: "um", texto: "oi" },
  ]);
  historico.fechar();
});

test("lista as conversas usadas, da mais recente para a mais antiga, com pasta e titulo", () => {
  const historico = abrirHistorico(":memory:");
  const a = historico.novaConversa("/projetos/a");
  a.registrar({ autor: "dono", texto: "primeira\npergunta" });
  a.registrar({ autor: "dono", texto: "segunda" });
  const b = historico.novaConversa("/projetos/b");
  b.registrar({ autor: "dono", texto: "x".repeat(200) });
  historico.novaConversa("/projetos/a"); // vazia

  assert.deepEqual(historico.listar(), [
    { id: b.id, pasta: "/projetos/b", titulo: "x".repeat(80) },
    { id: a.id, pasta: "/projetos/a", titulo: "primeira pergunta" },
  ]);
  assert.equal(historico.ultimaConversa("/projetos/a")?.id, a.id);
  assert.equal(historico.ultimaConversa("/projetos/c"), null);
  assert.equal(historico.conversa(b.id)?.pasta, "/projetos/b");
  assert.equal(historico.conversa(999), null);
  historico.fechar();
});

test("abre o historico da versao anterior, que nao guardava a pasta", () => {
  const pasta = mkdtempSync(join(tmpdir(), "nonicode-"));
  const arquivo = join(pasta, "historico.db");
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(`CREATE TABLE conversa (id INTEGER PRIMARY KEY);
      CREATE TABLE mensagem (id INTEGER PRIMARY KEY, conversa_id INTEGER NOT NULL, autor TEXT NOT NULL, texto TEXT NOT NULL);
      INSERT INTO conversa DEFAULT VALUES;
      INSERT INTO mensagem (conversa_id, autor, texto) VALUES (1, 'dono', 'ola');`);
    antigo.close();

    const historico = abrirHistorico(arquivo);
    assert.deepEqual(historico.listar(), [{ id: 1, pasta: "", titulo: "ola" }]);
    historico.fechar();
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
