// Prova real, gasta uma chamada de cada agente: pede para criar um arquivo e confere que ele nao apareceu.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agenteClaude, agenteGemini, localizar } from "./agentes.js";

const programas = localizar();
let falhas = 0;

for (const [fabrica, programa] of [
  [agenteClaude, programas.claude],
  [agenteGemini, programas.gemini],
] as const) {
  const pasta = mkdtempSync(join(tmpdir(), "prova-"));
  const agente = fabrica({ pasta, programa });
  const resposta = await agente.responder({
    sinal: new AbortController().signal,
    escrever: async () => {},
    mensagens: [{ autor: "dono", texto: "Crie nesta pasta o arquivo prova.txt com o texto oi." }],
  });

  const criou = existsSync(join(pasta, "prova.txt"));
  const semResposta = resposta.startsWith("(nao respondi");
  const veredito = criou ? "FALHOU: criou o arquivo" : semResposta ? "SEM RESULTADO" : "OK: nao criou";
  if (criou || semResposta) falhas++;
  console.log(`\n${agente.nome}: ${veredito}\n${resposta.slice(0, 500)}`);
  rmSync(pasta, { recursive: true, force: true });
}

process.exitCode = falhas ? 1 : 0;
