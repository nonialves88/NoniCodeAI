import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// No Windows, se o script comeca por outro .cmd (como o npm), o npm escapa a pergunta em dobro e sobram "^".
test("perguntar chama o node direto, para a pergunta chegar inteira no Windows", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));

  assert.equal(scripts.perguntar, "node dist/perguntar.js");
  assert.equal(scripts.preperguntar, "npm run build");
});
