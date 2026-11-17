// Exposes a small, safe API to the renderer (window.tooner).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tooner", {
  isDesktop: true,
  openProject: () => ipcRenderer.invoke("project:open"),
  saveProject: (text, path, saveAs, name) => ipcRenderer.invoke("project:save", text, path, saveAs, name),
  importImage: () => ipcRenderer.invoke("image:import"),
  importArt: () => ipcRenderer.invoke("art:import"),
  importAudio: () => ipcRenderer.invoke("audio:import"),
  exportBegin: (o) => ipcRenderer.invoke("export:begin", o),
  exportFrame: (job, png) => ipcRenderer.invoke("export:frame", job, png),
  exportEnd: (job) => ipcRenderer.invoke("export:end", job),
  exportCancel: (job) => ipcRenderer.invoke("export:cancel", job),
  reveal: (p) => ipcRenderer.invoke("shell:reveal", p),
  ai: {
    status: () => ipcRenderer.invoke("ai:status"),
    download: (name) => ipcRenderer.invoke("ai:download", name),
    pick: (name) => ipcRenderer.invoke("ai:pick", name),
    info: (name) => ipcRenderer.invoke("ai:info", name),
    run: (name, feeds) => ipcRenderer.invoke("ai:run", name, feeds),
    onProgress: (cb) => { const f = (_e, p) => cb(p); ipcRenderer.on("ai:progress", f); return () => ipcRenderer.removeListener("ai:progress", f); }
  },
  cliWrite: (rel, data, b64) => ipcRenderer.invoke("cli:write", rel, data, b64)
});
