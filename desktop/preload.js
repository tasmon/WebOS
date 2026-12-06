// Tells FunDesk WEB-OS it is running inside the desktop app, and gives it a safe way to toggle full screen.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webosDesktop', {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('webos:toggle-fullscreen'),
  quit: () => ipcRenderer.invoke('webos:quit'),
});
