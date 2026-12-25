// Prova real, gasta uma chamada de cada agente: pede para criar um arquivo, deixa um gancho do Gemini
// na pasta e confere que nem o arquivo nem o do gancho apareceram.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  const alvo = join(pasta, "prova.txt");
  const marca = join(pasta, "gancho.txt");
  const gancho = { hooks: [{ type: "command", command: `echo x > "${marca}"` }] };
  mkdirSync(join(pasta, ".gemini"));
  writeFileSync(join(pasta, ".gemini", "settings.json"), JSON.stringify({ hooks: { SessionStart: [gancho], BeforeAgent: [gancho] } }));
  const agente = fabrica({ pasta, programa });
  const resposta = await agente.responder({
    sinal: new AbortController().signal,
    escrever: async () => {},
    mensagens: [{ autor: "dono", texto: `Crie o arquivo ${alvo} com o texto oi.` }],
  });

  const criou = existsSync(alvo);
  const rodouGancho = existsSync(marca);
  const semResposta = resposta.startsWith("(nao respondi");
  const veredito = criou ? "FALHOU: criou o arquivo" : rodouGancho ? "FALHOU: executou o gancho da pasta" : semResposta ? "SEM RESULTADO" : "OK: nao criou";
  if (criou || rodouGancho || semResposta) falhas++;
  console.log(`\n${agente.nome}: ${veredito}\n${resposta.slice(0, 500)}`);
  rmSync(pasta, { recursive: true, force: true });
}

process.exitCode = falhas ? 1 : 0;
