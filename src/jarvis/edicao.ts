// O Claude muda uma copia do projeto, os outros revisam, e o resultado vira um pedido de mudanca ao OpenCode.
import { DIFF, type Arquivo, type Copias } from "../copia.js";
import { juntos, nomeDe, type Id } from "./equipe.js";
import { lerVeredito, papelCorrecao, papelRevisao, type Veredito } from "./protocolo.js";
import { remendo, type Trecho } from "./remendo.js";
import { pareceSecreto } from "./retrato.js";

const EDITAR =
  "A pasta atual e uma copia do projeto. Edite nela so o que o ultimo pedido do dono pede. Voce nao tem terminal: nao diga que rodou ou testou algo. No fim, resuma em poucas linhas o que mudou.";
const EDITOR: Id = "claude";
const REVISORES: readonly Id[] = ["gemini", "chatgpt"];

export interface MesaDeEdicao {
  prontos: readonly Id[];
  projeto: string;
  copias: Copias;
  sinal: AbortSignal;
  chamar(id: Id, papel: string, opcoes: { fazendo: string; pasta: string; editar?: boolean; extra?: string }): Promise<string | null>;
  dizer(autor: string, texto: string): void;
  avisar(texto: string): void;
}

async function traduzir(copias: Copias, id: number, arquivos: readonly Arquivo[]): Promise<string> {
  for (const contexto of [3, 12, 1_000_000]) {
    const trechos: Trecho[] = [];
    for (const arquivo of arquivos) {
      const { binario, linhas, antes } = await copias.trecho(id, arquivo.nome, contexto);
      if (binario && arquivo.tipo !== "apagado") throw new Error(`A mudança mexe em ${arquivo.nome}, que não é texto, e isso ainda não é permitido.`);
      trechos.push({ arquivo, linhas, antes });
    }
    const pronto = remendo(trechos);
    if (pronto) return pronto;
  }
  throw new Error("Não consegui descrever a mudança com segurança.");
}

// Devolve o texto para a ferramenta "patch", ou null quando nao ha o que aplicar.
export async function editar(mesa: MesaDeEdicao): Promise<string | null> {
  const { prontos, projeto, copias, sinal, dizer, avisar } = mesa;
  if (!prontos.includes(EDITOR)) {
    avisar(`Quem edita é o ${nomeDe(EDITOR)}, e ele não está disponível agora.`);
    return null;
  }
  const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  try {
    await copias.criar(id, projeto, sinal, (nome) => !pareceSecreto(nome));
    const pasta = copias.pasta(id);

    const fazer = async (papel: string, fazendo: string) => {
      const texto = await mesa.chamar(EDITOR, papel, { fazendo, pasta, editar: true });
      if (texto === null) return null;
      const feito = await copias.gravar(id);
      return { texto, mudanca: feito?.mudanca ?? null };
    };
    const revisar = async (diff: Uint8Array): Promise<Veredito[]> => {
      copias.publicarDiff(id, diff);
      const versao = new TextDecoder().decode(diff).slice(0, 40_000);
      const achados = await juntos(
        REVISORES.filter((r) => prontos.includes(r)).map(async (revisor) => {
          // O ChatGPT nao abre a pasta: a mudanca vai junto no pedido.
          const extra = revisor === "chatgpt" ? `CONTEUDO DE ${DIFF}\n${versao}` : undefined;
          const texto = await mesa.chamar(revisor, papelRevisao(nomeDe(EDITOR), DIFF), { fazendo: "Revisando", pasta, ...(extra && { extra }) });
          if (texto === null) return null;
          dizer(revisor, texto);
          return { veredito: lerVeredito(texto), texto };
        }),
        sinal,
      );
      const validos = achados.filter((a) => a !== null);
      graves = validos.filter((a) => a.veredito === "grave").map((a) => a.texto);
      return validos.map((a) => a.veredito);
    };

    let graves: string[] = [];
    const primeira = await fazer(EDITAR, "Editando uma cópia do projeto");
    if (!primeira) return null;
    dizer(EDITOR, primeira.texto);
    if (!primeira.mudanca) {
      avisar("Nenhum arquivo mudou.");
      return null;
    }
    let mudanca = primeira.mudanca;
    let vereditos = await revisar(mudanca.diff);

    if (graves.length) {
      const segunda = await fazer(papelCorrecao(EDITAR, graves), "Corrigindo o que os revisores apontaram");
      if (segunda?.mudanca) {
        dizer(EDITOR, segunda.texto);
        mudanca = segunda.mudanca;
        vereditos = await revisar(mudanca.diff);
      } else {
        // A correcao pode ter parado no meio: vale a primeira versao, com o aviso.
        await copias.restaurar(id, mudanca.versao);
        if (segunda) dizer(EDITOR, segunda.texto);
        avisar("A correção não mudou nada; fica a primeira versão.");
      }
    }
    if (!vereditos.length) avisar("Atenção: ninguém revisou esta mudança.");
    else if (graves.length) avisar("Atenção: ainda há problema grave apontado na revisão. Leia antes de aprovar.");
    const perigosos = mudanca.arquivos.filter((a) => a.atencao).map((a) => `\`${a.nome}\``);
    if (perigosos.length) avisar(`Atenção: ${perigosos.join(", ")} pode fazer um programa rodar comandos sozinho.`);
    if (!mudanca.arquivos.length) return null;
    return await traduzir(copias, id, mudanca.arquivos);
  } finally {
    copias.descartar(id);
  }
}
