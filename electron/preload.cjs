const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hoshinoDesktop', {
  isElectron: true,
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  showContextMenu: (payload) => ipcRenderer.send('context-menu:show', payload),
  onContextMenuAction: (cb) => {
    ipcRenderer.removeAllListeners('context-menu:action');
    ipcRenderer.on('context-menu:action', (_, data) => cb(data));
  },
});
