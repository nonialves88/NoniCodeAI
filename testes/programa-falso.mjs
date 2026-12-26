// Faz o papel do claude e do gemini nos testes: devolve o que recebeu, ou falha do jeito pedido.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const [modo, ...args] = process.argv.slice(2);
let entrada = "";
for await (const parte of process.stdin) entrada += parte;
const recebido = JSON.stringify({ args, entrada, pasta: process.cwd() });

if (modo === "claude") console.log(JSON.stringify({ result: recebido }));
if (modo === "gemini") console.log("Aviso antes do JSON\n" + JSON.stringify({ response: recebido }));
if (modo === "erro") {
  console.error("token-secreto-123: please log in");
  console.log("{ isto nao e json");
  process.exit(1);
}
if (modo === "preso") {
  // Abre um neto que escreveria um arquivo se ninguem o encerrasse.
  spawn(process.execPath, ["-e", `setTimeout(() => require("node:fs").writeFileSync("neto.txt", "x"), 1500)`], { stdio: "ignore" });
  writeFileSync("comecou.txt", String(process.pid));
  setInterval(() => {}, 1000);
}
if (modo.startsWith("edita")) {
  // Faz o que o ultimo pedido manda: "ESCREVA arquivo conteudo" ou "APAGUE arquivo", um por linha.
  for (const linha of entrada.split("[dono]").at(-1).split("\n")) {
    const [, acao, arquivo, conteudo = ""] = linha.match(/^(ESCREVA|APAGUE) (\S+) ?(.*)$/) ?? [];
    if (acao === "APAGUE") rmSync(arquivo);
    if (acao !== "ESCREVA") continue;
    mkdirSync(dirname(arquivo), { recursive: true });
    writeFileSync(arquivo, conteudo.replaceAll("\\n", "\n"));
  }
  if (modo === "edita-falha") process.exit(1);
  if (modo === "edita-preso") {
    writeFileSync("comecou.txt", String(process.pid));
    setInterval(() => {}, 1000);
  } else console.log(JSON.stringify({ result: recebido }));
}
