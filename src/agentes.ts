// Os agentes reais. Todos so leem; o Claude tambem sabe editar, e so recebe para isso a copia do projeto. Cada um usa o programa e o login que o dono ja tem.
// A trava `escrever` do nucleo nao alcanca programa externo: quem impede escrita sao as opcoes daqui.
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Agente, Mensagem } from "./nucleo.js";
import { noPath, rodar } from "./processo.js";

export interface Programa {
  exe: string;
  antes?: string[];
}

export interface Ajustes {
  pasta: string;
  programa: Programa | null; // null quando nao esta instalado
  tempoMs?: number;
  papel?: string; // o que o agente deve fazer; sem isto, so conversar
}

const LEITURA = "Read,Grep,Glob";
const CONVERSAR = "Voce esta no modo leitura: nao altere nada. Responda ao ultimo pedido do dono.";
const EDITAR =
  "A pasta atual e uma copia do projeto. Edite nela so o que o ultimo pedido do dono pede. Voce nao tem terminal: nao diga que rodou ou testou algo. No fim, resuma em poucas linhas o que mudou.";
// O Gemini recebe o pedido na linha de comando, que no Windows tem limite perto de 32 mil caracteres.
const MAX_LINHA = 30_000;
const MAX_FALAS = 28_000; // sobra espaco para as opcoes
const POLITICA_GEMINI = fileURLToPath(new URL("../config/gemini-leitura.toml", import.meta.url));
const naoRespondi = (motivo: string) => `(nao respondi: ${motivo})`;
export const falhou = (resposta: string) => resposta.startsWith("(nao respondi: ");

// No Windows, cada aspa ou barra invertida pode ganhar outra barra na linha de comando.
const tamanho = (texto: string) => texto.length + (texto.match(/["\\]/g)?.length ?? 0);

// Se nao couber tudo, saem as falas mais antigas. O pedido atual e as respostas a ele sempre ficam.
function montarPedido(papel: string, mensagens: readonly Mensagem[]): string {
  const falas = mensagens.map(({ autor, texto }) => `[${autor}]\n${texto}`);
  const atual = mensagens.findLastIndex(({ autor }) => autor === "dono");
  let inicio = 0;
  while (inicio < atual && tamanho(falas.slice(inicio).join("\n\n")) > MAX_FALAS) inicio++;
  const corte = inicio > 0 ? "(As falas mais antigas ficaram de fora.)\n\n" : "";
  return `${papel}\n\n${corte}${falas.slice(inicio).join("\n\n")}`;
}

function motivoDoErro(texto: string): string {
  if (/quota|exhausted|rate.?limit|\b429\b|limit (reached|exceeded)/i.test(texto)) return "limite de uso atingido";
  if (/unauthori[sz]ed|\b401\b|log.?in|not authenticated|authentication/i.test(texto)) {
    return "o login precisa ser refeito no proprio programa";
  }
  return "o programa devolveu um erro";
}

function lerJson(texto: string): Record<string, unknown> | null {
  const inicio = texto.search(/^\{/m); // o Gemini pode escrever avisos antes do JSON
  if (inicio < 0) return null;
  try {
    return JSON.parse(texto.slice(inicio, texto.lastIndexOf("}") + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface Modelo {
  nome: string;
  chamada: (pedido: string) => { args: string[]; entrada: string };
  resposta: (json: Record<string, unknown>) => string | null;
}

function criar({ nome, chamada, resposta }: Modelo, { pasta, programa, tempoMs = 300_000, papel = CONVERSAR }: Ajustes): Agente {
  return {
    nome,
    async responder({ mensagens, sinal }) {
      if (!programa) return naoRespondi("nao encontrei o programa neste computador");
      const { args, entrada } = chamada(montarPedido(papel, mensagens));
      if (tamanho(args.join(" ")) > MAX_LINHA) return naoRespondi("o pedido ficou grande demais");

      const { saida, erros, fim } = await rodar({
        exe: programa.exe,
        args: [...(programa.antes ?? []), ...args],
        entrada,
        pasta,
        sinal,
        tempoMs,
      });
      sinal.throwIfAborted();
      if (fim === "tempo") return naoRespondi("passou do tempo maximo");
      if (fim === "falhou") return naoRespondi("nao consegui abrir o programa");

      // O texto de erro so serve para classificar: pode ter dado sensivel e nao vai adiante.
      const json = lerJson(saida);
      const texto = json && resposta(json);
      return texto ? texto.trim() : naoRespondi(motivoDoErro(`${erros}\n${saida}`));
    },
  };
}

export function agenteClaude(ajustes: Ajustes): Agente {
  return claude(ajustes, LEITURA);
}

// A pasta tem que ser a copia, nunca o projeto. Editar demora mais que conversar.
export function editorClaude(ajustes: Ajustes): Agente {
  return claude({ papel: EDITAR, tempoMs: 900_000, ...ajustes }, `${LEITURA},Edit,Write`);
}

function claude(ajustes: Ajustes, ferramentas: string): Agente {
  return criar(
    {
      nome: "claude",
      // --tools tira todas as outras ferramentas, inclusive o terminal; --restricted prende o acesso a pasta; --safe-mode ignora ganchos.
      chamada: (pedido) => ({
        entrada: pedido,
        args: [
          "-p", "--output-format", "json", "--permission-mode", "dontAsk",
          "--allowedTools", ferramentas, "--tools", ferramentas,
          "--strict-mcp-config", "--safe-mode", "--restricted",
        ],
      }),
      resposta: (j) => (!j["is_error"] && typeof j["result"] === "string" ? j["result"] : null),
    },
    ajustes,
  );
}

// Aberto na pasta do projeto, o Gemini executaria os ganchos do .gemini dela, e a politica nao impede isso.
// Por isso ele abre numa pasta vazia e recebe o projeto como pasta extra, da qual so le os arquivos.
export function agenteGemini(ajustes: Ajustes, politica = POLITICA_GEMINI): Agente {
  const { pasta } = ajustes;
  const modelo: Modelo = {
    nome: "gemini",
    chamada: (pedido) => ({
      entrada: "",
      args: [
        "-o", "json", "--approval-mode", "plan", "--allowed-mcp-server-names", "nenhum",
        "--extensions", "none", "--admin-policy", politica, "--include-directories", pasta,
        "-p", `A pasta do projeto e ${pasta}\n${pedido}`,
      ],
    }),
    resposta: (j) => (!j["error"] && typeof j["response"] === "string" ? j["response"] : null),
  };
  return {
    nome: modelo.nome,
    async responder(contexto) {
      // Sem a politica, o modo plano nao impede o Gemini de gravar: melhor nao rodar.
      if (!existsSync(politica)) return naoRespondi("falta o arquivo da trava de leitura");
      if (pasta.includes(",")) return naoRespondi("o Gemini nao aceita pasta com virgula no nome");
      const vazia = await mkdtemp(join(tmpdir(), "nonicodeai-"));
      try {
        return await criar(modelo, { ...ajustes, pasta: vazia }).responder(contexto);
      } finally {
        await rm(vazia, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      }
    },
  };
}

export interface Programas {
  claude: Programa | null;
  gemini: Programa | null;
}

// No Windows, os programas instalados pelo npm sao chamados direto, sem passar pelo .cmd (que pede shell).
export function localizar(env: NodeJS.ProcessEnv = process.env): Programas {
  const programa = (exe: string | null) => (exe ? { exe } : null);
  if (process.platform !== "win32") {
    return { claude: programa(noPath("claude", env)), gemini: programa(noPath("gemini", env)) };
  }
  const npm = join(env["APPDATA"] ?? "", "npm", "node_modules");
  const claude = join(npm, "@anthropic-ai", "claude-code", "bin", "claude.exe");
  const gemini = join(npm, "@google", "gemini-cli", "bundle", "gemini.js");
  const node = noPath("node.exe", env); // dentro do Electron, process.execPath nao e o Node
  return {
    claude: programa(existsSync(claude) ? claude : noPath("claude.exe", env)),
    gemini: node && existsSync(gemini) ? { exe: node, antes: [gemini] } : null,
  };
}
