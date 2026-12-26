import { DatabaseSync } from "node:sqlite";
import type { Mudanca } from "./copia.js";
import type { Mensagem } from "./nucleo.js";

export interface Conversa {
  id: number;
  pasta: string; // vazia nas conversas antigas, que nao guardavam a pasta
  registrar(mensagem: Mensagem): void;
}

export interface Resumo {
  id: number;
  pasta: string;
  titulo: string;
}

// Cada conversa tem no maximo uma mudanca esperando decisao e uma aplicada, para o Desfazer.
export type Estado = "pendente" | "aplicada";

export interface Historico {
  novaConversa(pasta?: string): Conversa;
  conversa(id: number): Conversa | null;
  // A conversa mais recente que tem mensagens, ou null. Com a pasta, so as dela.
  ultimaConversa(pasta?: string): Conversa | null;
  // As conversas com mensagens, da mais recente para a mais antiga.
  listar(): Resumo[];
  ler(conversaId: number): Mensagem[];
  mudanca(conversaId: number, estado: Estado): Mudanca | null;
  guardarMudanca(conversaId: number, estado: Estado, mudanca: Mudanca): void;
  apagarMudanca(conversaId: number, estado: Estado): void;
  fechar(): void;
}

// Guarda as mensagens em SQLite. Use ":memory:" para nao gravar em disco.
export function abrirHistorico(arquivo: string): Historico {
  const banco = new DatabaseSync(arquivo);
  // A janela e o terminal podem gravar ao mesmo tempo: espera em vez de falhar.
  banco.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS conversa (id INTEGER PRIMARY KEY, pasta TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS mensagem (
      id INTEGER PRIMARY KEY,
      conversa_id INTEGER NOT NULL REFERENCES conversa (id),
      autor TEXT NOT NULL,
      texto TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mudanca (
      conversa_id INTEGER NOT NULL REFERENCES conversa (id),
      estado TEXT NOT NULL,
      versao TEXT NOT NULL,
      arquivos TEXT NOT NULL,
      diff BLOB NOT NULL,
      revisada INTEGER NOT NULL,
      PRIMARY KEY (conversa_id, estado)
    );
  `);
  if (!banco.prepare("PRAGMA table_info(conversa)").all().some((coluna) => coluna["name"] === "pasta")) {
    banco.exec("ALTER TABLE conversa ADD COLUMN pasta TEXT NOT NULL DEFAULT ''");
  }

  const criar = banco.prepare("INSERT INTO conversa (pasta) VALUES (?)");
  const inserir = banco.prepare("INSERT INTO mensagem (conversa_id, autor, texto) VALUES (?, ?, ?)");
  const mensagens = banco.prepare("SELECT autor, texto FROM mensagem WHERE conversa_id = ? ORDER BY id");
  const buscar = banco.prepare("SELECT pasta FROM conversa WHERE id = ?");
  const resumos = banco.prepare(`
    SELECT c.id, c.pasta,
      (SELECT texto FROM mensagem WHERE conversa_id = c.id ORDER BY id LIMIT 1) AS titulo
    FROM conversa c JOIN (SELECT conversa_id, MAX(id) AS fim FROM mensagem GROUP BY conversa_id) m
      ON m.conversa_id = c.id
    ORDER BY m.fim DESC LIMIT 200
  `);
  const ultima = banco.prepare(`
    SELECT c.id, c.pasta FROM mensagem m JOIN conversa c ON c.id = m.conversa_id
    WHERE ?1 IS NULL OR c.pasta = ?1 ORDER BY m.id DESC LIMIT 1
  `);
  const lerMudanca = banco.prepare("SELECT versao, arquivos, diff, revisada FROM mudanca WHERE conversa_id = ? AND estado = ?");
  const gravarMudanca = banco.prepare("INSERT OR REPLACE INTO mudanca VALUES (?, ?, ?, ?, ?, ?)");
  const tirarMudanca = banco.prepare("DELETE FROM mudanca WHERE conversa_id = ? AND estado = ?");
  const abrir = (id: number, pasta: string): Conversa => ({
    id,
    pasta,
    registrar: ({ autor, texto }) => {
      inserir.run(id, autor, texto);
    },
  });

  return {
    novaConversa: (pasta = "") => abrir(Number(criar.run(pasta).lastInsertRowid), pasta),
    conversa(id) {
      const linha = buscar.get(id);
      return linha ? abrir(id, String(linha["pasta"])) : null;
    },
    ultimaConversa(pasta) {
      const linha = ultima.get(pasta ?? null);
      return linha ? abrir(Number(linha["id"]), String(linha["pasta"])) : null;
    },
    listar: () =>
      resumos.all().map((linha) => ({
        id: Number(linha["id"]),
        pasta: String(linha["pasta"]),
        titulo: String(linha["titulo"]).replace(/\s+/g, " ").trim().slice(0, 80),
      })),
    ler: (conversaId) =>
      mensagens.all(conversaId).map((linha) => ({
        autor: String(linha["autor"]),
        texto: String(linha["texto"]),
      })),
    mudanca(conversaId, estado) {
      const linha = lerMudanca.get(conversaId, estado);
      return linha
        ? {
            versao: String(linha["versao"]),
            arquivos: JSON.parse(String(linha["arquivos"])) as Mudanca["arquivos"],
            diff: linha["diff"] as Uint8Array,
            revisada: linha["revisada"] === 1,
          }
        : null;
    },
    guardarMudanca(conversaId, estado, { versao, arquivos, diff, revisada }) {
      gravarMudanca.run(conversaId, estado, versao, JSON.stringify(arquivos), diff, revisada ? 1 : 0);
    },
    apagarMudanca(conversaId, estado) {
      tirarMudanca.run(conversaId, estado);
    },
    fechar: () => banco.close(),
  };
}
