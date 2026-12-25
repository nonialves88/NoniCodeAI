// O que a janela e o terminal tem em comum: a pasta e a conversa abertas, uma resposta por vez.
import { mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { agenteClaude, agenteGemini, localizar, type Programas } from "./agentes.js";
import type { Conversa, Historico } from "./historico.js";
import { conversar, type Agente, type Mensagem } from "./nucleo.js";

export type Evento = { tipo: "chamando"; agente: string } | { tipo: "mensagem"; mensagem: Mensagem };

// O mesmo arquivo para a janela e para o terminal.
export function arquivoDoHistorico(env: NodeJS.ProcessEnv = process.env): string {
  const pasta = join(env["APPDATA"] ?? join(homedir(), ".config"), "NoniCodeAI");
  mkdirSync(pasta, { recursive: true });
  return join(pasta, "historico.db");
}

function conferirPasta(pasta: string): string {
  const completa = resolve(pasta);
  if (!statSync(completa, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`A pasta não existe: ${completa}`);
  }
  return completa;
}

export class Sessao {
  #pasta: string | null = null;
  #conversa: Conversa | null = null;
  #controle: AbortController | null = null;

  constructor(
    private readonly historico: Historico,
    private readonly ouvir: (evento: Evento) => void,
    private readonly programas: Programas = localizar(),
  ) {}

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

  async enviar(texto: string): Promise<"ok" | "cancelado"> {
    this.#exigirLivre();
    const pergunta = texto.trim();
    if (!pergunta) throw new Error("Escreva a pergunta.");
    if (!this.#pasta) throw new Error("Escolha a pasta do projeto.");
    const pasta = conferirPasta(this.#pasta);

    const controle = new AbortController();
    this.#controle = controle;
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
    try {
      const conversa = (this.#conversa ??= this.historico.novaConversa(pasta));
      const { claude, gemini } = this.programas;
      const agentes = [agenteClaude({ pasta, programa: claude }), agenteGemini({ pasta, programa: gemini })];
      await conversar(agentes.map(acompanhar), pergunta, {
        sinal: controle.signal,
        anteriores: this.historico.ler(conversa.id),
        escrever: async () => {}, // nunca chamada: os agentes reais so leem
        aoChamar: (agente) => this.ouvir({ tipo: "chamando", agente }),
        registrar: (mensagem) => {
          conversa.registrar(mensagem);
          this.ouvir({ tipo: "mensagem", mensagem });
        },
      });
      return "ok";
    } catch (erro) {
      if (controle.signal.aborted) return "cancelado";
      throw erro;
    } finally {
      await Promise.allSettled(respostas);
      this.#controle = null;
    }
  }

  parar() {
    this.#controle?.abort();
  }

  #exigirLivre() {
    if (this.#controle) throw new Error("Espere a resposta terminar, ou pare antes.");
  }
}
