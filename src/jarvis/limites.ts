// Quantas chamadas os agentes podem fazer. E contagem de chamadas, nao custo nem cota real do plano.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const HORA = 3_600_000;
export const POR_PEDIDO = 12;
export const POR_HORA = 30;
export const POR_DIA = 200;
const PAUSA = HORA / 2;

interface Registro {
  t: number;
  agente: string;
  ate?: number; // com isto, e uma pausa, nao uma chamada
}

// Fica em arquivo, uma linha por registro, para a janela e o terminal contarem juntos.
export class Limites {
  constructor(
    private readonly arquivo: string,
    private readonly agora: () => number = Date.now,
  ) {}

  #ler(): Registro[] {
    let texto = "";
    try {
      texto = readFileSync(this.arquivo, "utf8");
    } catch {
      return [];
    }
    const linhas = texto.split("\n").filter(Boolean);
    const registros = linhas.flatMap((linha): Registro[] => {
      try {
        return [JSON.parse(linha) as Registro];
      } catch {
        return []; // linha cortada por uma queda
      }
    });
    const recentes = registros.filter(({ t }) => t > this.agora() - 24 * HORA);
    if (linhas.length > 2000) writeFileSync(this.arquivo, recentes.map((r) => `${JSON.stringify(r)}\n`).join(""));
    return recentes;
  }

  #gravar(registro: Registro) {
    mkdirSync(dirname(this.arquivo), { recursive: true });
    appendFileSync(this.arquivo, `${JSON.stringify(registro)}\n`);
  }

  // Devolve o motivo de nao poder chamar, ou null quando a chamada foi contada.
  reservar(agente: string): string | null {
    const registros = this.#ler();
    const t = this.agora();
    const falta = Math.max(0, ...registros.filter((r) => r.agente === agente && r.ate).map((r) => r.ate! - t));
    if (falta > 0) return `chegou ao limite do plano; volta a tentar em ${Math.ceil(falta / 60_000)} min`;
    const chamadas = registros.filter((r) => !r.ate);
    if (chamadas.length >= POR_DIA) return `limite de ${POR_DIA} chamadas por dia`;
    if (chamadas.filter((r) => r.agente === agente && r.t > t - HORA).length >= POR_HORA) return `limite de ${POR_HORA} chamadas por hora`;
    this.#gravar({ t, agente });
    return null;
  }

  // Quem bateu no limite do plano descansa. O programa nunca troca de conta.
  pausar(agente: string) {
    const t = this.agora();
    this.#gravar({ t, agente, ate: t + PAUSA });
  }
}
