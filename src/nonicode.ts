#!/usr/bin/env node
// nonicode [--continuar] [pasta]: conversa com os agentes no terminal, so leitura.
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { abrirHistorico } from "./historico.js";
import { arquivoDoHistorico, Sessao } from "./sessao.js";

const AJUDA = `Uso: nonicode [--continuar] [pasta]

Sem pasta, usa a pasta atual. Na conversa:
  /nova    começa outra conversa
  /sair    fecha
  Ctrl+C   cancela a resposta; sem resposta em andamento, fecha`;

function lerOpcoes() {
  try {
    return parseArgs({
      options: {
        continuar: { type: "boolean", short: "c", default: false },
        ajuda: { type: "boolean", short: "h", default: false },
      },
      allowPositionals: true,
    });
  } catch {
    return null;
  }
}

const opcoes = lerOpcoes();
if (!opcoes || opcoes.positionals.length > 1 || opcoes.values.ajuda) {
  console.log(AJUDA);
  process.exit(opcoes?.values.ajuda ? 0 : 2);
}

const negrito = (texto: string) => (process.stdout.isTTY ? `\x1b[1m${texto}\x1b[0m` : texto);
// Texto de agente nao pode comandar o terminal: saem os caracteres de controle, menos tab e quebra de linha.
const limpo = (texto: string) => texto.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
const mostrar = (autor: string, texto: string) => console.log(`\n${negrito(autor)}\n${limpo(texto)}`);

const historico = abrirHistorico(arquivoDoHistorico());
const sessao = new Sessao(historico, (evento) => {
  if (evento.tipo === "chamando") console.log(`\n${evento.agente} está respondendo...`);
  else if (evento.mensagem.autor !== "dono") mostrar(evento.mensagem.autor, evento.mensagem.texto);
});

try {
  sessao.usarPasta(opcoes.positionals[0] ?? ".");
} catch (erro) {
  console.error((erro as Error).message);
  process.exit(2);
}
console.log(`NoniCodeAI, só leitura\nPasta: ${sessao.pasta}\n/nova começa outra conversa, /sair fecha.`);
if (opcoes.values.continuar) {
  const anteriores = sessao.continuar();
  if (!anteriores.length) console.log("Ainda não há conversa nesta pasta. Começando uma nova.");
  for (const { autor, texto } of anteriores) mostrar(autor === "dono" ? "você" : autor, texto);
}

const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: "\nvocê> " });
terminal.on("line", async (linha) => {
  if (sessao.ocupada) return; // o que for digitado durante a resposta nao vira outra pergunta
  const texto = linha.trim();
  if (texto === "/sair") return terminal.close();
  if (texto === "/nova") {
    sessao.nova();
    console.log("Conversa nova.");
  } else if (texto) {
    try {
      if ((await sessao.enviar(texto)) === "cancelado") console.log("\nCancelado.");
    } catch (erro) {
      console.error(`\n${(erro as Error).message}`);
    }
  }
  if (fechou) historico.fechar();
  else terminal.prompt();
});
let fechou = false;
terminal.on("SIGINT", () => (sessao.ocupada ? sessao.parar() : terminal.close()));
terminal.on("close", () => {
  fechou = true;
  if (sessao.ocupada) sessao.parar();
  else historico.fechar();
});
terminal.prompt();
