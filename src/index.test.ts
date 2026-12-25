import assert from "node:assert/strict";
import { test } from "node:test";
import { NOME_PROJETO } from "./index.js";

test("expoe o nome do projeto", () => {
  assert.equal(NOME_PROJETO, "NoniCodeAI");
});
