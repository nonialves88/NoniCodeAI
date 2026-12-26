// O JARVIS visto pelo OpenCode: um modelo de linguagem que, por dentro, conduz a equipe.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Copias } from "../copia.js";
import { chamar, localizar, type Fala, type Programas } from "./agentes.js";
import { editar } from "./edicao.js";
import { conduzir, EQUIPE, nomeDe, type Id } from "./equipe.js";
import { Limites, POR_PEDIDO } from "./limites.js";
import { mostrar, PARA_APROVAR } from "./remendo.js";

export interface Lugares {
  projeto: string;
  ajustes: string; // pasta com o jarvis.json
  dados: string;
  programas?: Programas; // os testes usam programas falsos
}

interface Ajustes {
  agentes?: Partial<Record<Id, boolean>>;
  botBuilders?: string;
}

// So as partes do formato do OpenCode que interessam aqui.
interface Parte {
  type: string;
  text?: string;
  output?: { type: string; value?: unknown; reason?: string };
}
interface Mensagem {
  role: string;
  content: string | Parte[];
}
export interface Opcoes {
  prompt: Mensagem[];
  tools?: { name: string }[] | undefined;
  abortSignal?: AbortSignal | undefined;
}
export type Pedaco = Record<string, unknown> & { type: string };

const USO = { inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 0, text: 0, reasoning: 0 } };
const textoDe = ({ content }: Mensagem) =>
  typeof content === "string" ? content : content.filter((p) => p.type === "text").map((p) => p.text ?? "").join("\n");
// O OpenCode tambem manda recados dele como se fossem do usuario.
const semRecados = (texto: string) => texto.replace(/<(system-[a-z]+|background-result)\b[^>]*>[\s\S]*?<\/\1>/g, "").trim();

export function falasDe(prompt: readonly Mensagem[]): Fala[] {
  return prompt.flatMap((m): Fala[] => {
    if (m.role !== "user" && m.role !== "assistant") return [];
    const texto = m.role === "user" ? semRecados(textoDe(m)) : semMudanca(textoDe(m)).trim();
    return texto ? [{ autor: m.role === "user" ? "dono" : "equipe", texto }] : [];
  });
}

// A mudanca ja aprovada ou recusada nao precisa voltar para os agentes a cada pedido.
const semMudanca = (texto: string) =>
  texto.replace(/\*\*Para aprovar\*\*\n\n(Atenção: [^\n]*\n\n)?(`{3,})diff\n[\s\S]*?\n\2(?=\n|$)/g, "");

const ler = (caminho: string) => {
  try {
    return readFileSync(caminho, "latin1");
  } catch {
    return null;
  }
};

const titulo = (texto: string) => {
  const conversa = texto.match(/<(conversation|message)>\s*([\s\S]*?)<\/\1>/)?.[2] ?? texto;
  const linha = semRecados(conversa).split("\n").map((l) => l.replace(/^(user|usuario)\s*:\s*/i, "").trim()).find(Boolean) ?? "Conversa";
  return linha.length > 60 ? `${linha.slice(0, 57).trimEnd()}...` : linha;
};

export class Jarvis {
  readonly #limites: Limites;
  readonly #copias: Copias;
  #espera: { caminho: string; antes: string | null }[] = []; // os arquivos do ultimo pedido de mudanca, como estavam

  constructor(private readonly lugares: Lugares) {
    this.#limites = new Limites(join(lugares.dados, "chamadas.jsonl"));
    this.#copias = new Copias(join(lugares.dados, "copias"));
  }

  #ajustes(): Ajustes {
    try {
      return JSON.parse(readFileSync(join(this.lugares.ajustes, "jarvis.json"), "utf8")) as Ajustes;
    } catch {
      return {};
    }
  }

  // Responde a um passo do OpenCode. `sair` recebe os pedacos na ordem em que aparecem na tela.
  async responder(opcoes: Opcoes, sair: (pedaco: Pedaco) => void): Promise<void> {
    const sinal = opcoes.abortSignal ?? new AbortController().signal;
    const ferramentas = new Set(opcoes.tools?.map((t) => t.name));
    let bloco = 0;
    const escrever = (tipo: "text" | "reasoning", texto: string) => {
      const id = String(++bloco);
      sair({ type: `${tipo}-start`, id });
      sair({ type: `${tipo}-delta`, id, delta: `${texto}\n\n` });
      sair({ type: `${tipo}-end`, id });
    };
    const terminar = (motivo: "stop" | "tool-calls") => sair({ type: "finish", finishReason: { unified: motivo, raw: motivo }, usage: USO });

    const ultima = opcoes.prompt.at(-1);
    if (ultima?.role === "tool") {
      // Quem prova que aplicou sao os arquivos, nao o que a ferramenta diz.
      const mudaram = this.#espera.filter(({ caminho, antes }) => ler(caminho) !== antes).length;
      const total = this.#espera.length;
      this.#espera = [];
      if (!mudaram) escrever("text", "Nada foi aplicado. A mudança foi recusada ou não coube nos arquivos como estão agora.");
      else if (mudaram < total) escrever("text", `Atenção: só ${mudaram} de ${total} arquivos mudaram. Confira com \`/diff\`, ou volte atrás com \`/undo\`.`);
      else escrever("text", "Mudança aplicada nos arquivos, sem commit. Para voltar atrás, use `/undo`.");
      return terminar("stop");
    }

    const falas = falasDe(opcoes.prompt);
    const pedido = falas.findLast((f) => f.autor === "dono")?.texto ?? "";
    // Titulo de conversa nao gasta chamada de ninguem.
    if (!ferramentas.size && /\b(the|a different) title\b/i.test(pedido)) {
      escrever("text", titulo(pedido));
      return terminar("stop");
    }

    const { agentes = {}, botBuilders } = this.#ajustes();
    const programas = this.lugares.programas ?? localizar();
    const motivos = new Map(
      EQUIPE.map(({ id, ligado }): [Id, string | null] => [
        id,
        !(agentes[id] ?? ligado) ? "está desligado nos ajustes" : !programas[id] ? "não está instalado neste computador" : null,
      ]),
    );
    const prontos = EQUIPE.map((m) => m.id).filter((id) => motivos.get(id) === null);
    const avisar = (texto: string) => escrever("text", `> ${texto}`);
    const dizer = (autor: string, texto: string) => escrever("text", `**${nomeDe(autor)}**\n\n${texto}`);

    // O que foi dito nesta rodada entra no pedido dos proximos.
    const ditas: Fala[] = [];
    let feitas = 0;
    const pedir = async (
      id: Id,
      papel: string,
      o: { fazendo: string; como?: string; guardar?: number; pasta?: string; editar?: boolean; extra?: string },
    ): Promise<string | null> => {
      const quem = nomeDe(o.como ?? id);
      const semVaga = feitas + (o.guardar ?? 0) >= POR_PEDIDO ? `limite de ${POR_PEDIDO} chamadas por pedido` : this.#limites.reservar(id);
      if (semVaga) {
        avisar(`${quem} não respondeu: ${semVaga}.`);
        return null;
      }
      feitas++;
      escrever("reasoning", `${quem}: ${o.fazendo.toLowerCase()}...`);
      const resposta = await chamar(id, programas[id]!, {
        pasta: o.pasta ?? this.lugares.projeto,
        papel: o.extra ? `${papel}\n\n${o.extra}` : papel,
        falas: [...falas, ...ditas],
        sinal,
        ...(o.editar && { editar: true }),
        ...(botBuilders && { bot: botBuilders }),
      });
      if ("texto" in resposta) return resposta.texto;
      if (resposta.limite) this.#limites.pausar(id);
      avisar(`${quem} não respondeu: ${resposta.motivo}.`);
      return null;
    };
    const falar = (autor: string, texto: string) => {
      ditas.push({ autor, texto });
      dizer(autor, texto);
    };

    // Resumo de conversa longa e outros pedidos internos do OpenCode: um agente so, sem conducao.
    if (!ferramentas.size) {
      const id = prontos.find((p) => p !== "buildersbot");
      const sistema = opcoes.prompt.filter((m) => m.role === "system").map(textoDe).join("\n");
      const texto = id ? await pedir(id, sistema || "Responda ao pedido.", { fazendo: "Resumindo" }) : null;
      if (texto) escrever("text", texto);
      return terminar("stop");
    }

    let patch = null as string | null;
    const podeEditar = ferramentas.has("patch");
    await conduzir(pedido, {
      prontos,
      motivo: (id) => motivos.get(id) ?? "não respondeu",
      chamar: pedir,
      dizer: falar,
      avisar,
      sinal,
      ...(podeEditar && {
        editar: async () => {
          try {
            patch = await editar({ prontos, projeto: this.lugares.projeto, copias: this.#copias, sinal, chamar: pedir, dizer: falar, avisar });
          } catch (erro) {
            sinal.throwIfAborted();
            avisar((erro as Error).message);
          }
        },
      }),
    });

    if (!patch) return terminar("stop");
    this.#espera = [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(([, nome]) => {
      const caminho = join(this.lugares.projeto, nome!);
      return { caminho, antes: ler(caminho) };
    });
    escrever("text", `${PARA_APROVAR}\n\n${mostrar(patch)}`);
    const id = `jarvis-${Date.now()}`;
    const toolName = "patch";
    const input = JSON.stringify({ patchText: patch });
    sair({ type: "tool-input-start", id, toolName });
    sair({ type: "tool-input-delta", id, delta: input });
    sair({ type: "tool-input-end", id });
    sair({ type: "tool-call", toolCallId: id, toolName, input });
    terminar("tool-calls");
  }

  // O formato que o OpenCode espera de um modelo (LanguageModelV3 do AI SDK).
  modelo(modelId: string) {
    return {
      specificationVersion: "v3" as const,
      provider: "jarvis",
      modelId,
      supportedUrls: {},
      doGenerate: async (opcoes: Opcoes) => {
        let texto = "";
        await this.responder(opcoes, (p) => {
          if (p.type === "text-delta") texto += p["delta"];
        });
        return { content: [{ type: "text" as const, text: texto.trim() }], finishReason: { unified: "stop" as const, raw: "stop" }, usage: USO, warnings: [] };
      },
      doStream: async (opcoes: Opcoes) => {
        const parar = new AbortController();
        const sinal = AbortSignal.any([parar.signal, ...(opcoes.abortSignal ? [opcoes.abortSignal] : [])]);
        const stream = new ReadableStream<Pedaco>({
          start: (saida) => {
            saida.enqueue({ type: "stream-start", warnings: [] });
            this.responder({ ...opcoes, abortSignal: sinal }, (p) => {
              if (!sinal.aborted) saida.enqueue(p);
            }).then(
              () => !parar.signal.aborted && saida.close(),
              (erro) => !parar.signal.aborted && saida.error(erro),
            );
          },
          cancel: () => parar.abort(),
        });
        return { stream };
      },
    };
  }
}
