// A copia em que o agente edita, e a entrega do que foi aprovado ao projeto.
// Cada conversa tem raiz/<id>/copia (o que o agente ve) e raiz/<id>/git (fora do alcance dele):
// assim, nada do que ele escreve vira configuracao ou gancho que o git execute depois.
import { execFile } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ambiente, noPath } from "./processo.js";

export interface Arquivo {
  nome: string;
  tipo: "novo" | "mudado" | "apagado";
  mais: number;
  menos: number;
  atencao: boolean; // pode fazer um programa rodar comandos sozinho
}

export interface Mudanca {
  versao: string;
  arquivos: Arquivo[];
  diff: Uint8Array; // em bytes: o arquivo pode nao ser UTF-8
  revisada: boolean;
}

export const DIFF = "NONICODE-MUDANCAS.diff";
const BASE = "refs/nonicode/base";
const ATENCAO =
  /(^|\/)(\.claude|\.gemini|\.cursor|\.codex|\.vscode|\.idea|\.husky|\.githooks|\.github\/(workflows|actions)|\.devcontainer)\/|(^|\/)(package\.json|\.npmrc|\.mcp\.json|\.envrc|\.gitattributes|\.gitmodules|CLAUDE\.md|GEMINI\.md|AGENTS\.md|[^/]+\.(bat|cmd|ps1))$/i;

interface Opcoes {
  pasta: string;
  aceita?: number[];
  entrada?: string | Uint8Array;
  sinal?: AbortSignal;
}

export class Copias {
  #semGanchos: string;

  constructor(private readonly raiz: string) {
    this.#semGanchos = join(raiz, "_sem-ganchos");
  }

  #git(args: string[], { pasta, aceita = [0], entrada, sinal }: Opcoes): Promise<{ codigo: number; saida: Buffer }> {
    mkdirSync(this.#semGanchos, { recursive: true });
    const exe = noPath(process.platform === "win32" ? "git.exe" : "git");
    if (!exe) return Promise.reject(new Error("Não encontrei o git neste computador."));
    const fixos = [
      `core.hooksPath=${this.#semGanchos}`, "core.fsmonitor=false", "gc.auto=0", "maintenance.auto=false",
      "commit.gpgsign=false", "core.quotePath=false", "core.longpaths=true", "user.name=NoniCodeAI",
      "user.email=nonicode@localhost",
    ].flatMap((ajuste) => ["-c", ajuste]);
    return new Promise((pronto, falhar) => {
      const filho = execFile(
        exe,
        ["--no-optional-locks", ...fixos, ...args],
        {
          cwd: pasta,
          env: { ...ambiente(), GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1", LC_ALL: "C" },
          windowsHide: true,
          encoding: "buffer",
          maxBuffer: 64 * 1024 * 1024,
          timeout: 120_000,
          ...(sinal && { signal: sinal }),
        },
        (erro, saida, erros) => {
          if (sinal?.aborted) return falhar(sinal.reason);
          const codigo = erro ? erro.code : 0;
          if (typeof codigo === "number" && aceita.includes(codigo)) return pronto({ codigo, saida });
          if (erro?.message.includes("maxBuffer")) return falhar(new Error("A mudança é grande demais para mostrar."));
          const motivo = erros.toString("utf8").trim() || erro?.message || "";
          falhar(new Error(`O git recusou (${args.find((a) => /^[a-z]/.test(a))}): ${motivo.slice(0, 500)}`));
        },
      );
      filho.stdin?.on("error", () => {});
      filho.stdin?.end(entrada);
    });
  }

  #lugar(id: number) {
    const base = join(this.raiz, String(id));
    return { base, copia: join(base, "copia"), git: join(base, "git") };
  }

  #naCopia(id: number, args: string[], opcoes: Omit<Opcoes, "pasta"> = {}) {
    const { copia, git } = this.#lugar(id);
    return this.#git(["-c", "core.symlinks=false", `--git-dir=${git}`, `--work-tree=${copia}`, ...args], {
      ...opcoes,
      pasta: copia,
    });
  }

  pasta(id: number) {
    return this.#lugar(id).copia;
  }

  existe(id: number) {
    return existsSync(this.#lugar(id).git);
  }

  // Impede que a janela e o terminal mexam na mesma mudanca. O sistema solta a trava sozinho se o programa cair.
  travar(id: number): () => void {
    mkdirSync(this.raiz, { recursive: true });
    const trava = new DatabaseSync(join(this.raiz, `${id}.trava`));
    try {
      trava.exec("BEGIN EXCLUSIVE");
    } catch {
      trava.close();
      throw new Error("Esta mudança está em uso em outra janela. Espere ela terminar.");
    }
    return () => trava.close();
  }

  // Copia o ultimo commit do projeto. Devolve se havia mudanca sem commit, que fica de fora, a menos que se peca `comTrabalho`.
  async criar(id: number, projeto: string, sinal: AbortSignal, comTrabalho?: (nome: string) => boolean): Promise<{ sujo: boolean }> {
    const { base, copia, git } = this.#lugar(id);
    const noProjeto = { pasta: projeto, sinal };
    const topo = await this.#git(["rev-parse", "--show-toplevel"], { ...noProjeto, aceita: [0, 128] });
    if (topo.codigo) throw new Error("Para editar, a pasta precisa ser um projeto com git.");
    const mesma = (caminho: string) => {
      const real = realpathSync.native(caminho);
      return process.platform === "win32" ? real.toLowerCase() : real;
    };
    if (mesma(topo.saida.toString("utf8").trim()) !== mesma(projeto)) {
      throw new Error("Para editar, escolha a pasta raiz do projeto com git.");
    }
    const cabeca = await this.#git(["rev-parse", "--verify", "-q", "HEAD"], { ...noProjeto, aceita: [0, 1, 128] });
    if (cabeca.codigo) throw new Error("Para editar, o projeto precisa ter pelo menos um commit no git.");
    const sujo = (await this.#git(["status", "--porcelain"], noProjeto)).saida.length > 0;

    apagar(base); // sobra de uma edicao interrompida
    mkdirSync(base, { recursive: true });
    try {
      // --no-hardlinks: os objetos da copia nao sao os mesmos arquivos do projeto.
      await this.#git(
        ["-c", "core.symlinks=false", "clone", "-q", "--no-checkout", "--no-hardlinks", "--no-tags", "--template=", `--separate-git-dir=${git}`, projeto, copia],
        { pasta: base, sinal },
      );
      rmSync(join(copia, ".git"));
      await this.#naCopia(id, ["remote", "remove", "origin"], { sinal });
      await this.#naCopia(id, ["checkout", "-q", "--detach", cabeca.saida.toString("utf8").trim()], { sinal });
      if (sujo && comTrabalho) await this.#trazerTrabalho(id, projeto, comTrabalho, sinal);
      await this.#naCopia(id, ["update-ref", BASE, "HEAD"], { sinal });
      mkdirSync(join(git, "info"), { recursive: true });
      writeFileSync(join(git, "info", "exclude"), `/${DIFF}\n`);
    } catch (erro) {
      this.descartar(id);
      throw erro;
    }
    return { sujo };
  }

  // Leva para a copia o que o dono ja mudou e ainda nao virou commit. O que o git ignora fica de fora.
  async #trazerTrabalho(id: number, projeto: string, serve: (nome: string) => boolean, sinal: AbortSignal) {
    const opcoes = { pasta: projeto, sinal };
    const mudados = lista((await this.#git(["diff", "--name-only", "--no-renames", "--no-ext-diff", "-z", "HEAD"], opcoes)).saida);
    const novos = lista((await this.#git(["ls-files", "--others", "--exclude-standard", "-z"], opcoes)).saida);
    for (const nome of [...mudados, ...novos.filter(serve)]) {
      const destino = join(this.pasta(id), nome);
      const dados = lstatSync(join(projeto, nome), { throwIfNoEntry: false });
      if (!dados) rmSync(destino, { force: true });
      else if (dados.isFile()) {
        mkdirSync(dirname(destino), { recursive: true });
        writeFileSync(destino, readFileSync(join(projeto, nome)));
      }
    }
    await this.#naCopia(id, ["add", "-A"], { sinal });
    await this.#naCopia(id, ["commit", "-q", "--no-verify", "--allow-empty", "-m", "trabalho"], { sinal });
  }

  // O diff de um arquivo com `contexto` linhas em volta, e o arquivo como estava antes.
  async trecho(id: number, nome: string, contexto: number) {
    const diff = await this.#naCopia(id, ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--no-color", `-U${contexto}`, BASE, "HEAD", "--", nome]);
    const antes = await this.#naCopia(id, ["show", `${BASE}:${nome}`], { aceita: [0, 128] });
    const linhas = (saida: Buffer) => saida.toString("utf8").split("\n");
    const todas = linhas(diff.saida);
    const inicio = todas.findIndex((l) => l.startsWith("@@ "));
    return {
      binario: todas.some((l) => l.startsWith("Binary files ")),
      linhas: inicio < 0 ? [] : todas.slice(inicio),
      antes: linhas(antes.saida).map((l) => l.replace(/\r$/, "")),
    };
  }

  // Grava o que mudou desde a ultima gravacao. Devolve null se nada mudou.
  async gravar(id: number): Promise<{ mudanca: Mudanca; ignorados: string[] } | null> {
    if (this.#plantados(id).length) throw new Error("Apareceu um repositório git dentro da cópia, e isso não é permitido.");
    rmSync(join(this.pasta(id), DIFF), { force: true });
    await this.#naCopia(id, ["add", "-A"]);
    const ignorados = lista((await this.#naCopia(id, ["ls-files", "--others", "--ignored", "--exclude-standard", "-z"])).saida);
    const igual = await this.#naCopia(id, ["diff", "--cached", "--quiet", "--no-ext-diff", "HEAD"], { aceita: [0, 1] });
    if (!igual.codigo) return null;
    await this.#naCopia(id, ["commit", "-q", "--no-verify", "-m", "mudanca"]);
    const versao = (await this.#naCopia(id, ["rev-parse", "HEAD"])).saida.toString("utf8").trim();

    const comum = ["--no-ext-diff", "--no-textconv", "--no-renames", BASE, "HEAD", "--"];
    // Cada item vem como ":modo modo id id letra" seguido do nome.
    const brutos = lista((await this.#naCopia(id, ["diff", "--raw", "-z", ...comum])).saida);
    const nomes = brutos.filter((_, i) => i % 2 === 1);
    if (brutos.some((item, i) => i % 2 === 0 && /\b(120000|160000)\b/.test(item))) {
      throw new Error("A mudança mexe em atalho ou submódulo do git, e isso ainda não é permitido.");
    }
    const filtros = nomes.length
      ? lista((await this.#naCopia(id, ["check-attr", "-z", "--stdin", "filter"], { entrada: nomes.join("\0") + "\0" })).saida)
      : [];
    const lfs = filtros.findIndex((valor, i) => i % 3 === 2 && valor === "lfs");
    if (lfs >= 0) throw new Error(`A mudança mexe em ${filtros[lfs - 2]}, que está no Git LFS, e isso ainda não é permitido.`);

    const numeros = lista((await this.#naCopia(id, ["diff", "--numstat", "-z", ...comum])).saida);
    const arquivos = numeros.map((item): Arquivo => {
      const [mais, menos, ...nome] = item.split("\t");
      const caminho = nome.join("\t");
      const letra = brutos[nomes.indexOf(caminho) * 2]?.at(-1);
      const tipo = letra === "A" ? "novo" : letra === "D" ? "apagado" : "mudado";
      return { nome: caminho, tipo, mais: Number(mais) || 0, menos: Number(menos) || 0, atencao: ATENCAO.test(caminho) };
    });
    const formato = ["--binary", "--full-index", "--no-color", "-U3", "--src-prefix=a/", "--dst-prefix=b/"];
    const diff = (await this.#naCopia(id, ["diff", ...formato, ...comum])).saida;
    return { mudanca: { versao, arquivos, diff, revisada: false }, ignorados };
  }

  // Volta a copia a uma versao gravada, sem sobras.
  async restaurar(id: number, versao: string) {
    for (const caminho of this.#plantados(id)) apagar(caminho);
    await this.#naCopia(id, ["reset", "-q", "--hard", versao]);
    await this.#naCopia(id, ["clean", "-q", "-f", "-d", "-x"]);
    rmSync(join(this.pasta(id), DIFF), { force: true });
  }

  // Deixa as mudancas na copia para o revisor ler. Nao entra na entrega.
  publicarDiff(id: number, diff: Uint8Array) {
    writeFileSync(join(this.pasta(id), DIFF), diff);
  }

  descartar(id: number) {
    apagar(this.#lugar(id).base);
  }

  // Leva a mudanca aos arquivos do projeto, ou a desfaz. E tudo ou nada, sem commit.
  async entregar(projeto: string, { diff, arquivos }: Mudanca, desfazer = false) {
    const antes = arquivos.map((arquivo) => {
      const caminho = join(projeto, arquivo.nome);
      return { ...arquivo, caminho, bytes: lerSeExiste(caminho) };
    });
    const args = ["apply", "--whitespace=nowarn", "--no-ignore-whitespace", ...(desfazer ? ["-R"] : []), "-"];
    try {
      await this.#git(args, { pasta: projeto, entrada: diff });
      // No Windows, o git pode dizer que deu certo sem ter gravado um dos arquivos.
      for (const { nome, tipo, mais, menos, caminho, bytes } of antes) {
        const agora = lerSeExiste(caminho);
        const deveExistir = tipo !== (desfazer ? "novo" : "apagado");
        const igual = tipo === "mudado" && mais + menos > 0 && agora !== null && bytes?.equals(agora);
        if ((agora !== null) !== deveExistir || igual) throw new Error(`O git não gravou ${nome}.`);
      }
    } catch (erro) {
      // O git confere antes de gravar, mas pode parar no meio se um arquivo estiver preso por outro programa.
      for (const { caminho, bytes } of antes) {
        const agora = lerSeExiste(caminho);
        if (bytes === null ? agora === null : agora?.equals(bytes)) continue;
        if (bytes === null) rmSync(caminho, { force: true });
        else {
          mkdirSync(dirname(caminho), { recursive: true });
          writeFileSync(caminho, bytes);
        }
      }
      const texto = (erro as Error).message;
      const culpados = arquivos.filter(({ nome }) => texto.includes(nome)).map(({ nome }) => nome);
      const oque = desfazer ? "desfazer" : "aplicar";
      throw new Error(
        culpados.length
          ? `Não deu para ${oque}: o projeto mudou nos mesmos pontos de ${culpados.join(", ")}. Nada foi alterado.`
          : `Não deu para ${oque}, e nada foi alterado. ${texto}`,
      );
    }
  }

  // O git obedece a configuracao de um repositorio aninhado, inclusive comandos: nenhum pode existir na copia.
  #plantados(id: number) {
    return [...percorrer(this.pasta(id))].filter((e) => /^(\.git|git~\d+)$/i.test(e.nome)).map((e) => e.caminho);
  }
}

// O trecho de um arquivo dentro da mudanca, para mostrar na tela.
export function trechoDoArquivo({ diff, arquivos }: Mudanca, nome: string): string {
  const indice = arquivos.findIndex((arquivo) => arquivo.nome === nome);
  const trecho = new TextDecoder().decode(diff).split(/^(?=diff --git )/m)[indice];
  if (indice < 0 || trecho === undefined) throw new Error("Esse arquivo não está na mudança.");
  if (/^GIT binary patch$/m.test(trecho)) return "(arquivo binário)";
  const inicio = trecho.search(/^@@ /m);
  const linhas = inicio < 0 ? "(só mudou a existência ou a permissão do arquivo)" : trecho.slice(inicio);
  return linhas.length > 200_000 ? `${linhas.slice(0, 200_000)}\n(o resto é grande demais para mostrar)` : linhas;
}

const lista = (saida: Buffer) => saida.toString("utf8").split("\0").filter(Boolean);

function lerSeExiste(caminho: string): Buffer | null {
  try {
    return readFileSync(caminho);
  } catch (erro) {
    if (["ENOENT", "ENOTDIR"].includes((erro as NodeJS.ErrnoException).code ?? "")) return null;
    throw erro;
  }
}

// Nao entra em atalhos, que podem levar para fora da pasta.
function* percorrer(pasta: string): Generator<{ nome: string; caminho: string; arquivo: boolean }> {
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, item.name);
    yield { nome: item.name, caminho, arquivo: item.isFile() };
    if (item.isDirectory()) yield* percorrer(caminho);
  }
}

function apagar(caminho: string) {
  if (!existsSync(caminho)) return;
  // No Windows, os objetos do git sao so leitura e nao podem ser apagados assim.
  if (process.platform === "win32") {
    try {
      for (const item of percorrer(caminho)) if (item.arquivo) chmodSync(item.caminho, 0o666);
    } catch {} // e um arquivo, nao uma pasta
  }
  rmSync(caminho, { recursive: true, force: true, maxRetries: 10 });
}
