// A equipe e a conducao da conversa: o JARVIS escolhe quem ajuda, todos respondem juntos, replicam, e ele fecha.
import { calou, lerPlano, PAPEL_FECHO, papelOpiniao, papelPlano, papelReplica } from "./protocolo.js";

export type Id = "claude" | "gemini" | "chatgpt" | "antigravity" | "muse" | "buildersbot";

export interface Membro {
  id: Id;
  nome: string;
  ligado: boolean; // de fabrica; o dono muda
  soDireto?: boolean; // age no mundo real: so entra quando o dono o chama pelo nome
  cuidado?: string;
}

export const EQUIPE: readonly Membro[] = [
  { id: "claude", nome: "Claude", ligado: true },
  { id: "gemini", nome: "Gemini", ligado: true },
  { id: "chatgpt", nome: "ChatGPT", ligado: true, cuidado: "Vê um retrato do último commit, não a pasta" },
  { id: "antigravity", nome: "Antigravity", ligado: false, cuidado: "Pode ler arquivos fora da pasta do projeto" },
  { id: "muse", nome: "Muse", ligado: false, cuidado: "Pode ler arquivos fora da pasta do projeto" },
  { id: "buildersbot", nome: "BuildersBot", ligado: true, soDireto: true, cuidado: "Opera a loja real. Só responde a @buildersbot" },
];
export const nomeDe = (id: string) => (id === "jarvis" ? "JARVIS" : (EQUIPE.find((m) => m.id === id)?.nome ?? id));

const APELIDOS: Record<string, Id> = { codex: "chatgpt", gpt: "chatgpt", builders: "buildersbot" };

// Quem o dono chamou com @. "todos" vale por todos os que nao sao so diretos.
export function citados(texto: string): Id[] | "todos" | null {
  const nomes = [...texto.matchAll(/(?:^|[\s(])@([a-z]+)/gi)].map((m) => m[1]!.toLowerCase());
  if (nomes.includes("todos")) return "todos";
  const ids = EQUIPE.map((m) => m.id).filter((id) => nomes.some((nome) => (APELIDOS[nome] ?? nome) === id));
  return ids.length ? ids : null;
}

export interface Mesa {
  prontos: readonly Id[]; // ligados e instalados
  motivo(id: Id): string; // por que um agente nao esta pronto
  // Devolve null quando o agente nao respondeu; o motivo ja foi avisado. `como` e quem aparece falando.
  chamar(id: Id, papel: string, opcoes: { fazendo: string; como?: string; guardar?: number }): Promise<string | null>;
  dizer(autor: string, texto: string): void;
  avisar(texto: string): void;
  editar?: () => Promise<void>; // so existe quando o dono esta no modo que pode mudar arquivos
  sinal: AbortSignal;
}

// Espera todos, mesmo quando um falha ou o dono cancela: nada fica rodando depois da conversa.
export async function juntos<T>(tarefas: Promise<T>[], sinal: AbortSignal): Promise<T[]> {
  const fins = await Promise.allSettled(tarefas);
  sinal.throwIfAborted();
  return fins.map((fim) => {
    if (fim.status === "rejected") throw fim.reason;
    return fim.value;
  });
}

export async function conduzir(pedido: string, mesa: Mesa): Promise<void> {
  const { prontos, chamar, dizer, avisar, sinal } = mesa;
  const livres = prontos.filter((id) => !EQUIPE.find((m) => m.id === id)?.soDireto);
  const chamados = citados(pedido);
  // Quem conduz e o primeiro da equipe que estiver pronto.
  const cerebro = livres[0];

  const rodada = async (ids: readonly Id[], papel: (id: Id) => string, opcoes: { fazendo: string; guardar?: number }) => {
    const falas = await juntos(
      ids.map(async (id) => {
        const texto = await chamar(id, papel(id), opcoes);
        if (texto === null) return null;
        if (!calou(texto)) dizer(id, texto);
        return id;
      }),
      sinal,
    );
    return falas.filter((id) => id !== null);
  };

  if (Array.isArray(chamados)) {
    for (const id of chamados) if (!prontos.includes(id)) avisar(`${nomeDe(id)} não está disponível: ${mesa.motivo(id)}.`);
    const ids = chamados.filter((id) => prontos.includes(id));
    await rodada(ids, (id) => papelOpiniao(id, ids), { fazendo: "Respondendo" });
    return;
  }
  if (!cerebro) return avisar("Nenhum agente está disponível. Veja o motivo de cada um na equipe.");

  let ids: readonly Id[] = livres;
  let foco = "";
  if (chamados !== "todos" && (livres.length > 1 || mesa.editar)) {
    const texto = await chamar(cerebro, papelPlano(livres), { fazendo: "Escolhendo quem ajuda", como: "jarvis" });
    if (texto !== null) {
      const plano = lerPlano(texto, livres);
      ids = plano.agentes as Id[];
      foco = plano.foco;
      if (plano.editar && mesa.editar) return mesa.editar();
      if (plano.editar) avisar("Isto parece uma mudança no código. Para mudar os arquivos, troque para o modo Build (tecla Tab) e peça de novo.");
    }
  }

  const responderam = await rodada(ids, (id) => papelOpiniao(id, ids, foco), { fazendo: "Respondendo", guardar: ids.length > 1 ? 1 : 0 });
  if (responderam.length < 2) return;
  await rodada(responderam, (id) => papelReplica(id, responderam), { fazendo: "Lendo os outros", guardar: 1 });
  const fecho = await chamar(cerebro, PAPEL_FECHO, { fazendo: "Fechando a conversa", como: "jarvis" });
  if (fecho !== null && !calou(fecho)) dizer("jarvis", fecho);
}
