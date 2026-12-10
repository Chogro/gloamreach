// Gives the game page a small, safe window onto the desktop app: its version, update news and quit.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('glDesktop', {
  getVersion: () => ipcRenderer.invoke('gl-version'),
  onUpdate: (cb) => {
    ipcRenderer.on('gl-update', (_e, state) => cb(state));
    ipcRenderer.invoke('gl-update-state').then((state) => { if (state) cb(state); });
  },
  restart: () => ipcRenderer.send('gl-restart'),
  toggleFullScreen: () => ipcRenderer.send('gl-fullscreen'),
  quit: () => ipcRenderer.send('gl-quit'),
});
