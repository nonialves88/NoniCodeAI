import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
