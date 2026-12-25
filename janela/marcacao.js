// Le o Markdown das respostas e monta elementos da tela. Tudo entra como texto, nunca como HTML.

const TABELA = /^\s*\|.*\|\s*$/;
const DIVISAO = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TITULO = /^#{1,6}\s+(.*)$/;
const CERCA = /^\s*```/;

function celulas(linha) {
  // Barra dentro de `codigo` ou escapada nao separa coluna.
  const partes = linha.trim().slice(1, -1).match(/(?:`[^`]*`|\\\||[^|])+|(?<=\|)(?=\|)/g) ?? [];
  return partes.map((parte) => parte.replaceAll("\\|", "|").trim());
}

export function blocos(texto) {
  const linhas = texto.replaceAll("\r\n", "\n").split("\n");
  const saida = [];
  const especial = (i) => CERCA.test(linhas[i]) || TITULO.test(linhas[i]) || ITEM.test(linhas[i]) || ehTabela(i);
  const ehTabela = (i) => TABELA.test(linhas[i]) && DIVISAO.test(linhas[i + 1] ?? "");

  for (let i = 0; i < linhas.length; ) {
    if (!linhas[i].trim()) {
      i++;
    } else if (CERCA.test(linhas[i])) {
      const codigo = [];
      for (i++; i < linhas.length && !CERCA.test(linhas[i]); i++) codigo.push(linhas[i]);
      i++;
      saida.push({ tipo: "codigo", texto: codigo.join("\n") });
    } else if (TITULO.test(linhas[i])) {
      saida.push({ tipo: "titulo", texto: linhas[i++].match(TITULO)[1] });
    } else if (ehTabela(i)) {
      const tabela = [celulas(linhas[i])];
      for (i += 2; i < linhas.length && TABELA.test(linhas[i]); i++) tabela.push(celulas(linhas[i]));
      saida.push({ tipo: "tabela", linhas: tabela });
    } else if (ITEM.test(linhas[i])) {
      const itens = [];
      for (; i < linhas.length && ITEM.test(linhas[i]); i++) {
        const [, recuo, marca, conteudo] = linhas[i].match(ITEM);
        itens.push({ nivel: Math.min(Math.floor(recuo.length / 2), 4), marca: /\d/.test(marca) ? marca : "•", texto: conteudo });
      }
      saida.push({ tipo: "lista", itens });
    } else {
      const paragrafo = [linhas[i++]];
      while (i < linhas.length && linhas[i].trim() && !especial(i)) paragrafo.push(linhas[i++]);
      saida.push({ tipo: "texto", texto: paragrafo.join("\n") });
    }
  }
  return saida;
}

export function trechos(texto) {
  return texto
    .split(/(`[^`]+`|\*\*[^\s*](?:[^*]*[^\s*])?\*\*)/)
    .filter(Boolean)
    .map((parte) => {
      if (/^`[^`]+`$/.test(parte)) return { tipo: "codigo", texto: parte.slice(1, -1) };
      if (/^\*\*.+\*\*$/s.test(parte)) return { tipo: "negrito", texto: parte.slice(2, -2) };
      return { tipo: "normal", texto: parte };
    });
}

function criar(nome, classe, filhos = []) {
  const elemento = document.createElement(nome);
  if (classe) elemento.className = classe;
  elemento.append(...filhos);
  return elemento;
}

const linha = (texto) =>
  trechos(texto).map(({ tipo, texto: conteudo }) =>
    tipo === "normal" ? conteudo : criar(tipo === "codigo" ? "code" : "strong", "", [conteudo]),
  );

export function desenhar(texto) {
  return blocos(texto).map((bloco) => {
    if (bloco.tipo === "codigo") return criar("pre", "", [criar("code", "", [bloco.texto])]);
    if (bloco.tipo === "titulo") return criar("h3", "", linha(bloco.texto));
    if (bloco.tipo === "tabela") {
      const linhas = bloco.linhas.map((celulasDaLinha, i) =>
        criar("tr", "", celulasDaLinha.map((celula) => criar(i ? "td" : "th", "", linha(celula)))),
      );
      return criar("div", "tabela", [criar("table", "", linhas)]);
    }
    if (bloco.tipo === "lista") {
      return criar("ul", "", bloco.itens.map(({ nivel, marca, texto: conteudo }) => {
        const item = criar("li", "", [criar("span", "marca", [marca]), criar("span", "", linha(conteudo))]);
        item.style.setProperty("--nivel", nivel);
        return item;
      }));
    }
    return criar("p", "", linha(bloco.texto));
  });
}
