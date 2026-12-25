import { DatabaseSync } from "node:sqlite";
import type { Mensagem } from "./nucleo.js";

export interface Conversa {
  id: number;
  registrar(mensagem: Mensagem): void;
}

export interface Historico {
  novaConversa(): Conversa;
  ler(conversaId: number): Mensagem[];
  fechar(): void;
}

// Guarda as mensagens em SQLite. Use ":memory:" para nao gravar em disco.
export function abrirHistorico(arquivo: string): Historico {
  const banco = new DatabaseSync(arquivo);
  banco.exec(`
    CREATE TABLE IF NOT EXISTS conversa (id INTEGER PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS mensagem (
      id INTEGER PRIMARY KEY,
      conversa_id INTEGER NOT NULL REFERENCES conversa (id),
      autor TEXT NOT NULL,
      texto TEXT NOT NULL
    );
  `);
  const criar = banco.prepare("INSERT INTO conversa DEFAULT VALUES");
  const inserir = banco.prepare(
    "INSERT INTO mensagem (conversa_id, autor, texto) VALUES (?, ?, ?)",
  );
  const listar = banco.prepare(
    "SELECT autor, texto FROM mensagem WHERE conversa_id = ? ORDER BY id",
  );

  return {
    novaConversa() {
      const id = Number(criar.run().lastInsertRowid);
      return {
        id,
        registrar: ({ autor, texto }) => {
          inserir.run(id, autor, texto);
        },
      };
    },
    ler: (conversaId) =>
      listar.all(conversaId).map((linha) => ({
        autor: String(linha["autor"]),
        texto: String(linha["texto"]),
      })),
    fechar: () => banco.close(),
  };
}
