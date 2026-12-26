// O programa com janela. A tela fica em janela/ e so conversa com este arquivo pelo preload.
import { app, BrowserWindow, dialog, ipcMain, Menu, session } from "electron";
import { fileURLToPath } from "node:url";
import { abrirHistorico } from "./historico.js";
import { arquivoDoHistorico, Sessao } from "./sessao.js";

const daTela = (nome: string) => fileURLToPath(new URL(`../janela/${nome}`, import.meta.url));

function iniciar() {
  const historico = abrirHistorico(arquivoDoHistorico());
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_, __, responder) => responder(false));

  const janela = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 420,
    title: "NoniCodeAI",
    backgroundColor: "#10201f",
    webPreferences: { preload: daTela("preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  janela.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  janela.webContents.on("will-navigate", (evento) => evento.preventDefault());

  const sessao = new Sessao(historico, (evento) => {
    if (!janela.isDestroyed()) janela.webContents.send("evento", evento);
  });
  const estado = () => ({ pasta: sessao.pasta, conversaId: sessao.conversaId, conversas: historico.listar(), ...sessao.mudanca });

  // Erro vira resposta, para a tela mostrar so a mensagem.
  const atender = (nome: string, fazer: (valor: unknown) => unknown) =>
    ipcMain.handle(nome, async (_, valor: unknown) => {
      try {
        return { resultado: await fazer(valor), ...estado() };
      } catch (erro) {
        return { erro: (erro as Error).message, ...estado() };
      }
    });
  atender("estado", () => null);
  atender("nova", () => sessao.nova());
  atender("abrir", (id) => sessao.abrir(Number(id)));
  atender("enviar", (texto) => sessao.enviar(String(texto)));
  atender("editar", (texto) => sessao.editar(String(texto)));
  atender("verArquivo", (nome) => sessao.verArquivo(String(nome)));
  atender("aplicar", (versao) => sessao.aplicar(String(versao)));
  atender("descartar", () => sessao.descartar());
  atender("desfazer", () => sessao.desfazer());
  atender("parar", () => sessao.parar());
  atender("escolherPasta", async () => {
    const { filePaths } = await dialog.showOpenDialog(janela, { title: "Pasta do projeto", properties: ["openDirectory"] });
    if (filePaths[0]) sessao.usarPasta(filePaths[0]);
    return Boolean(filePaths[0]);
  });

  janela.on("closed", () => sessao.parar());
  app.on("second-instance", () => {
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });
  // Ao fechar no meio de uma resposta, espera os agentes pararem antes de sair.
  app.on("window-all-closed", () => {
    const sair = () => (sessao.ocupada ? setTimeout(sair, 100) : (historico.fechar(), app.quit()));
    sair();
  });
  void janela.loadFile(daTela("index.html"));
}

if (app.requestSingleInstanceLock()) void app.whenReady().then(iniciar);
else app.quit();
