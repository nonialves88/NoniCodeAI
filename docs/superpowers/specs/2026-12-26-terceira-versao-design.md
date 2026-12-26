# NoniCodeAI, terceira versão: a equipe do JARVIS dentro do NoniCodeAI

Estado: aguardando aprovação do dono.

## Para que serve

O NoniCodeAI é a versão de janela e terminal, no estilo do OpenCode, do orquestrador que o dono já tem no painel JARVIS.
As duas primeiras versões fizeram instalador, conversa e edição, mas com um motor novo e só dois agentes. Esta corrige isso:
traz a equipe e a comunicação entre os agentes que já funcionam no JARVIS.

Decisões do dono: aproveitar o orquestrador que já existe; o ChatGPT também edita; nada de fazer login de novo.

## Login

O NoniCodeAI não tem login. Ele abre os programas já instalados (Claude Code, Gemini CLI, Codex, Muse, Antigravity e
Builders) com a conta que já está em cada um. Não pede, não lê e não guarda senha. Se um login vencer, avisa qual, e o dono
refaz só aquele, no programa dele.

## O que vem do JARVIS

| Peça | O que faz |
|---|---|
| Equipe | Claude, Gemini, ChatGPT, Antigravity, Muse e BuildersBot, com as travas de cada um |
| Coordenação | O JARVIS lê o pedido, escolhe quem ajuda e formula a pergunta |
| Conversa entre agentes | Respondem ao mesmo tempo, leem uns aos outros, têm uma rodada de réplica e o JARVIS fecha |
| `@agente` e `@todos` | Falar direto com um, com alguns ou com todos |
| Revisão | Cada revisor dá `aprovo`, `ressalva` ou `grave`; `grave` pede uma correção automática |
| Limites | 12 chamadas por pedido, 30 por hora por agente e 200 por dia; pausa de 30 minutos no limite do plano |

O código é copiado e adaptado para o NoniCodeAI. O painel JARVIS não é alterado e continua funcionando à parte, com as
conversas dele. O repositório é público: nomes de projetos, de bots e ajustes do dono não vão para ele, ficam só no PC.

## O que muda para o dono

1. A conversa mostra a equipe trabalhando, fala por fala, na janela e no terminal.
2. A lista de agentes mostra quem está pronto e o motivo de quem não está. Dá para desligar qualquer um.
3. No modo Editar, o dono escolhe Claude ou ChatGPT. Os outros revisam. Se o editor chegar ao limite, o programa sugere o
   outro, sem trocar sozinho. No terminal, `/editor chatgpt`.
4. Conversar nunca vira edição sozinho: o JARVIS pode sugerir, e o dono troca para Editar.
5. Quando há versão nova, aparece um botão para atualizar.
6. O terminal pede confirmação quando a mensagem parece comando do PowerShell e mostra as respostas sem `**` e crases.

Aplicar direto nos arquivos, ajustar, descartar e desfazer continuam como na versão 2.

**Cuidados que vêm junto:**

- O BuildersBot opera a loja real. Só entra com `@buildersbot`, escrito pelo dono, e nunca pelo `@todos` nem pelo JARVIS.
- Antigravity e Muse leram um arquivo de mentira fora da pasta no teste do JARVIS. Eles vêm desligados; o dono liga
  sabendo disso.
- Com a equipe, um pedido pode gastar várias chamadas. `@agente` gasta uma só.

## Como o ChatGPT lê e edita

Ele entra pelo Codex, com o login que o dono já tem. O Codex trabalha por comandos de terminal e, no Windows, a trava de
leitura dele que não exige administrador deixa ler o computador inteiro.

| Caminho | Vantagem | Problema |
|---|---|---|
| **Ferramentas do NoniCodeAI (escolhido)** | Sem terminal; só alcança o que o programa entrega | Precisa de um pequeno servidor local de ferramentas (MCP) |
| Trocar mensagens: ele pede arquivos e devolve as mudanças em texto | Não depende de MCP | Várias chamadas por pedido; gasta mais e demora mais |
| Terminal do Codex com a trava dele | Menos código | Pode ler senhas e outros projetos e mandar para a OpenAI |

No JARVIS, o ChatGPT recebe um retrato em texto do último commit. Isso basta para conversar e revisar, e é o que ele usa até
as ferramentas serem provadas. Para editar, precisa delas.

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

- OpenCode e Cursor como agentes. O OpenCode está configurado para usar o Claude, que já participa.
- Terminal em tela cheia, como o do OpenCode. Aqui ele ganha a equipe, mas continua linha a linha.
- Trazer as conversas antigas do JARVIS.
- Troca automática de editor, dois editores ao mesmo tempo e troca de conta por limite.
- Apagar arquivo pelo ChatGPT, rodar testes do projeto, commit ou push.

## Ordem e verificação

1. **Equipe e comunicação**, na janela e no terminal, com o ChatGPT conversando e revisando.
2. **ChatGPT editando.** Antes, uma prova pequena com o Codex real no PC do dono, só com autorização dele: ler um arquivo,
   editar a cópia e tentar ler fora dela, ler o `.env`, gravar no projeto e rodar comando. Se as ferramentas não
   funcionarem com o terminal desligado, paro e proponho o segundo caminho.
3. **Terminal:** as duas melhorias.
4. **Atualização** pela janela.

Os testes automáticos usam programas falsos e nunca chamam agente real. Os casos do JARVIS vêm junto com o código. O GitHub
repete tudo no Windows. A prova com a equipe real no PC e a instalação pedem autorização do dono.
