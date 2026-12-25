import { DatabaseSync } from "node:sqlite";
import type { Mensagem } from "./nucleo.js";

export interface Conversa {
  id: number;
  registrar(mensagem: Mensagem): void;
}

export interface Historico {
  novaConversa(): Conversa;
  // A conversa mais recente que tem mensagens, ou null.
  ultimaConversa(): Conversa | null;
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
  const ultima = banco.prepare("SELECT MAX(conversa_id) AS id FROM mensagem");
  const abrir = (id: number): Conversa => ({
    id,
    registrar: ({ autor, texto }) => {
      inserir.run(id, autor, texto);
    },
  });

  return {
    novaConversa: () => abrir(Number(criar.run().lastInsertRowid)),
    ultimaConversa() {
      const id = ultima.get()?.["id"];
      return id == null ? null : abrir(Number(id));
    },
    ler: (conversaId) =>
      listar.all(conversaId).map((linha) => ({
        autor: String(linha["autor"]),
        texto: String(linha["texto"]),
      })),
    fechar: () => banco.close(),
  };
}
