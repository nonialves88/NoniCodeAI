# Fase 0: ligar os agentes reais (Claude e Gemini), só leitura

## Para quê
Provar que o núcleo conversa com dois agentes reais, com cancelamento, histórico e sem escrita.

## Caminhos considerados
1. **Programas já logados (escolhido):** sem chave nem cobrança nova, e os dois leem o projeto.
   Contra: gasta cota da assinatura, e a trava depende das opções de cada programa.
2. **APIs:** sem ferramenta não há escrita. Contra: chave, cobrança por uso e leitura do projeto por construir.
3. **Misto:** duas formas de chamada para manter.

## Como fica
`npm run perguntar -- "pergunta"` responde com o Claude e depois com o Gemini, que vê a resposta do Claude,
e salva tudo em `historico.db`. A pasta lida é a atual, ou a indicada em `--pasta`.

- **Claude:** `-p --output-format json --permission-mode dontAsk --allowedTools Read,Grep,Glob
  --tools Read,Grep,Glob --strict-mcp-config --safe-mode --restricted`, com o pedido pela entrada.
- **Gemini:** `-o json --approval-mode plan --allowed-mcp-server-names nenhum --extensions none
  --admin-policy config/gemini-leitura.toml -p <pedido>`. A politica nega tudo que nao e leitura. Ela entrou
  porque, na prova real, o modo plano sozinho deixou o Gemini criar o arquivo.
  Ele abre numa pasta temporaria vazia e recebe o projeto por `--include-directories`: aberto no projeto,
  executaria os ganchos do `.gemini/settings.json` de la, apesar da politica.
- Programa sem shell no meio: argumentos em lista.
- `Ctrl+C` cancela e encerra o programa e os filhos dele (`taskkill /T` no Windows).
- Tempo máximo de 5 minutos por agente.
- O texto de erro do programa não vai para a tela nem para o histórico: só um motivo curto.

## Limite importante
A trava `escrever` do núcleo não alcança um programa externo. Quem impede a escrita são as opções acima.

## Fora desta etapa
Modo escrita com agente real, sessão retomada entre perguntas, outros agentes e tela.

## Como provar
- Testes automáticos com um programa falso: argumentos, leitura da saída, erro, tempo e cancelamento.
  Nenhum teste chama agente real.
- Uma prova real no PC, uma vez: cada agente recebe o pedido de criar um arquivo em uma pasta vazia,
  e o arquivo não pode aparecer. Se o Gemini conseguir criar, ele fica de fora até ter trava que funcione.
