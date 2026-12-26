// Traduz a mudanca feita na copia para o formato da ferramenta "patch" do OpenCode, que mostra e pede aprovacao.
import type { Arquivo } from "../copia.js";

export interface Trecho {
  arquivo: Arquivo;
  linhas: string[]; // o diff do arquivo, da primeira linha @@ em diante
  antes: string[]; // o arquivo inteiro como estava
}

// A ferramenta procura cada bloco de cima para baixo. O primeiro lugar igual tem que ser o lugar certo.
function semDuvida({ linhas, antes }: Trecho): boolean {
  let desde = 0;
  for (const bloco of blocos(linhas)) {
    const velho = bloco.linhas.filter((l) => l[0] !== "+").map((l) => l.slice(1));
    if (!velho.length) return false;
    let achado = desde;
    while (achado <= antes.length - velho.length && !velho.every((l, i) => antes[achado + i] === l)) achado++;
    if (achado !== bloco.inicio - 1) return false;
    desde = achado + velho.length;
  }
  return true;
}

function blocos(linhas: readonly string[]) {
  const lista: { inicio: number; linhas: string[] }[] = [];
  for (const linha of linhas) {
    const inicio = linha.match(/^@@ -(\d+)/)?.[1];
    if (inicio) lista.push({ inicio: Number(inicio), linhas: [] });
    else if (/^[ +-]/.test(linha)) lista.at(-1)?.linhas.push(linha.replace(/\r$/, ""));
  }
  return lista;
}

// Devolve null quando algum trecho poderia cair no lugar errado: quem chama tenta de novo com mais contexto.
export function remendo(trechos: readonly Trecho[]): string | null {
  const partes: string[] = [];
  for (const trecho of trechos) {
    const { arquivo, linhas } = trecho;
    if (arquivo.tipo === "apagado") partes.push(`*** Delete File: ${arquivo.nome}`);
    else if (arquivo.tipo === "novo") {
      const novas = blocos(linhas).flatMap((b) => b.linhas);
      partes.push(`*** Add File: ${arquivo.nome}`, ...(novas.length ? novas : ["+"]));
    } else {
      if (!semDuvida(trecho)) return null;
      partes.push(`*** Update File: ${arquivo.nome}`, ...blocos(linhas).flatMap((b) => ["@@", ...b.linhas]));
    }
  }
  return ["*** Begin Patch", ...partes, "*** End Patch"].join("\n");
}

const MAX_LINHAS = 600;
export const PARA_APROVAR = "**Para aprovar**";

// O que vai ser aprovado, do jeito que aparece na conversa.
export function mostrar(patch: string): string {
  const linhas = patch
    .split("\n")
    .slice(1, -1)
    .map((l) => l.replace(/^\*\*\* (Add|Update|Delete) File: (.+)$/, (_, tipo, nome) => nome + ({ Add: " (novo)", Delete: " (apagado)" }[tipo as string] ?? "")));
  const visiveis = linhas.slice(0, MAX_LINHAS).join("\n");
  const cerca = "`".repeat(Math.max(3, ...[...visiveis.matchAll(/`+/g)].map(([c]) => c.length + 1)));
  const sobra = linhas.length - MAX_LINHAS;
  const aviso = sobra > 0 ? `Atenção: a mudança é grande e ${sobra} linhas não aparecem abaixo.\n\n` : "";
  return `${aviso}${cerca}diff\n${visiveis}\n${cerca}`;
}
