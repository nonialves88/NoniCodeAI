# Fase 1: instalador com janela e terminal, só leitura

**Situação:** desenho aprovado pelo dono em 25/12/2026.

## Para quê

Usar o NoniCodeAI como um programa instalado, tipo o OpenCode: abrir pelo menu Iniciar ou digitar
`nonicode` em qualquer pasta, sem `cd`, `git pull` nem `npm run`.

## O que entra

- `NoniCodeAI-Setup.exe`, instalado só para o usuário, sem pedir administrador.
- **Janela:** escolher a pasta, conversar, parar, ver e retomar conversas antigas.
- **Terminal:** `nonicode [pasta]` abre uma conversa; `--continuar` retoma a última daquela pasta;
  `/nova` e `/sair` dentro dela. `Ctrl+C` cancela a resposta em andamento.
- Histórico único para os dois, em `%APPDATA%\NoniCodeAI\historico.db`. Cada conversa guarda a pasta dela.
- Claude e Gemini, com as mesmas travas da Fase 0.

## O que fica para depois

Edição de código com aprovação (segunda versão); outros agentes e atualização automática (terceira).
O painel JARVIS continua separado.

## Caminhos considerados

- **Electron (escolhido):** é TypeScript como o resto e usa o núcleo direto. O instalador é maior.
- **Tauri:** instalador menor, mas exige Rust e o núcleo rodando à parte.
- **Partir do código do OpenCode:** já tem terminal e desktop, mas obriga a acompanhar um projeto grande e a
  refazer nele as nossas travas.

## Decisões de construção

- A janela não acessa o sistema: isolamento, `sandbox` e política de conteúdo ligados, sem navegar nem abrir
  outras janelas. Ela só pede as ações de `janela/preload.cjs`. A pasta vem do seletor do sistema, nunca da tela.
- Texto de agente entra na tela como texto, nunca como HTML.
- `nonicode` roda com o Node do computador, porque o Electron não oferece terminal interativo no Windows.
  O Gemini CLI já exige Node.
- Os programas são localizados por caminho completo. Um `claude.exe` dentro da pasta lida não pode ser aberto no
  lugar do verdadeiro.
- O pacote não usa `asar`: o Gemini precisa ler `config/gemini-leitura.toml` do disco.
- Sem certificado de assinatura, o Windows pode avisar que o aplicativo não é reconhecido.

## Como saber que funciona

- Testes automáticos com programas falsos; nenhum gasta chamada.
- Janela e terminal exercitados de ponta a ponta com programas falsos.
- Instalação no Windows e uma pergunta real em cada um, só com autorização do dono.
