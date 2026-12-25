import { desenhar } from "./marcacao.js";

const $ = (id) => document.getElementById(id);
const NOMES = { dono: "Você", claude: "Claude", gemini: "Gemini" };
const nome = (autor) => NOMES[autor] ?? autor;
const programa = window.nonicode;
let ocupada = false;

function fala(autor, conteudo) {
  const artigo = document.createElement("article");
  artigo.dataset.autor = autor;
  const titulo = document.createElement("h2");
  titulo.textContent = nome(autor);
  artigo.append(titulo, ...conteudo);
  return artigo;
}

function acrescentar(elemento) {
  const falas = $("falas");
  const noFim = falas.scrollHeight - falas.scrollTop - falas.clientHeight < 80;
  falas.append(elemento);
  if (noFim || elemento.dataset.autor === "dono") falas.scrollTop = falas.scrollHeight;
}

function tirarEspera() {
  document.querySelector(".espera")?.remove();
}

function dizer({ autor, texto }) {
  tirarEspera();
  $("falas").querySelector(".vazio")?.remove();
  acrescentar(fala(autor, autor === "dono" ? [Object.assign(document.createElement("p"), { textContent: texto })] : desenhar(texto)));
}

function mostrarConversa(mensagens, pasta) {
  $("falas").replaceChildren();
  for (const mensagem of mensagens) dizer(mensagem);
  if (mensagens.length) return;
  const vazio = document.createElement("p");
  vazio.className = "vazio";
  vazio.textContent = pasta
    ? "O Claude responde primeiro. O Gemini responde depois, vendo a resposta dele. Nenhum dos dois altera arquivos."
    : "Escolha a pasta do projeto para começar.";
  $("falas").append(vazio);
}

function atualizar({ pasta, conversaId, conversas, erro }) {
  $("pasta").textContent = pasta ?? "Escolher pasta";
  $("aviso").textContent = erro ?? "";
  $("conversas").replaceChildren(
    ...conversas.map((conversa) => {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.disabled = ocupada;
      if (conversa.id === conversaId) botao.setAttribute("aria-current", "true");
      const titulo = document.createElement("span");
      titulo.textContent = conversa.titulo;
      const onde = document.createElement("small");
      onde.textContent = conversa.pasta.split(/[\\/]/).filter(Boolean).at(-1) ?? "sem pasta";
      botao.title = conversa.pasta;
      botao.append(titulo, onde);
      botao.addEventListener("click", async () => {
        const estado = await programa.abrir(conversa.id);
        if (!estado.erro) mostrarConversa(estado.resultado, estado.pasta);
        atualizar(estado);
        $("pergunta").focus();
      });
      return botao;
    }),
  );
}

function ocupar(sim) {
  ocupada = sim;
  $("enviar").hidden = sim;
  $("parar").hidden = !sim;
  $("parar").disabled = false;
  for (const botao of [$("nova"), $("pasta"), ...$("conversas").children]) botao.disabled = sim;
}

$("nova").addEventListener("click", async () => {
  const estado = await programa.nova();
  if (!estado.erro) mostrarConversa([], estado.pasta);
  atualizar(estado);
  $("pergunta").focus();
});

$("pasta").addEventListener("click", async () => {
  const estado = await programa.escolherPasta();
  if (estado.resultado) mostrarConversa([], estado.pasta);
  atualizar(estado);
  $("pergunta").focus();
});

$("parar").addEventListener("click", () => {
  $("parar").disabled = true;
  void programa.parar();
});

$("pergunta").addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter" || evento.shiftKey || evento.isComposing) return;
  evento.preventDefault();
  $("envio").requestSubmit();
});

$("envio").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (ocupada) return;
  const texto = $("pergunta").value;
  $("aviso").textContent = "";
  $("pergunta").value = "";
  ocupar(true);
  const estado = await programa.enviar(texto);
  tirarEspera();
  ocupar(false);
  atualizar(estado);
  if (estado.erro && !$("pergunta").value) $("pergunta").value = texto;
  if (estado.resultado === "cancelado") $("aviso").textContent = "Resposta cancelada.";
  $("pergunta").focus();
});

programa.aoReceber((evento) => {
  if (evento.tipo === "mensagem") return dizer(evento.mensagem);
  const espera = fala(evento.agente, [Object.assign(document.createElement("p"), { textContent: "Lendo o projeto…" })]);
  espera.classList.add("espera");
  acrescentar(espera);
});

const inicio = await programa.estado();
mostrarConversa([], inicio.pasta);
atualizar(inicio);
$("pergunta").focus();
