// Liga os textos do terminal ao dicionario packages/util/src/idioma-br.ts, pela arvore do codigo.
// Rode de novo depois de mexer no dicionario ou trocar a base; o que ja esta ligado fica como esta.
// Uso: node opencode/traduzir.mjs <pasta montada, com as dependencias instaladas>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const raiz = resolve(process.argv[2]);
const { default: ts } = await import(pathToFileURL(join(raiz, "node_modules/typescript/lib/typescript.js")).href);
const { br } = await import(pathToFileURL(join(raiz, "packages/util/src/idioma-br.ts")).href);
const K = ts.SyntaxKind;
const tem = (texto) => Object.hasOwn(br, texto);

const FORA = /storybook|simulation|devtools|\.test\.|[\\/]assets[\\/]|[\\/]mini[\\/]demo/;
const alvos = [join(raiz, "packages/cli/src/commands/commands.ts")];
(function andar(pasta) {
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, item.name);
    if (FORA.test(caminho)) continue;
    if (item.isDirectory()) andar(caminho);
    else if (/\.tsx?$/.test(caminho)) alvos.push(caminho);
  }
})(join(raiz, "packages/tui/src"));

const COMPARA = new Set([K.EqualsEqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsToken, K.InKeyword]);
const CHAVES = new Set(["id", "key", "kind", "type", "value", "name", "command", "action", "bind", "mode", "keywords", "slash", "slashName", "reply"]);
const TELA = new Set(["title", "label", "description", "placeholder", "empty", "footer", "category", "group", "message", "hint"]);
const nomeDaProp = (no) => (ts.isPropertyAssignment(no) || ts.isJsxAttribute(no) ? no.name.getText() : undefined);

function serve(no, texto) {
  const pai = no.parent;
  if (ts.isLiteralTypeNode(pai) || ts.isImportDeclaration(pai) || ts.isExportDeclaration(pai) || ts.isCaseClause(pai) || ts.isElementAccessExpression(pai) || ts.isEnumMember(pai)) return false;
  if (ts.isBinaryExpression(pai) && COMPARA.has(pai.operatorToken.kind)) return false;
  if (ts.isPropertyAssignment(pai) && pai.name === no) return false;
  if (ts.isTaggedTemplateExpression(pai)) return false;
  if (ts.isCallExpression(pai)) {
    const funcao = pai.expression.getText();
    if (funcao === "tr" || /\.(includes|startsWith|endsWith|indexOf|has|get|set|split|join|info|warn|error|debug|fn)$|^(createSimpleContext|Error)$|[lL]og/.test(funcao)) return false;
  }
  let prop;
  for (let acima = pai; acima && !prop && !ts.isFunctionLike(acima); acima = acima.parent) prop = nomeDaProp(acima);
  if (CHAVES.has(prop)) return false;
  // Palavra solta em minuscula pode ser um valor do programa: so entra onde com certeza aparece na tela.
  if (/^[a-z]+$/.test(texto)) return TELA.has(prop);
  return true;
}

let ligados = 0;
for (const caminho of alvos) {
  const codigo = readFileSync(caminho, "utf8");
  const arvore = ts.createSourceFile(caminho, codigo, ts.ScriptTarget.Latest, true, caminho.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const trocas = [];
  const usa = new Set();
  const trocar = (de, ate, novo, funcao) => (trocas.push([de, ate, novo]), usa.add(funcao));
  (function ver(no) {
    if (ts.isJsxText(no)) {
      const cru = no.text;
      const texto = cru.replace(/\s+/g, " ").trim();
      if (tem(texto) && !cru.includes("&")) {
        const antes = /^[^\S\n]+(?=\S)/.exec(cru)?.[0] ?? "";
        const depois = /\S([^\S\n]+)$/.exec(cru)?.[1] ?? "";
        const fala = [antes && JSON.stringify(antes), `tr(${JSON.stringify(texto)})`, depois && JSON.stringify(depois)].filter(Boolean).join(" + ");
        const inicio = no.pos + (antes ? 0 : cru.length - cru.trimStart().length);
        const fim = no.end - (depois ? 0 : cru.length - cru.trimEnd().length);
        trocar(inicio, fim, `{${fala}}`, "tr");
      }
    } else if (ts.isStringLiteral(no) || ts.isNoSubstitutionTemplateLiteral(no)) {
      const texto = no.text.trim();
      if (no.text === texto && tem(texto) && serve(no, texto)) {
        const fala = `tr(${JSON.stringify(texto)})`;
        trocar(no.getStart(), no.end, ts.isJsxAttribute(no.parent) ? `{${fala}}` : fala, "tr");
      }
    } else if (ts.isTemplateExpression(no)) {
      const texto = no.head.text + no.templateSpans.map((parte) => "${}" + parte.literal.text).join("");
      if (tem(texto) && serve(no, texto)) trocar(no.getStart(), no.getStart(), "tx", "tx");
    }
    ts.forEachChild(no, ver);
  })(arvore);
  if (!trocas.length) continue;
  const antiga = /^import \{ ([\w, ]+) \} from "@opencode\/util\/idioma"\n/m.exec(codigo);
  if (antiga) for (const nome of antiga[1].split(", ")) usa.add(nome);
  const onde = antiga ? antiga.index : (arvore.statements.find(ts.isImportDeclaration)?.getStart() ?? 0);
  trocas.push([onde, onde + (antiga?.[0].length ?? 0), `import { ${[...usa].sort().join(", ")} } from "@opencode/util/idioma"\n`]);
  let novo = codigo;
  for (const [de, ate, texto] of trocas.sort((a, b) => b[0] - a[0])) novo = novo.slice(0, de) + texto + novo.slice(ate);
  writeFileSync(caminho, novo);
  ligados += trocas.length - 1;
}
console.log(`${ligados} textos ligados ao portugues`);
