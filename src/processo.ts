// Abre um programa sem shell, com ambiente minimo, e garante que ele e os filhos dele parem.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

const PERMITIDAS = new Set([
  "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "TEMP", "TMP", "HOME", "USERPROFILE",
  "HOMEDRIVE", "HOMEPATH", "USERNAME", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES",
  "PROGRAMFILES(X86)", "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "LANG",
]);
const MAX_SAIDA = 8 * 1024 * 1024;
const WINDOWS = process.platform === "win32";

// So o que os programas precisam para funcionar: chaves e tokens do ambiente nao vao junto.
export function ambiente(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([nome]) => PERMITIDAS.has(nome.toUpperCase())));
}

// So por caminho completo: um nome solto seria procurado tambem na pasta do projeto lido.
export function noPath(nome: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const path = Object.entries(env).find(([chave]) => chave.toUpperCase() === "PATH")?.[1] ?? "";
  const pastas = path.split(delimiter).filter((pasta) => isAbsolute(pasta));
  return pastas.map((pasta) => join(pasta, nome)).find((caminho) => existsSync(caminho)) ?? null;
}

export interface Pedido {
  exe: string;
  args: string[];
  entrada: string;
  pasta: string;
  sinal: AbortSignal;
  tempoMs: number;
}

export interface Resultado {
  saida: string;
  erros: string;
  fim: "normal" | "cancelado" | "tempo" | "falhou";
  codigo?: number | null;
}

function encerrar(filho: ChildProcess) {
  if (!filho.pid) return;
  if (WINDOWS) {
    const taskkill = join(process.env["SYSTEMROOT"] ?? "C:\\Windows", "System32", "taskkill.exe");
    spawn(taskkill, ["/PID", String(filho.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" })
      .on("error", () => filho.kill());
    return;
  }
  try {
    process.kill(-filho.pid, "SIGKILL"); // o grupo inteiro
  } catch {
    filho.kill("SIGKILL");
  }
}

export function rodar({ exe, args, entrada, pasta, sinal, tempoMs }: Pedido): Promise<Resultado> {
  return new Promise((pronto) => {
    let saida = "";
    let erros = "";
    let fim: Resultado["fim"] = "normal";
    if (sinal.aborted) return pronto({ saida, erros, fim: "cancelado" });

    const filho = spawn(exe, args, { cwd: pasta, env: ambiente(), detached: !WINDOWS, windowsHide: true });
    let ultimo: NodeJS.Timeout | undefined;
    let acabou = false;
    let codigo: number | null = null;

    const terminar = () => {
      if (acabou) return;
      acabou = true;
      clearTimeout(relogio);
      clearTimeout(ultimo);
      sinal.removeEventListener("abort", cancelar);
      filho.stdout.destroy();
      filho.stderr.destroy();
      pronto({ saida, erros, fim, codigo });
    };
    const parar = (motivo: Resultado["fim"]) => {
      if (acabou || fim !== "normal") return;
      fim = motivo;
      encerrar(filho);
      ultimo = setTimeout(terminar, 5000);
    };
    const cancelar = () => parar("cancelado");
    const relogio = setTimeout(() => parar("tempo"), tempoMs);
    sinal.addEventListener("abort", cancelar, { once: true });

    filho.stdout.setEncoding("utf8").on("data", (d: string) => {
      if (saida.length < MAX_SAIDA) saida += d;
    });
    filho.stderr.setEncoding("utf8").on("data", (d: string) => {
      erros = (erros + d).slice(-20_000);
    });
    filho.stdin.on("error", () => {});
    filho.on("error", () => {
      if (fim === "normal") fim = "falhou";
      terminar();
    });
    // Se um filho esquecido segurar a saida aberta, 'close' nao vem: espera pouco e segue.
    filho.on("exit", (saiu) => {
      codigo = saiu;
      clearTimeout(ultimo);
      ultimo = setTimeout(terminar, 1500);
    });
    filho.on("close", terminar);
    filho.stdin.end(entrada);
  });
}
