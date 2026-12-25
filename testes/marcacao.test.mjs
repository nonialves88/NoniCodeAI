import assert from "node:assert/strict";
import { test } from "node:test";
import { blocos, trechos } from "../janela/marcacao.js";

test("separa titulo, texto, lista, codigo e tabela", () => {
  const texto = "## Titulo\nlinha um\nlinha dois\n\n- a\n  - b\n1. c\n\n```js\nconst x = '**';\n\n# nao e titulo\n```\n| A | B |\n|---|:-:|\n| 1 | `x|y` |\nfim";
  assert.deepEqual(blocos(texto), [
    { tipo: "titulo", texto: "Titulo" },
    { tipo: "texto", texto: "linha um\nlinha dois" },
    { tipo: "lista", itens: [{ nivel: 0, marca: "•", texto: "a" }, { nivel: 1, marca: "•", texto: "b" }, { nivel: 0, marca: "1.", texto: "c" }] },
    { tipo: "codigo", texto: "const x = '**';\n\n# nao e titulo" },
    { tipo: "tabela", linhas: [["A", "B"], ["1", "`x|y`"]] },
    { tipo: "texto", texto: "fim" },
  ]);
});

test("codigo sem fechamento e HTML ficam como texto", () => {
  assert.deepEqual(blocos("```\n<b>oi"), [{ tipo: "codigo", texto: "<b>oi" }]);
  assert.deepEqual(blocos("<img src=x onerror=alert(1)>"), [{ tipo: "texto", texto: "<img src=x onerror=alert(1)>" }]);
});

test("reconhece negrito e codigo no meio da linha", () => {
  assert.deepEqual(trechos("a **b** `c**d**` 2 ** 3"), [
    { tipo: "normal", texto: "a " },
    { tipo: "negrito", texto: "b" },
    { tipo: "normal", texto: " " },
    { tipo: "codigo", texto: "c**d**" },
    { tipo: "normal", texto: " 2 ** 3" },
  ]);
});
