export type Modo = "leitura" | "escrita";

export type Escrever = (caminho: string, conteudo: string) => Promise<void>;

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
  escrever: Escrever;
  modo?: Modo;
  sinal?: AbortSignal;
}

// Cada agente responde uma vez, em ordem, vendo as mensagens anteriores.
export async function conversar(
  agentes: readonly Agente[],
  pedido: string,
  { escrever, modo = "leitura", sinal = new AbortController().signal }: Opcoes,
): Promise<Mensagem[]> {
  const mensagens: Mensagem[] = [{ autor: "dono", texto: pedido }];

  // Unico caminho de escrita que o nucleo entrega aos agentes.
  const escreverProtegido: Escrever = async (caminho, conteudo) => {
    sinal.throwIfAborted();
    if (modo !== "escrita") {
      throw new Error(`Escrita bloqueada no modo leitura: ${caminho}`);
    }
    await escrever(caminho, conteudo);
  };

  for (const agente of agentes) {
    sinal.throwIfAborted();
    const resposta = agente.responder({
      mensagens: [...mensagens],
      sinal,
      escrever: escreverProtegido,
    });
    const texto = await comCancelamento(resposta, sinal);
    mensagens.push({ autor: agente.nome, texto });
  }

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
