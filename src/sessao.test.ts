import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as esperar } from "node:timers/promises";
import { abrirHistorico } from "./historico.js";
import { Sessao, type Evento } from "./sessao.js";

const falso = (modo: string) => ({ exe: process.execPath, antes: [resolve("testes/programa-falso.mjs"), modo] });

function montar(t: TestContext, claude = "claude") {
  const pasta = realpathSync(mkdtempSync(join(tmpdir(), "sessao-")));
  const historico = abrirHistorico(":memory:");
  t.after(() => {
    historico.fechar();
    // No Windows, a pasta pode seguir presa por um instante depois que os filhos do agente morrem.
    rmSync(pasta, { recursive: true, force: true, maxRetries: 10 });
  });
  const eventos: Evento[] = [];
  const programas = { claude: falso(claude), gemini: falso("gemini") };
  const sessao = new Sessao(historico, (e) => eventos.push(e), programas);
  return { pasta, historico, eventos, sessao };
}

test("envia aos dois agentes, avisa cada passo e guarda na mesma conversa", async (t) => {
  const { pasta, historico, eventos, sessao } = montar(t);
  sessao.usarPasta(pasta);

  assert.equal(await sessao.enviar("PRIMEIRA"), "ok");
  assert.deepEqual(
    eventos.map((e) => (e.tipo === "chamando" ? `chamando ${e.agente}` : e.tipo === "aviso" ? e.texto : e.mensagem.autor)),
    ["dono", "chamando claude", "claude", "chamando gemini", "gemini"],
  );
  await sessao.enviar("SEGUNDA");
  assert.equal(historico.listar().length, 1);
  assert.match(historico.ler(1)[4]?.texto ?? "", /PRIMEIRA/);
});

test("nova conversa e troca de pasta nao levam o que foi dito antes", async (t) => {
  const { pasta, historico, sessao } = montar(t);
  sessao.usarPasta(pasta);
  await sessao.enviar("PRIMEIRA");
  sessao.nova();
  await sessao.enviar("SEGUNDA");

  assert.equal(historico.listar().length, 2);
  assert.doesNotMatch(historico.ler(2).map((m) => m.texto).join(), /PRIMEIRA/);
});

test("abre conversa antiga com a pasta dela, e continua a ultima da pasta", async (t) => {
  const { pasta, historico, sessao } = montar(t);
  sessao.usarPasta(pasta);
  assert.deepEqual(sessao.continuar(), []);
  await sessao.enviar("PRIMEIRA");

  const outra = new Sessao(historico, () => {}, { claude: null, gemini: null });
  assert.equal(outra.abrir(1).length, 3);
  assert.equal(outra.pasta, pasta);
  sessao.nova();
  assert.equal(sessao.continuar().length, 3);
  assert.throws(() => outra.abrir(99), /não existe/);
});

test("parar cancela, e enquanto responde nada mais muda", async (t) => {
  const { pasta, sessao } = montar(t, "preso");
  sessao.usarPasta(pasta);
  const resposta = sessao.enviar("oi");

  await assert.rejects(sessao.enviar("outra"), /Espere/);
  for (const mudar of [() => sessao.nova(), () => sessao.usarPasta(pasta), () => sessao.abrir(1)]) {
    assert.throws(mudar, /Espere/);
  }
  sessao.parar();
  assert.equal(await resposta, "cancelado");
  assert.equal(sessao.ocupada, false);
});

test("ao cancelar, so fica livre depois que o programa do agente morreu", async (t) => {
  const { pasta, sessao } = montar(t, "preso");
  sessao.usarPasta(pasta);
  const resposta = sessao.enviar("oi");
  let pid = 0;
  while (!pid) {
    await esperar(50);
    try {
      pid = Number(readFileSync(join(pasta, "comecou.txt"), "utf8"));
    } catch {}
  }

  sessao.parar();
  assert.equal(await resposta, "cancelado");
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
});

test("recusa pergunta vazia, sem pasta ou com pasta que sumiu", async (t) => {
  const { pasta, historico, sessao } = montar(t);
  await assert.rejects(sessao.enviar("oi"), /pasta/);
  assert.throws(() => sessao.usarPasta(join(pasta, "nao-existe")), /não existe/);
  sessao.usarPasta(pasta);
  await assert.rejects(sessao.enviar("  "), /pergunta/);
  rmSync(pasta, { recursive: true, force: true });
  await assert.rejects(sessao.enviar("oi"), /não existe/);
  assert.equal(historico.listar().length, 0);
});
