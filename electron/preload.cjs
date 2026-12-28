const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hoshinoDesktop', {
  isElectron: true,
  checkRuntime: () => ipcRenderer.invoke('runtime:check', false),
  refreshRuntime: () => ipcRenderer.invoke('runtime:check', true),
  openDataDirectory: () => ipcRenderer.invoke('shell:openDataDirectory'),
  inspectWorkspace: dir => ipcRenderer.invoke('workspace:inspect', dir),
  completeIntro: key => ipcRenderer.invoke('onboarding:complete', key),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  pickImage: () => ipcRenderer.invoke('dialog:pickImage'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openPath: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  showInFolder: (targetPath) => ipcRenderer.invoke('shell:showInFolder', targetPath),
  openWithSystem: (targetPath) => ipcRenderer.invoke('shell:openWithSystem', targetPath),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowMaximizeToggle: () => ipcRenderer.send('window:maximizeToggle'),
  windowClose: () => ipcRenderer.send('window:close'),
  confirmClose: () => ipcRenderer.send('window:confirm-close'),
  onRequestClose: (cb) => {
    ipcRenderer.removeAllListeners('window:request-close');
    ipcRenderer.on('window:request-close', () => cb());
  },
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:setAlwaysOnTop', Boolean(flag)),
  setTitleBarTheme: (isDark) => ipcRenderer.send('window:setTitleBarTheme', Boolean(isDark)),
  savePreferences: input => ipcRenderer.invoke('window:preferences', input),
  getWindowState: () => ipcRenderer.invoke('window:getState'),
  setListWidth: width => ipcRenderer.invoke('window:setListWidth', width),
  setMaterial: (value, options) => ipcRenderer.invoke('window:setMaterial', value, options),
  onWindowStateChanged: (cb) => {
    ipcRenderer.removeAllListeners('window:stateChanged');
    ipcRenderer.on('window:stateChanged', (_, data) => cb(data));
  },
  showContextMenu: (payload) => ipcRenderer.send('context-menu:show', payload),
  onContextMenuAction: (cb) => {
    ipcRenderer.removeAllListeners('context-menu:action');
    ipcRenderer.on('context-menu:action', (_, data) => cb(data));
  },
});
