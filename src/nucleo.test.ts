import assert from "node:assert/strict";
import { test } from "node:test";
import { conversar, type Agente, type Escrever } from "./nucleo.js";

function agenteFalso(nome: string): Agente {
  return {
    nome,
    responder: async ({ mensagens }) => `${nome} leu ${mensagens.length}`,
  };
}

const agenteEscritor: Agente = {
  nome: "escritor",
  async responder({ escrever }) {
    await escrever("a.txt", "oi");
    return "escrevi";
  },
};

function escritaFalsa() {
  const escritas: string[] = [];
  const escrever: Escrever = async (caminho) => {
    escritas.push(caminho);
  };
  return { escritas, escrever };
}

test("conversa com 2 agentes falsos, em ordem", async () => {
  const { escrever } = escritaFalsa();
  const mensagens = await conversar(
    [agenteFalso("um"), agenteFalso("dois")],
    "ola",
    { escrever },
  );
  assert.deepEqual(mensagens, [
    { autor: "dono", texto: "ola" },
    { autor: "um", texto: "um leu 1" },
    { autor: "dois", texto: "dois leu 2" },
  ]);
});

test("cancelamento encerra a conversa e nao chama o proximo agente", async () => {
  const { escritas, escrever } = escritaFalsa();
  const controle = new AbortController();
  let chamouSegundo = false;
  let escritaTardia: Promise<void> | undefined;

  // Ignora o sinal, nunca responde e tenta escrever depois de cancelado.
  const travado: Agente = {
    nome: "travado",
    responder: (contexto) => {
      contexto.sinal.addEventListener("abort", () => {
        escritaTardia = contexto.escrever("tarde.txt", "x");
        escritaTardia.catch(() => {});
      });
      return new Promise<string>(() => {});
    },
  };
  const segundo: Agente = {
    nome: "segundo",
    responder: async () => {
      chamouSegundo = true;
      return "";
    },
  };

  const conversa = conversar([travado, segundo], "ola", {
    escrever,
    modo: "escrita",
    sinal: controle.signal,
  });
  controle.abort();

  await assert.rejects(conversa, { name: "AbortError" });
  await assert.rejects(escritaTardia!, { name: "AbortError" });
  assert.equal(chamouSegundo, false);
  assert.deepEqual(escritas, []);
});

test("cancelar durante uma escrita espera ela terminar e avisa pelo sinal", async () => {
  const controle = new AbortController();
  let terminar!: () => void;
  let avisada = false;
  let encerrou = false;

  const conversa = conversar([agenteEscritor], "ola", {
    escrever: (_caminho, _conteudo, sinal) =>
      new Promise<void>((resolve) => {
        sinal.addEventListener("abort", () => (avisada = true));
        terminar = resolve;
      }),
    modo: "escrita",
    sinal: controle.signal,
  });
  conversa.catch(() => {}).finally(() => (encerrou = true));
  controle.abort();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(avisada, true);
  assert.equal(encerrou, false);
  terminar();
  await assert.rejects(conversa, { name: "AbortError" });
});

test("cancelar enquanto termina uma escrita solta nao conta como sucesso", async () => {
  const controle = new AbortController();
  let terminar!: () => void;
  // Dispara a escrita e responde sem esperar por ela.
  const apressado: Agente = {
    nome: "apressado",
    async responder({ escrever }) {
      void escrever("a.txt", "oi");
      return "pronto";
    },
  };

  const conversa = conversar([apressado], "ola", {
    escrever: () => new Promise<void>((resolve) => (terminar = resolve)),
    modo: "escrita",
    sinal: controle.signal,
  });
  await new Promise((resolve) => setImmediate(resolve));
  controle.abort();
  terminar();

  await assert.rejects(conversa, { name: "AbortError" });
});

test("modo leitura, que e o padrao, bloqueia a escrita", async () => {
  const { escritas, escrever } = escritaFalsa();
  await assert.rejects(
    conversar([agenteEscritor], "ola", { escrever }),
    /Escrita bloqueada no modo leitura/,
  );
  assert.deepEqual(escritas, []);
});

test("modo escrita permite a escrita", async () => {
  const { escritas, escrever } = escritaFalsa();
  await conversar([agenteEscritor], "ola", { escrever, modo: "escrita" });
  assert.deepEqual(escritas, ["a.txt"]);
});

test("continuar mostra as mensagens anteriores sem registrar de novo", async () => {
  const { escrever } = escritaFalsa();
  const registradas: string[] = [];
  const mensagens = await conversar([agenteFalso("um")], "e agora?", {
    escrever,
    anteriores: [
      { autor: "dono", texto: "ola" },
      { autor: "um", texto: "oi" },
    ],
    registrar: ({ texto }) => registradas.push(texto),
  });

  assert.equal(mensagens.length, 4);
  assert.deepEqual(registradas, ["e agora?", "um leu 3"]);
});
