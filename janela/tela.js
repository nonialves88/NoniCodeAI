import { desenhar } from "./marcacao.js";

const $ = (id) => document.getElementById(id);
const NOMES = { dono: "Você", claude: "Claude", gemini: "Gemini", nonicode: "NoniCodeAI" };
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
    ? "O Claude responde primeiro. O Gemini responde depois, vendo a resposta dele. Em Editar, o Claude muda uma cópia, e nada chega ao projeto antes de você aplicar."
    : "Escolha a pasta do projeto para começar.";
  $("falas").append(vazio);
}

const criar = (nome, texto, classe = "") => Object.assign(document.createElement(nome), { textContent: texto, className: classe });

function botao(texto, fazer, classe) {
  const novo = criar("button", texto, classe);
  novo.type = "button";
  novo.addEventListener("click", fazer);
  return novo;
}

const editando = () => document.querySelector('input[name="modo"]:checked').value === "editar";

function escolherModo(modo) {
  document.querySelector(`input[name="modo"][value="${modo}"]`).checked = true;
  explicarModo();
}

let temPendente = false;
function explicarModo() {
  $("enviar").textContent = !editando() ? "Enviar" : temPendente ? "Ajustar" : "Editar";
  $("pergunta").placeholder = !editando()
    ? "Pergunte sobre o projeto"
    : temPendente
      ? "Diga o que falta ajustar na mudança"
      : "Diga o que mudar no projeto";
}

async function decidir(acao) {
  ocupar(true);
  $("parar").hidden = true;
  const estado = await acao();
  ocupar(false);
  if (!estado.erro) escolherModo("conversar");
  atualizar(estado);
}

function linhasDoArquivo(texto) {
  const pre = document.createElement("pre");
  for (const linha of texto.replace(/\n$/, "").split("\n")) {
    const tipo = { "+": "entra", "-": "sai", "@": "onde" }[linha[0]] ?? "";
    pre.append(criar("span", `${linha}\n`, tipo));
  }
  return pre;
}

function mostrarArquivo({ nome: caminho, mais, menos, atencao }) {
  const item = document.createElement("details");
  const resumo = document.createElement("summary");
  resumo.append(criar("span", caminho, "caminho"), criar("span", `+${mais}`, "entra"), criar("span", `−${menos}`, "sai"));
  if (atencao) resumo.append(criar("strong", "Pode rodar comandos sozinho", "atencao"));
  item.append(resumo);
  item.addEventListener("toggle", async () => {
    if (!item.open || item.querySelector("pre")) return;
    const { resultado, erro } = await programa.verArquivo(caminho);
    if (!item.querySelector("pre")) item.append(linhasDoArquivo(resultado ?? erro));
  });
  return item;
}

function mostrarMudanca({ pendente, aplicada }) {
  temPendente = Boolean(pendente);
  explicarModo();
  const area = $("mudanca");
  const qual = pendente ? `pendente ${pendente.versao} ${pendente.revisada}` : aplicada ? `aplicada ${aplicada.versao}` : "";
  if (area.dataset.qual === qual) return; // nao fecha o arquivo que o dono esta lendo
  area.dataset.qual = qual;
  area.hidden = !qual;
  if (!qual) return area.replaceChildren();
  const quantos = ({ arquivos }) => (arquivos.length === 1 ? "1 arquivo" : `${arquivos.length} arquivos`);
  const acoes = criar("div", "", "acoes");
  if (!pendente) {
    acoes.append(criar("p", `Última mudança aplicada: ${quantos(aplicada)}.`), botao("Desfazer", () => decidir(programa.desfazer)));
    return area.replaceChildren(acoes);
  }
  const lista = criar("div", "", "arquivos");
  lista.append(...pendente.arquivos.map(mostrarArquivo));
  acoes.append(
    botao("Aplicar", () => decidir(() => programa.aplicar(pendente.versao)), "principal"),
    botao("Pedir ajuste", () => {
      escolherModo("editar");
      $("pergunta").focus();
    }),
    botao("Descartar", () => decidir(programa.descartar)),
  );
  area.replaceChildren(criar("h2", `${quantos(pendente)} para aplicar`), lista);
  if (!pendente.revisada) area.append(criar("p", "Esta mudança ficou sem a revisão do Gemini.", "atencao"));
  area.append(acoes);
}

function atualizar({ pasta, conversaId, conversas, erro, pendente, aplicada }) {
  mostrarMudanca({ pendente, aplicada });
  $("pasta").textContent = pasta ?? "Escolher pasta";
  $("aviso").textContent = erro ?? "";
  $("conversas").replaceChildren(
    ...conversas.map((conversa) => {
      const item = document.createElement("button");
      item.type = "button";
      item.disabled = ocupada;
      if (conversa.id === conversaId) item.setAttribute("aria-current", "true");
      const titulo = document.createElement("span");
      titulo.textContent = conversa.titulo;
      const onde = document.createElement("small");
      onde.textContent = conversa.pasta.split(/[\\/]/).filter(Boolean).at(-1) ?? "sem pasta";
      item.title = conversa.pasta;
      item.append(titulo, onde);
      item.addEventListener("click", async () => {
        const estado = await programa.abrir(conversa.id);
        if (!estado.erro) {
          mostrarConversa(estado.resultado, estado.pasta);
          escolherModo("conversar");
        }
        atualizar(estado);
        $("pergunta").focus();
      });
      return item;
    }),
  );
}

function ocupar(sim) {
  ocupada = sim;
  $("enviar").hidden = sim;
  $("parar").hidden = !sim;
  $("parar").disabled = false;
  const travados = [$("nova"), $("pasta"), ...$("conversas").children, ...document.querySelectorAll("#modo input, .acoes button")];
  for (const controle of travados) controle.disabled = sim;
}

$("nova").addEventListener("click", async () => {
  const estado = await programa.nova();
  if (!estado.erro) {
    mostrarConversa([], estado.pasta);
    escolherModo("conversar");
  }
  atualizar(estado);
  $("pergunta").focus();
});

$("pasta").addEventListener("click", async () => {
  const estado = await programa.escolherPasta();
  if (estado.resultado) {
    mostrarConversa([], estado.pasta);
    escolherModo("conversar");
  }
  atualizar(estado);
  $("pergunta").focus();
});

$("modo").addEventListener("change", explicarModo);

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
  const estado = await (editando() ? programa.editar(texto) : programa.enviar(texto));
  tirarEspera();
  ocupar(false);
  atualizar(estado);
  if (estado.erro && !$("pergunta").value) $("pergunta").value = texto;
  if (estado.resultado === "cancelado") $("aviso").textContent = "Resposta cancelada.";
  $("pergunta").focus();
});

programa.aoReceber((evento) => {
  if (evento.tipo === "mensagem") return dizer(evento.mensagem);
  if (evento.tipo === "aviso") return acrescentar(criar("p", evento.texto, "nota"));
  const espera = fala(evento.agente, [Object.assign(document.createElement("p"), { textContent: !editando() ? "Lendo o projeto…" : evento.agente === "claude" ? "Editando a cópia…" : "Revisando a mudança…" })]);
  espera.classList.add("espera");
  acrescentar(espera);
});

const inicio = await programa.estado();
mostrarConversa([], inicio.pasta);
atualizar(inicio);
$("pergunta").focus();
