// O que o ChatGPT ve do projeto: uma lista de arquivos e o conteudo de parte deles. Ele nao abre a pasta.
import { execFile } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { ambiente, noPath } from "../processo.js";

const MAX_TOTAL = 60_000;
const MAX_ARQUIVO = 20_000;
const NOME_SECRETO = /(^|\/)\.env|secret|senha|password|credential|credencia|token|\.(pem|key|pfx|p12|jks|keystore)$|id_(rsa|ed25519)/i;
const CONTEUDO_SECRETO = /-----BEGIN [A-Z ]*PRIVATE KEY|\b(sk|ghp|gho|github_pat|xox[bp]|AKIA|AIza)[-_A-Za-z0-9]{16,}|(password|senha|secret|token|api[_-]?key)["']?\s*[:=]\s*["'][^"'\s]{8,}/i;
export const pareceSecreto = (nome: string) => NOME_SECRETO.test(nome);

function listar(pasta: string, sinal: AbortSignal): Promise<string[]> {
  const exe = noPath(process.platform === "win32" ? "git.exe" : "git");
  if (!exe) return Promise.resolve([]);
  return new Promise((pronto) => {
    execFile(
      exe,
      ["--no-optional-locks", "-c", "core.fsmonitor=false", "ls-files", "-z"],
      { cwd: pasta, env: ambiente(), windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 30_000, signal: sinal },
      (erro, saida) => pronto(erro ? [] : saida.split("\0").filter(Boolean)),
    );
  });
}

function ler(caminho: string): string | null {
  try {
    const dados = lstatSync(caminho);
    if (!dados.isFile() || dados.size > MAX_ARQUIVO) return null; // atalho pode levar para fora da pasta
    const texto = readFileSync(caminho, "utf8");
    return texto.includes("\0") || CONTEUDO_SECRETO.test(texto) ? null : texto;
  } catch {
    return null;
  }
}

export async function retrato(pasta: string, pedido: string, sinal: AbortSignal): Promise<string> {
  const nomes = (await listar(pasta, sinal)).filter((nome) => !pareceSecreto(nome));
  if (!nomes.length) return "(A pasta nao tem arquivos no git: voce nao ve nada do projeto.)";
  const texto = pedido.toLowerCase();
  const peso = (nome: string) => {
    if (texto.includes(nome.toLowerCase())) return 0;
    if (texto.includes(basename(nome).toLowerCase())) return 1;
    if (/^(readme|package\.json|pyproject|claude\.md|agents\.md)/i.test(nome)) return 2;
    return /(^|\/)(node_modules|dist|build|vendor)\/|lock|\.(min\.js|svg|csv|map)$/i.test(nome) ? 4 : 3;
  };
  const partes: string[] = [];
  let sobra = MAX_TOTAL;
  for (const nome of nomes.toSorted((a, b) => peso(a) - peso(b))) {
    if (sobra < 500) break;
    const conteudo = ler(join(pasta, nome));
    if (conteudo === null || conteudo.length > sobra) continue;
    partes.push(`=== ${nome} ===\n${conteudo}`);
    sobra -= conteudo.length;
  }
  const lista = nomes.slice(0, 800).join("\n");
  return `ARQUIVOS DO PROJETO\n${lista}\n\nCONTEUDO DE ${partes.length} DE ${nomes.length} ARQUIVOS\n${partes.join("\n\n")}`;
}
