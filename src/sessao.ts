// O que a janela e o terminal tem em comum: a pasta e a conversa abertas, uma resposta por vez.
import { mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { agenteClaude, agenteGemini, editorClaude, falhou, localizar, type Programas } from "./agentes.js";
import { Copias, DIFF, trechoDoArquivo, type Mudanca } from "./copia.js";
import type { Conversa, Historico } from "./historico.js";
import { conversar, type Agente, type Mensagem } from "./nucleo.js";

export type Evento =
  | { tipo: "chamando"; agente: string }
  | { tipo: "mensagem"; mensagem: Mensagem }
  | { tipo: "aviso"; texto: string };

const REVISAR = `O claude acabou de mudar o projeto a pedido do dono. Os arquivos ja estao mudados, e o que mudou esta em ${DIFF}. Revise a mudanca: diga se ela atende ao pedido e aponte so problemas reais, com arquivo e linha. Voce esta no modo leitura: nao altere nada.`;

// O mesmo arquivo para a janela e para o terminal.
export function arquivoDoHistorico(env: NodeJS.ProcessEnv = process.env): string {
  const pasta = join(env["APPDATA"] ?? join(homedir(), ".config"), "NoniCodeAI");
  mkdirSync(pasta, { recursive: true });
  return join(pasta, "historico.db");
}

export function pastaDasCopias(env: NodeJS.ProcessEnv = process.env): string {
  return join(env["LOCALAPPDATA"] ?? join(homedir(), ".cache"), "NoniCodeAI", "copias");
}

function conferirPasta(pasta: string): string {
  const completa = resolve(pasta);
  if (!statSync(completa, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`A pasta não existe: ${completa}`);
  }
  return completa;
}

const nomes = ({ arquivos }: Mudanca) => arquivos.map(({ nome }) => nome).join(", ");
// Os agentes nunca gravam por aqui: quem edita usa as proprias ferramentas, na copia.
const naoEscreve = async () => {};

export class Sessao {
  #pasta: string | null = null;
  #conversa: Conversa | null = null;
  #controle: AbortController | null = null;
  #copias: Copias;

  constructor(
    private readonly historico: Historico,
    private readonly ouvir: (evento: Evento) => void,
    private readonly programas: Programas = localizar(),
    pastaCopias = pastaDasCopias(),
  ) {
    this.#copias = new Copias(pastaCopias);
  }

  get pasta() {
    return this.#pasta;
  }

  get conversaId() {
    return this.#conversa?.id ?? null;
  }

  get ocupada() {
    return this.#controle !== null;
  }

  usarPasta(pasta: string) {
    this.#exigirLivre();
    this.#pasta = conferirPasta(pasta);
    this.#conversa = null;
  }

  nova() {
    this.#exigirLivre();
    this.#conversa = null;
  }

  abrir(id: number): Mensagem[] {
    this.#exigirLivre();
    const conversa = this.historico.conversa(id);
    if (!conversa) throw new Error("Essa conversa não existe mais.");
    this.#conversa = conversa;
    this.#pasta = conversa.pasta || null;
    return this.historico.ler(id);
  }

  // Retoma a ultima conversa da pasta aberta. Sem nenhuma, devolve a lista vazia.
  continuar(): Mensagem[] {
    this.#exigirLivre();
    this.#conversa = this.#pasta ? this.historico.ultimaConversa(this.#pasta) : null;
    return this.#conversa ? this.historico.ler(this.#conversa.id) : [];
  }

  // A mudanca esperando decisao e a ultima aplicada, que ainda da para desfazer.
  get mudanca() {
    const ler = (estado: "pendente" | "aplicada") => {
      const mudanca = this.#conversa && this.historico.mudanca(this.#conversa.id, estado);
      return mudanca && { versao: mudanca.versao, arquivos: mudanca.arquivos, revisada: mudanca.revisada };
    };
    return { pendente: ler("pendente"), aplicada: ler("aplicada") };
  }

  verArquivo(nome: string): string {
    return trechoDoArquivo(this.#pendente().mudanca, nome);
  }

  async enviar(texto: string): Promise<"ok" | "cancelado"> {
    return this.#pedir(texto, async (pergunta, pasta, conversa, sinal) => {
      // O nucleo nao espera quem foi cancelado; a sessao espera, para nada ficar rodando depois dela.
      const respostas: Promise<string>[] = [];
      const acompanhar = ({ nome, responder }: Agente): Agente => ({
        nome,
        responder(contexto) {
          const resposta = responder(contexto);
          respostas.push(resposta);
          return resposta;
        },
      });
      const { claude, gemini } = this.programas;
      const agentes = [agenteClaude({ pasta, programa: claude }), agenteGemini({ pasta, programa: gemini })];
      try {
        await conversar(agentes.map(acompanhar), pergunta, {
          sinal,
          anteriores: this.historico.ler(conversa.id),
          escrever: naoEscreve,
          aoChamar: (agente) => this.ouvir({ tipo: "chamando", agente }),
          registrar: (mensagem) => this.#registrar(conversa, mensagem),
        });
      } finally {
        await Promise.allSettled(respostas);
      }
    });
  }

  // O Claude edita a copia e o Gemini revisa. Com uma mudanca pendente, continua nela.
  async editar(texto: string): Promise<"ok" | "cancelado"> {
    return this.#pedir(texto, (pedido, pasta, conversa, sinal) =>
      this.#travado(conversa, async () => {
        const { id } = conversa;
        const copias = this.#copias;
        const anterior = this.historico.mudanca(id, "pendente");
        if (anterior) {
          if (!copias.existe(id)) throw new Error("A cópia desta mudança sumiu do disco. Aplique ou descarte a mudança.");
          this.#avisar("Ajustando a mudança pendente.");
          await copias.restaurar(id, anterior.versao);
        } else {
          const { sujo } = await copias.criar(id, pasta, sinal);
          if (sujo) this.#avisar("O projeto tem mudanças sem commit. Elas ficaram de fora desta edição, que parte do último commit.");
        }

        try {
          this.#registrar(conversa, { autor: "dono", texto: pedido });
          const { claude, gemini } = this.programas;
          const copia = copias.pasta(id);
          const resposta = await this.#responder(conversa, editorClaude({ pasta: copia, programa: claude }), sinal);
          if (falhou(resposta)) return;
          const gravado = await copias.gravar(id);
          sinal.throwIfAborted();
          if (!gravado) return this.#avisar("O Claude não mudou nenhum arquivo.");
          const { mudanca, ignorados } = gravado;
          if (ignorados.length) {
            this.#avisar(`O git deste projeto ignora estes arquivos, e eles ficaram de fora: ${ignorados.slice(0, 20).join(", ")}`);
          }
          if (!mudanca.arquivos.length) {
            this.historico.apagarMudanca(id, "pendente");
            return this.#avisar("Os arquivos voltaram ao original. Não há nada para aplicar.");
          }
          this.historico.guardarMudanca(id, "pendente", mudanca);

          copias.publicarDiff(id, mudanca.diff);
          const revisor = agenteGemini({ pasta: copia, programa: gemini, papel: REVISAR });
          const revisada = !falhou(await this.#responder(conversa, revisor, sinal));
          this.historico.guardarMudanca(id, "pendente", { ...mudanca, revisada });
        } finally {
          // O que nao foi gravado e jogado fora. Falhar aqui nao pode esconder o erro de verdade.
          const boa = this.historico.mudanca(id, "pendente");
          await (boa ? copias.restaurar(id, boa.versao) : this.#limpar(id)).catch(() => {});
        }
      }),
    );
  }

  // Leva ao projeto a mudanca que o dono viu, e so ela.
  async aplicar(versao: string) {
    await this.#decidir(async (conversa) => {
      const { mudanca } = this.#pendente();
      if (mudanca.versao !== versao) throw new Error("A mudança mudou desde que você viu. Confira de novo antes de aplicar.");
      await this.#copias.entregar(conferirPasta(conversa.pasta), mudanca);
      this.historico.guardarMudanca(conversa.id, "aplicada", mudanca);
      this.historico.apagarMudanca(conversa.id, "pendente");
      this.#registrar(conversa, { autor: "nonicode", texto: `Mudança aplicada no projeto: ${nomes(mudanca)}.` });
      await this.#limpar(conversa.id);
    });
  }

  async descartar() {
    await this.#decidir(async (conversa) => {
      this.#pendente();
      this.historico.apagarMudanca(conversa.id, "pendente");
      this.#registrar(conversa, { autor: "nonicode", texto: "Mudança descartada. O projeto ficou como estava." });
      await this.#limpar(conversa.id);
    });
  }

  async desfazer() {
    await this.#decidir(async (conversa) => {
      const mudanca = this.historico.mudanca(conversa.id, "aplicada");
      if (!mudanca) throw new Error("Não há mudança aplicada para desfazer nesta conversa.");
      await this.#copias.entregar(conferirPasta(conversa.pasta), mudanca, true);
      this.historico.apagarMudanca(conversa.id, "aplicada");
      this.#registrar(conversa, { autor: "nonicode", texto: `Mudança desfeita no projeto: ${nomes(mudanca)}.` });
    });
  }

  parar() {
    this.#controle?.abort();
  }

  #registrar(conversa: Conversa, mensagem: Mensagem) {
    conversa.registrar(mensagem);
    this.ouvir({ tipo: "mensagem", mensagem });
  }

  #avisar(texto: string) {
    this.ouvir({ tipo: "aviso", texto });
  }

  async #responder(conversa: Conversa, agente: Agente, sinal: AbortSignal): Promise<string> {
    this.ouvir({ tipo: "chamando", agente: agente.nome });
    const texto = await agente.responder({ mensagens: this.historico.ler(conversa.id), sinal, escrever: naoEscreve });
    sinal.throwIfAborted();
    this.#registrar(conversa, { autor: agente.nome, texto });
    return texto;
  }

  #pendente(): { conversa: Conversa; mudanca: Mudanca } {
    const conversa = this.#conversa;
    const mudanca = conversa && this.historico.mudanca(conversa.id, "pendente");
    if (!mudanca) throw new Error("Não há mudança pendente nesta conversa.");
    return { conversa, mudanca };
  }

  // A copia que sobrar nao atrapalha: a proxima edicao apaga antes de comecar.
  async #limpar(id: number) {
    try {
      this.#copias.descartar(id);
    } catch {}
  }

  async #travado<T>(conversa: Conversa, fazer: () => Promise<T>): Promise<T> {
    const soltar = this.#copias.travar(conversa.id);
    try {
      return await fazer();
    } finally {
      soltar();
    }
  }

  async #decidir(fazer: (conversa: Conversa) => Promise<void>) {
    this.#exigirLivre();
    const conversa = this.#conversa;
    if (!conversa) throw new Error("Não há mudança pendente nesta conversa.");
    this.#controle = new AbortController();
    try {
      await this.#travado(conversa, () => fazer(conversa));
    } finally {
      this.#controle = null;
    }
  }

  async #pedir(
    texto: string,
    fazer: (pedido: string, pasta: string, conversa: Conversa, sinal: AbortSignal) => Promise<void>,
  ): Promise<"ok" | "cancelado"> {
    this.#exigirLivre();
    const pedido = texto.trim();
    if (!pedido) throw new Error("Escreva a pergunta.");
    if (!this.#pasta) throw new Error("Escolha a pasta do projeto.");
    const pasta = conferirPasta(this.#pasta);
    const controle = new AbortController();
    this.#controle = controle;
    try {
      const conversa = (this.#conversa ??= this.historico.novaConversa(pasta));
      await fazer(pedido, pasta, conversa, controle.signal);
      return "ok";
    } catch (erro) {
      if (controle.signal.aborted) return "cancelado";
      throw erro;
    } finally {
      this.#controle = null;
    }
  }

  #exigirLivre() {
    if (this.#controle) throw new Error("Espere a resposta terminar, ou pare antes.");
  }
}
