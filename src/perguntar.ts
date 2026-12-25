// npm run perguntar -- [--continuar] [--pasta <caminho>] "pergunta"
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { agenteClaude, agenteGemini, localizar } from "./agentes.js";
import { abrirHistorico } from "./historico.js";
import { conversar } from "./nucleo.js";

const { values, positionals } = parseArgs({
  options: { pasta: { type: "string", default: "." }, continuar: { type: "boolean", default: false } },
  allowPositionals: true,
});
const pergunta = positionals.join(" ").trim();
if (!pergunta) {
  console.error('Uso: npm run perguntar -- [--continuar] [--pasta <caminho>] "sua pergunta"');
  process.exit(2);
}

const pasta = resolve(values.pasta);
const programas = localizar();
const controle = new AbortController();
process.once("SIGINT", () => controle.abort());
const historico = abrirHistorico("historico.db");
const conversa = values.continuar ? historico.ultimaConversa() : historico.novaConversa();
if (!conversa) {
  console.error("Ainda nao ha conversa para continuar. Pergunte sem --continuar.");
  process.exit(2);
}

try {
  await conversar(
    [
      agenteClaude({ pasta, programa: programas.claude }),
      agenteGemini({ pasta, programa: programas.gemini }),
    ],
    pergunta,
    {
      sinal: controle.signal,
      anteriores: historico.ler(conversa.id),
      escrever: async () => {}, // nunca chamada: os agentes reais so leem
      registrar: (mensagem) => {
        conversa.registrar(mensagem);
        if (mensagem.autor !== "dono") console.log(`\n[${mensagem.autor}]\n${mensagem.texto}`);
      },
    },
  );
} catch (erro) {
  if (!controle.signal.aborted) throw erro;
  console.log("\nCancelado.");
  process.exitCode = 130;
} finally {
  historico.fechar();
}
