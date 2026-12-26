#!/usr/bin/env node
// nonicode [--continuar] [pasta]: conversa com os agentes no terminal. So /aplicar e /desfazer mudam o projeto.
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { abrirHistorico } from "./historico.js";
import { arquivoDoHistorico, Sessao } from "./sessao.js";

const AJUDA = `Uso: nonicode [--continuar] [pasta]

Sem pasta, usa a pasta atual. Na conversa:
  /editar <pedido>    o Claude edita uma cópia do projeto e o Gemini revisa
  /ver [arquivo]      mostra o que mudou
  /aplicar            leva a mudança aos arquivos do projeto, sem commit
  /ajustar <pedido>   continua a mesma mudança
  /descartar          joga a mudança fora
  /desfazer           volta a última mudança aplicada
  /nova               começa outra conversa
  /sair               fecha
  Ctrl+C              cancela a resposta; sem resposta em andamento, fecha`;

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
  else if (evento.tipo === "aviso") console.log(`\n${limpo(evento.texto)}`);
  else if (evento.mensagem.autor !== "dono") mostrar(evento.mensagem.autor, evento.mensagem.texto);
});

try {
  sessao.usarPasta(opcoes.positionals[0] ?? ".");
} catch (erro) {
  console.error((erro as Error).message);
  process.exit(2);
}
console.log(`NoniCodeAI\nPasta: ${sessao.pasta}\nEscreva para conversar, ou /editar e o pedido para mudar o código. /ajuda mostra os comandos.`);
if (opcoes.values.continuar) {
  const anteriores = sessao.continuar();
  if (!anteriores.length) console.log("Ainda não há conversa nesta pasta. Começando uma nova.");
  for (const { autor, texto } of anteriores) mostrar(autor === "dono" ? "você" : autor, texto);
}

// O que o dono viu por ultimo: /aplicar so leva essa versao.
let vista = "";
function mostrarMudanca() {
  const { pendente } = sessao.mudanca;
  if (!pendente) return;
  vista = pendente.versao;
  console.log(`\n${negrito(`${pendente.arquivos.length} arquivo(s) para aplicar`)}`);
  for (const { nome, mais, menos, atencao } of pendente.arquivos) {
    console.log(`  +${mais} -${menos}  ${limpo(nome)}${atencao ? "  (atenção: pode rodar comandos sozinho)" : ""}`);
  }
  if (!pendente.revisada) console.log("Esta mudança ficou sem a revisão do Gemini.");
  console.log("/ver, /aplicar, /ajustar <pedido> ou /descartar");
}
mostrarMudanca();

async function executar(linha: string) {
  const [, comando = "", resto = ""] = linha.match(/^(\/\S+)\s*(.*)$/s) ?? [];
  const pendente = sessao.mudanca.pendente;
  switch (comando) {
    case "":
      if ((await sessao.enviar(linha)) === "cancelado") console.log("\nCancelado.");
      return;
    case "/ajustar":
    case "/editar":
      if (!resto) throw new Error(`Escreva o pedido na mesma linha: ${comando} corrija o frete`);
      if (comando === "/ajustar" && !pendente) throw new Error("Não há mudança pendente nesta conversa. Use /editar.");
      if ((await sessao.editar(resto)) === "cancelado") console.log("\nCancelado.");
      return mostrarMudanca();
    case "/ver":
      if (!pendente) throw new Error("Não há mudança pendente nesta conversa.");
      for (const { nome } of pendente.arquivos) {
        if (!resto || resto === nome) mostrar(limpo(nome), sessao.verArquivo(nome));
      }
      return mostrarMudanca();
    case "/aplicar":
      if (pendente && pendente.versao !== vista) {
        mostrarMudanca();
        throw new Error("A mudança mudou desde que você viu. Confira e repita /aplicar.");
      }
      return sessao.aplicar(vista);
    case "/descartar":
      return sessao.descartar();
    case "/desfazer":
      return sessao.desfazer();
    case "/nova":
      sessao.nova();
      return console.log("Conversa nova.");
    case "/ajuda":
      return console.log(AJUDA);
    default:
      throw new Error(`Não conheço ${comando}. /ajuda mostra os comandos.`);
  }
}

const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: "\nvocê> " });
terminal.on("line", async (linha) => {
  if (sessao.ocupada) return; // o que for digitado durante a resposta nao vira outra pergunta
  const texto = linha.trim();
  if (texto === "/sair") return terminal.close();
  if (texto) {
    try {
      await executar(texto);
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
