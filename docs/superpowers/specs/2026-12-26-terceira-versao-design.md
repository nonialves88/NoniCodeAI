# NoniCodeAI, terceira versão: ChatGPT e atualização

Estado: aguardando aprovação do dono.

## Para que serve

Ter mais um agente no mesmo lugar, que também edita quando o Claude chega ao limite de uso, e receber versões novas sem
baixar e conferir instalador à mão.

Decisão do dono: o ChatGPT conversa, revisa e **também edita**.

## O que muda para o dono

1. **Quem participa.** Claude, Gemini e ChatGPT aparecem para marcar. Só os marcados respondem, na ordem de sempre. Começa
   com Claude e Gemini, como hoje, e a última escolha fica guardada.
2. **Quem edita.** No modo Editar, o dono escolhe Claude ou ChatGPT. Os outros marcados revisam. Sem revisor marcado, a
   mudança aparece com o aviso "sem revisão".
3. **Limite de uso.** Se quem edita chegar ao limite, o programa avisa e sugere o outro. Nunca troca sozinho.
4. **Versão nova.** Ao abrir, a janela confere se há versão nova. Se houver, mostra o botão "Atualizar para a 0.x". Nada
   é baixado nem instalado sem clique.
5. **Terminal.** `/quem claude chatgpt` escolhe quem participa e `/editor chatgpt` escolhe quem edita. O terminal avisa que
   há versão nova; a instalação é pela janela.
6. **Comando no lugar errado.** Mensagem que começa como comando do PowerShell (`git`, `npm`, `cd`...) pede confirmação
   antes de ir aos agentes.
7. **Leitura limpa.** O terminal mostra as respostas sem as marcas `**` e crases. O histórico guarda o texto original.

Aplicar, ajustar, descartar e desfazer continuam iguais, seja quem for o editor.

## Como o ChatGPT lê e edita

Ele entra pelo Codex, com o login que o dono já tem. O Codex trabalha por comandos de terminal e, no Windows, a trava de
leitura dele que não exige administrador deixa ler o computador inteiro.

| Caminho | Vantagem | Problema |
|---|---|---|
| **Ferramentas do NoniCodeAI (escolhido)** | Sem terminal; só alcança o que o programa entrega | Precisa de um pequeno servidor local de ferramentas (MCP) |
| Trocar mensagens: ele pede arquivos e devolve as mudanças em texto | Não depende de MCP | Várias chamadas por pedido; gasta mais e demora mais |
| Terminal do Codex com a trava dele | Menos código | Pode ler senhas e outros projetos e mandar para a OpenAI |

O terminal e as demais ferramentas do Codex ficam desligados, com a trava `read-only` por baixo. Ele recebe só:

- **Conversar e revisar:** `listar`, `buscar` e `ler`.
- **Editar:** as mesmas, mais `gravar` e `trocar`, sempre na cópia, nunca no projeto.

Regras das ferramentas:

- Só entram arquivos que o git do projeto não ignora. `.env` ignorado não é listado, buscado nem lido.
- Caminho fora da pasta, `.git` e atalho que leve para fora são recusados. A conferência é no caminho real.
- Pasta sem git: o ChatGPT responde que só lê projetos com git. Claude e Gemini seguem como hoje.
- O Codex abre numa pasta vazia, sem ler configurações, regras nem ganchos do dono ou do projeto, e sem pesquisa na web.
- O servidor fala só com o Codex que o abriu, pela entrada e saída do processo. Não abre porta de rede.

O que o ChatGPT ler vai para a OpenAI, assim como hoje vai para a Anthropic e o Google.

## Como a atualização funciona

- Uma versão só é publicada quando o dono pede. O GitHub testa no Windows, monta o instalador e o publica na página de
  versões do projeto, que é pública.
- A janela pergunta ao GitHub qual é a última versão. Não envia nada sobre o dono nem sobre os projetos. Sem internet,
  segue sem aviso de erro.
- No clique, baixa o instalador, confere o SHA-256 informado pelo GitHub, fecha e instala. Se não conferir, apaga o arquivo
  e avisa. O botão fica parado enquanto houver resposta ou edição em andamento.
- Conversas e mudanças pendentes continuam, porque ficam fora da pasta do programa.
- O instalador não tem assinatura digital. A confiança é na conta do GitHub: quem a controlar pode publicar uma versão.
  Assinar exige um certificado pago e fica para depois.
- A 0.4.0 ainda é instalada à mão. O botão vale da seguinte em diante.

## Fora desta versão

- OpenCode (está configurado para usar o Claude), Muse (mexe no Chrome do dono) e Cursor.
- Troca automática de editor, dois editores ao mesmo tempo e troca de conta por limite.
- Apagar arquivo pelo ChatGPT, rodar testes do projeto, commit ou push.

## Ordem e verificação

1. **Prova primeiro.** Antes da tela, uma prova pequena com o Codex real no PC do dono, só com autorização dele: ler um
   arquivo, editar a cópia e tentar ler fora dela, ler o `.env`, gravar no projeto e rodar comando. Se as ferramentas não
   funcionarem com o terminal desligado, paro e proponho o segundo caminho.
2. ChatGPT, escolha de quem participa e de quem edita, na janela e no terminal.
3. As duas melhorias do terminal.
4. Atualização pela janela.

Os testes automáticos usam programas falsos e nunca chamam agente real. Cobrem cada recusa das ferramentas, a escolha dos
agentes, a revisão, o limite de uso, o instalador adulterado e a falta de internet. O GitHub repete tudo no Windows.
