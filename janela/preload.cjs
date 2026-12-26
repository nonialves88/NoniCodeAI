// Tudo que a tela pode pedir ao programa. Nada alem disto passa.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nonicode", {
  estado: () => ipcRenderer.invoke("estado"),
  escolherPasta: () => ipcRenderer.invoke("escolherPasta"),
  nova: () => ipcRenderer.invoke("nova"),
  abrir: (id) => ipcRenderer.invoke("abrir", id),
  enviar: (texto) => ipcRenderer.invoke("enviar", texto),
  editar: (texto) => ipcRenderer.invoke("editar", texto),
  verArquivo: (nome) => ipcRenderer.invoke("verArquivo", nome),
  aplicar: (versao) => ipcRenderer.invoke("aplicar", versao),
  descartar: () => ipcRenderer.invoke("descartar"),
  desfazer: () => ipcRenderer.invoke("desfazer"),
  parar: () => ipcRenderer.invoke("parar"),
  aoReceber: (ouvir) => ipcRenderer.on("evento", (_, evento) => ouvir(evento)),
});
