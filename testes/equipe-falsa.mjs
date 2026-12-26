// Faz o papel de todos os agentes nos testes. Sem tocar em agente real.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [quem, registro, ...args] = process.argv.slice(2);
let entrada = "";
for await (const parte of process.stdin) entrada += parte;
const pedido = entrada || args.at(-1);
appendFileSync(registro, `${JSON.stringify({ quem, args, pedido, pasta: process.cwd() })}\n`);
const dono = pedido.split("[dono]").at(-1);

let texto = `Opinião do ${quem}.`;
if (/voce e o jarvis, que coordena os agentes/i.test(pedido)) {
  const agentes = dono.includes("SO-CLAUDE") ? ["claude"] : ["claude", "gemini", "chatgpt"];
  texto = `Claro: ${JSON.stringify({ agentes, foco: "FOCO", editar: dono.includes("ESCREVA") })}`;
} else if (/Todos ja responderam/.test(pedido)) texto = quem === "gemini" ? "Discordo do Claude." : "[silêncio]";
else if (/Feche para o dono/.test(pedido)) texto = "Conclusão da equipe.";
else if (/Revise: diga se/.test(pedido)) texto = `VEREDITO: ${dono.includes("PIORE") && !pedido.includes("CORRIGIDO") ? "grave" : "aprovo"}\nLi tudo.`;
else if (args.join(" ").includes("Edit,Write")) {
  const corrige = pedido.includes("problemas graves");
  for (const [, arquivo, de, para] of dono.matchAll(/^ESCREVA (\S+) (\S*)=>(.*)$/gm)) {
    const caminho = join(process.cwd(), arquivo);
    let antes = "";
    try {
      antes = readFileSync(caminho, "utf8");
    } catch {}
    const novo = de ? antes.replace(corrige ? para : de, corrige ? "CORRIGIDO" : para) : `${para}\n`;
    writeFileSync(caminho, novo);
  }
  texto = corrige ? "Fiz CORRIGIDO." : "Mudei o arquivo.";
}
if (dono.includes(`LIMITE-${quem}`)) {
  console.error("segredo-123 usage limit reached");
  process.exit(1);
}
if (dono.includes("DEMORE")) await new Promise((r) => setTimeout(r, 60_000));

const saidas = {
  claude: () => JSON.stringify({ result: texto }),
  gemini: () => JSON.stringify({ response: texto }),
  chatgpt: () => [{ type: "item.completed", item: { type: "agent_message", text: texto } }, { type: "turn.completed" }].map((e) => JSON.stringify(e)).join("\n"),
  buildersbot: () => JSON.stringify({ answer: texto }),
};
console.log(saidas[quem]());
