# Fase 2: edição de código com aprovação

**Situação:** desenho aprovado pelo dono em 25/12/2026.

## Para quê

Pedir uma mudança em português, ver exatamente o que muda e aprovar com um clique. Nenhum arquivo do projeto muda
antes disso.

## Como se usa

1. Na janela, trocar de **Conversar** para **Editar** e escrever o pedido. O programa sempre abre em Conversar.
2. O Claude edita uma cópia do projeto. O Gemini lê a cópia e as mudanças, e comenta.
3. Aparece a lista de arquivos com linhas a mais e a menos. Clicar num arquivo mostra o que entra e o que sai.
4. O dono escolhe:
   - **Aplicar:** os arquivos do projeto mudam na hora, sem commit.
   - **Pedir ajuste:** escreve o que falta, e o Claude continua na mesma cópia. O Gemini revisa de novo.
   - **Descartar:** a cópia é apagada, e o projeto fica como estava.
5. Depois de aplicar, **Desfazer** volta só o que foi aplicado.

No terminal: `/editar <pedido>`, `/ver [arquivo]`, `/aplicar`, `/ajustar <pedido>`, `/descartar` e `/desfazer`.

## Regras

- O comentário do Gemini é opinião: não bloqueia nem dispara ajuste. Se ele falhar, a mudança continua disponível, com
  o aviso de que ficou sem revisão.
- Se o Claude falhar, for cancelado ou não mudar nada, não há o que aplicar. O que ele deixou pela metade é jogado fora,
  e a cópia volta ao último ponto bom.
- Cada conversa tem no máximo uma mudança pendente. Ela sobrevive a fechar o programa.
- **Aplicar é tudo ou nada.** Se o projeto mudou nos mesmos trechos, nada é alterado e o programa diz qual arquivo
  impediu. A mudança continua pendente. O que o dono mexeu em outros trechos é preservado.
- **Desfazer** segue a mesma regra: se o dono já mexeu nos mesmos trechos, nada é alterado.
- Só é aplicado o que o dono viu. Se a mudança for outra, a tela atualiza e pede nova decisão.

## Travas

- O Claude abre só na cópia, com ler, buscar, editar e criar arquivo. Não tem terminal, internet nem MCP.
- O Gemini continua só leitura, com a mesma política de hoje.
- O repositório git da cópia fica fora dela. Assim, o que o Claude escrever não vira configuração nem gancho do git.
- O programa não faz commit, push nem merge no projeto, e não roda os testes dele.
- O `.env` e o resto que o git ignora não vão para a cópia.
- Mudança em `.git`, atalho que leve para fora da pasta e arquivo do Git LFS são recusados.
- Mudança em arquivo que faz programas rodarem comandos sozinhos (`.claude`, `.gemini`, `.vscode`, `.github/workflows`,
  `.husky`, `package.json`) aparece com destaque antes de aplicar.

## Limites desta versão

- Só projetos com git, abertos pela pasta raiz e com pelo menos um commit.
- A cópia sai do último commit. Se houver mudança sem commit, o programa avisa, antes de chamar o Claude, que ela ficou
  de fora.
- Aplica a mudança inteira, sem escolher arquivo por arquivo.

## Caminhos considerados

- **Direto nos arquivos (escolhido pelo dono):** a mudança já aparece no editor, sem comando de git. Em troca, fica
  misturada com o que ele tiver sem commit, e por isso existe o Desfazer.
- **Branch separada, como no painel JARVIS:** não toca nos arquivos abertos, mas deixa o merge para o dono.
- **Claude editando o projeto direto, com aprovação a cada arquivo:** dispensa a cópia, mas o projeto fica pela metade
  se algo falhar no caminho.

## Decisões de construção

- A cópia isolada parte de `src/copia.mjs` do painel JARVIS, que já é testado. Muda a entrega, que aqui não cria branch.
- Aplicar e desfazer usam `git apply` e `git apply -R` com o git por caminho completo e sem ganchos. Testado no Windows
  com quebra de linha CRLF: preservou linha sem commit, desfez certo e não alterou nada quando um dos arquivos
  conflitou.
- As cópias ficam em `%LOCALAPPDATA%\NoniCodeAI\copias`. Descartar apaga a cópia. Aplicar também, mas guarda a mudança
  para o Desfazer da última aplicada.
- A mudança pendente e a última aplicada ficam no mesmo `historico.db`, para a janela e o terminal verem o mesmo.
- O executor é o Claude. Outros executores ficam para a terceira versão.

## Como saber que funciona

- Testes automáticos com programas falsos: aplicar, desfazer, conflito, cancelamento no meio, falha de cada agente,
  tentativa de escrever fora da cópia e fechar o programa com mudança pendente.
- O teste no Windows do GitHub passa a editar, aplicar e desfazer num projeto de exemplo.
- Prova real no PC do dono, só com autorização dele: pedir ao Claude que escreva fora da cópia e que rode um comando, e
  confirmar que nenhum dos dois acontece; depois, uma edição simples aplicada e desfeita num projeto de teste.
