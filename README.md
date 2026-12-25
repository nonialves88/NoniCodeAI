# NoniCodeAI

Conversa com o Claude Code e o Gemini CLI sobre um projeto, numa janela ou no terminal. Por enquanto so le:
nenhum dos dois altera arquivos.

## Instalar no Windows

Antes, tenha o Claude Code e o Gemini CLI instalados e logados, e o Node.js 22.13 ou mais novo.

Abra o `NoniCodeAI-Setup.exe`. Ele instala so para o seu usuario, sem pedir administrador. Como nao tem
assinatura paga, o Windows pode avisar que o aplicativo nao e reconhecido.

- **Janela:** abra o NoniCodeAI pelo menu Iniciar e escolha a pasta do projeto.
- **Terminal:** digite `nonicode` na pasta do projeto, ou `nonicode C:\caminho\do\projeto`.
  Com `--continuar`, retoma a ultima conversa daquela pasta.

As conversas dos dois ficam em `%APPDATA%\NoniCodeAI\historico.db`. Desinstalar nao apaga esse arquivo.

## Desenvolver

Requer Node.js 22.13 ou mais novo (o historico usa o `node:sqlite`).

```sh
npm install     # instala as dependencias
npm run build   # compila src/ para dist/
npm test        # compila e roda os testes
npm run janela       # abre a janela sem instalar
npm run instalador   # gera instalador/NoniCodeAI-Setup.exe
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
As conversas do `perguntar` ficam em `historico.db`, na pasta deste projeto. Ao continuar, repita a `--pasta` se tiver usado uma.
Em conversa longa, as falas mais antigas nao vao para os agentes, mas seguem no historico.
