// Monta o NoniCodeAI: baixa o OpenCode no commit fixado, aplica as mudancas e poe o JARVIS dentro.
// Uso: node opencode/montar.mjs <pasta nova>
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const src = join(aqui, "..", "src");
const base = JSON.parse(readFileSync(join(aqui, "base.json"), "utf8"));
const destino = resolve(process.argv[2] ?? "");
if (!process.argv[2] || existsSync(destino)) throw new Error("Diga uma pasta que ainda nao existe: node opencode/montar.mjs <pasta>");

mkdirSync(destino, { recursive: true });
const git = (...args) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", ...args], { cwd: destino, stdio: "inherit" });
git("init", "-q");
git("config", "core.autocrlf", "false");
git("config", "core.longpaths", "true");
git("fetch", "-q", "--depth", "1", base.repositorio, base.commit);
git("checkout", "-q", "--detach", "FETCH_HEAD");
git("apply", "--whitespace=nowarn", join(aqui, "mudancas.patch"));

// O motor da equipe mora em src/ deste repositorio, onde tem os testes.
const motor = join(destino, "packages/core/src/nonicode");
mkdirSync(join(motor, "jarvis"), { recursive: true });
for (const nome of ["processo.ts", "copia.ts"]) cpSync(join(src, nome), join(motor, nome));
for (const nome of readdirSync(join(src, "jarvis"))) if (!nome.includes(".test.")) cpSync(join(src, "jarvis", nome), join(motor, "jarvis", nome));

cpSync(join(aqui, "icones"), join(destino, "packages/desktop/apps/desktop/assets/icon-prod"), { recursive: true });

// O nome nos textos do desktop. Os servicos pagos do OpenCode continuam com o nome deles.
const idiomas = join(destino, "packages/desktop/crates/opencode-i18n/locales");
for (const pasta of readdirSync(idiomas, { withFileTypes: true })) {
  if (!pasta.isDirectory()) continue;
  for (const nome of readdirSync(join(idiomas, pasta.name))) {
    if (!nome.endsWith(".json")) continue;
    const caminho = join(idiomas, pasta.name, nome);
    const antes = readFileSync(caminho, "utf8");
    const depois = antes.replace(/(?<![A-Za-z.])OpenCode(?! (Go|Console|Free|Zen)\b)/g, "NoniCodeAI");
    if (depois !== antes) writeFileSync(caminho, depois);
  }
}

// Textos da janela que o OpenCode nao traz em portugues, ou que aqui dizem outra coisa.
const textos = Object.entries(JSON.parse(readFileSync(join(aqui, "idioma/janela.json"), "utf8")));
const arquivos = ["official", "rune", "intl", "fill"].map((pasta) => join(idiomas, pasta, "br.json"));
const traducoes = arquivos.map((caminho) => JSON.parse(readFileSync(caminho, "utf8")));
for (const [chave, texto] of textos) (traducoes.find((lista) => Object.hasOwn(lista, chave)) ?? traducoes.at(-1))[chave] = texto;
arquivos.forEach((caminho, i) => writeFileSync(caminho, JSON.stringify(traducoes[i], null, 2) + "\n"));

console.log(`NoniCodeAI ${base.versao} montado em ${destino}`);
