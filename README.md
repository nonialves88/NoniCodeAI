# NoniCodeAI

O OpenCode com o JARVIS dentro: os seus agentes conversam entre si, na janela e no terminal.

O NoniCodeAI e feito em cima do codigo do [OpenCode](https://github.com/anomalyco/opencode) (licenca MIT, em
`opencode/LICENSE-OPENCODE`). E um projeto independente, sem ligacao com a equipe do OpenCode.

## O que o JARVIS faz

O JARVIS aparece como o modelo padrao. A cada pedido ele escolhe quem ajuda, junta as opinioes, deixa um responder
ao outro e fecha com uma conclusao. Os agentes sao os programas que voce ja tem no computador, com o login que ja
existe: nada de chave nova. O NoniCodeAI nao le nem guarda esses logins.

- **Falar com um so:** comece com `@claude`, `@gemini` ou `@chatgpt`. Com `@todos`, todos respondem.
- **Editar:** no modo Build, o Claude muda uma copia do projeto, os outros revisam e a diferenca aparece para voce
  aprovar. Nada muda antes do sim, e `/undo` volta atras. O projeto precisa usar git e ter um commit.
- **So conversar:** no modo Plan, ninguem edita.
- **Limites:** 12 chamadas por pedido, 30 por hora para cada agente e 200 por dia. Se um plano chega ao limite, aquele
  agente descansa 30 minutos. O programa nunca troca de conta.

Para ligar ou desligar agentes, crie `jarvis.json` na pasta de configuracao (`%USERPROFILE%\.config\nonicodeai`):

```json
{ "agentes": { "antigravity": true, "muse": false }, "botBuilders": "nome-do-bot" }
```

O NoniCodeAI usa pastas proprias e convive com um OpenCode ja instalado. Os comandos `upgrade` e `uninstall` ficam
desligados, porque mexeriam no outro programa.

## Instalar no Windows

Abra o `NoniCodeAI-0.4.1-instalar.exe`. Ele instala so para o seu usuario, sem pedir administrador: a janela fica no
menu Iniciar e o comando `nonicode` no terminal. Como nao tem assinatura paga, o Windows pode avisar que o aplicativo
nao e reconhecido.

## Montar

O repositorio guarda so o que e nosso: o motor da equipe em `src/jarvis` e as mudancas em `opencode/mudancas.patch`.

```sh
npm install && npm test                    # testa o motor
node opencode/montar.mjs ../programa       # baixa o OpenCode no commit fixado e aplica tudo
opencode/patch.sh ../programa              # refaz o patch depois de editar a pasta montada
node --experimental-strip-types opencode/traduzir.mjs ../programa   # liga frases novas do dicionario ao codigo do terminal
```

O fluxo `programa` do GitHub Actions gera o instalador do Windows e o `nonicode.exe`.

---

## Versao anterior (0.3)

O texto abaixo e do programa antigo, que continua no repositorio ate o novo ser validado.

Conversa com o Claude Code e o Gemini CLI sobre um projeto, numa janela ou no terminal, e edita o codigo com a
sua aprovacao.

### Instalar no Windows

Antes, tenha o Claude Code e o Gemini CLI instalados e logados, e o Node.js 22.13 ou mais novo.

Abra o `NoniCodeAI-Setup.exe`. Ele instala so para o seu usuario, sem pedir administrador. Como nao tem
assinatura paga, o Windows pode avisar que o aplicativo nao e reconhecido.

- **Janela:** abra o NoniCodeAI pelo menu Iniciar e escolha a pasta do projeto.
- **Terminal:** digite `nonicode` na pasta do projeto, ou `nonicode C:\caminho\do\projeto`.
  Com `--continuar`, retoma a ultima conversa daquela pasta.

As conversas dos dois ficam em `%APPDATA%\NoniCodeAI\historico.db`. Desinstalar nao apaga esse arquivo.

### Editar o codigo

O projeto precisa usar git e ter pelo menos um commit. Escolha **Editar** na janela, ou use `/editar <pedido>` no terminal.

1. O Claude edita uma copia do ultimo commit. Ele nao tem terminal nem alcanca o projeto.
2. O Gemini revisa. O comentario dele e so opiniao.
3. Voce ve o que mudou e escolhe **Aplicar**, **Pedir ajuste** ou **Descartar**.

Aplicar muda os arquivos na hora, sem commit, e e tudo ou nada: se voce mexeu nos mesmos trechos, nada e alterado.
**Desfazer** volta a ultima mudanca aplicada na conversa. O programa nao roda os testes do projeto.

No terminal: `/ver`, `/aplicar`, `/ajustar <pedido>`, `/descartar` e `/desfazer`.
As copias ficam em `%LOCALAPPDATA%\NoniCodeAI\copias` ate voce aplicar ou descartar.

### Desenvolver

Requer Node.js 22.13 ou mais novo (o historico usa o `node:sqlite`).

```sh
npm install     # instala as dependencias
npm run build   # compila src/ para dist/
npm test        # compila e roda os testes
npm run janela       # abre a janela sem instalar
npm run instalador   # gera instalador/NoniCodeAI-Setup.exe
```

### Perguntar aos agentes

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
