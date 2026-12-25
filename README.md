# NoniCodeAI

Projeto local. Primeira etapa: prova tecnica do nucleo (Fase 0).

## Como rodar

Requer Node.js 22.13 ou mais novo (o historico usa o `node:sqlite`).

```sh
npm install     # instala as dependencias
npm run build   # compila src/ para dist/
npm test        # compila e roda os testes
```

## Perguntar aos agentes

Usa o Claude Code e o Gemini CLI ja instalados e logados, so para leitura.

```sh
npm run perguntar -- "o que este projeto faz?"
npm run perguntar -- --continuar "e qual parte e a mais fragil?"   # retoma a ultima conversa
npm run perguntar -- --pasta ../outro-projeto "resuma o codigo"
npm run provar   # gasta uma chamada de cada: confere que nenhum consegue criar arquivo
```

A trava de escrita do nucleo nao alcanca programa externo: quem impede sao as opcoes de cada um.
As conversas ficam em `historico.db`. Ao continuar, repita a `--pasta` se tiver usado uma.
Em conversa longa, as falas mais antigas nao vao para os agentes, mas seguem no historico.
