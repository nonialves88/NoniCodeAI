export type Modo = "leitura" | "escrita";

export type Escrever = (caminho: string, conteudo: string) => Promise<void>;

// Funcao de escrita de quem usa o nucleo; recebe o sinal para poder parar.
export type Gravar = (caminho: string, conteudo: string, sinal: AbortSignal) => Promise<void>;

export interface Mensagem {
  autor: string;
  texto: string;
}

export interface Contexto {
  mensagens: readonly Mensagem[];
  sinal: AbortSignal;
  escrever: Escrever;
}

export interface Agente {
  nome: string;
  responder(contexto: Contexto): Promise<string>;
}

export interface Opcoes {
  escrever: Gravar;
  modo?: Modo;
  sinal?: AbortSignal;
  // Chamada a cada mensagem, na hora em que ela entra na conversa.
  registrar?: (mensagem: Mensagem) => void;
  // Chamada quando um agente comeca a responder.
  aoChamar?: (agente: string) => void;
  // O que ja foi dito, ao continuar uma conversa. Os agentes veem, mas nao e registrado de novo.
  anteriores?: readonly Mensagem[];
}

// Cada agente responde uma vez, em ordem, vendo as mensagens anteriores.
export async function conversar(
  agentes: readonly Agente[],
  pedido: string,
  { escrever, modo = "leitura", sinal = new AbortController().signal, registrar, aoChamar, anteriores = [] }: Opcoes,
): Promise<Mensagem[]> {
  const mensagens: Mensagem[] = [...anteriores];
  const adicionar = (mensagem: Mensagem) => {
    mensagens.push(mensagem);
    registrar?.(mensagem);
  };
  adicionar({ autor: "dono", texto: pedido });

  const pendentes: Promise<void>[] = [];

  // Unico caminho de escrita que o nucleo entrega aos agentes.
  const escreverProtegido: Escrever = async (caminho, conteudo) => {
    sinal.throwIfAborted();
    if (modo !== "escrita") {
      throw new Error(`Escrita bloqueada no modo leitura: ${caminho}`);
    }
    const escrita = (async () => escrever(caminho, conteudo, sinal))();
    pendentes.push(escrita);
    await escrita;
  };

  try {
    for (const agente of agentes) {
      sinal.throwIfAborted();
      aoChamar?.(agente.nome);
      const resposta = agente.responder({
        mensagens: [...mensagens],
        sinal,
        escrever: escreverProtegido,
      });
      const texto = await comCancelamento(resposta, sinal);
      adicionar({ autor: agente.nome, texto });
    }
  } finally {
    // A conversa so encerra depois que nenhuma escrita iniciada esta em andamento.
    await Promise.allSettled(pendentes);
  }

  // O cancelamento pode ter chegado enquanto as escritas terminavam.
  sinal.throwIfAborted();
  return mensagens;
}

// Encerra a espera no cancelamento, mesmo que o agente ignore o sinal.
function comCancelamento<T>(promessa: Promise<T>, sinal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abortar = () => reject(sinal.reason);
    sinal.addEventListener("abort", abortar, { once: true });
    promessa
      .then(resolve, reject)
      .finally(() => sinal.removeEventListener("abort", abortar));
    if (sinal.aborted) abortar();
  });
}
