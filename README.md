# NoniCodeAI

Conversa com o Claude Code e o Gemini CLI sobre um projeto, numa janela ou no terminal, e edita o codigo com a
sua aprovacao.

## Instalar no Windows

Antes, tenha o Claude Code e o Gemini CLI instalados e logados, e o Node.js 22.13 ou mais novo.

Abra o `NoniCodeAI-Setup.exe`. Ele instala so para o seu usuario, sem pedir administrador. Como nao tem
assinatura paga, o Windows pode avisar que o aplicativo nao e reconhecido.

- **Janela:** abra o NoniCodeAI pelo menu Iniciar e escolha a pasta do projeto.
- **Terminal:** digite `nonicode` na pasta do projeto, ou `nonicode C:\caminho\do\projeto`.
  Com `--continuar`, retoma a ultima conversa daquela pasta.

As conversas dos dois ficam em `%APPDATA%\NoniCodeAI\historico.db`. Desinstalar nao apaga esse arquivo.

## Editar o codigo

O projeto precisa usar git e ter pelo menos um commit. Escolha **Editar** na janela, ou use `/editar <pedido>` no terminal.

1. O Claude edita uma copia do ultimo commit. Ele nao tem terminal nem alcanca o projeto.
2. O Gemini revisa. O comentario dele e so opiniao.
3. Voce ve o que mudou e escolhe **Aplicar**, **Pedir ajuste** ou **Descartar**.

Aplicar muda os arquivos na hora, sem commit, e e tudo ou nada: se voce mexeu nos mesmos trechos, nada e alterado.
**Desfazer** volta a ultima mudanca aplicada na conversa. O programa nao roda os testes do projeto.

No terminal: `/ver`, `/aplicar`, `/ajustar <pedido>`, `/descartar` e `/desfazer`.
As copias ficam em `%LOCALAPPDATA%\NoniCodeAI\copias` ate voce aplicar ou descartar.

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
npm run provar-edicao   # gasta uma de cada: confere que o Claude so edita a copia, e aplica e desfaz
```

A trava de escrita do nucleo nao alcanca programa externo: quem impede sao as opcoes de cada um.
As conversas do `perguntar` ficam em `historico.db`, na pasta deste projeto. Ao continuar, repita a `--pasta` se tiver usado uma.
Em conversa longa, as falas mais antigas nao vao para os agentes, mas seguem no historico.
