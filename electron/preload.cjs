'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('voidDesktop', {
  open: (service, space, bounds) => ipcRenderer.invoke('void:open', service, space, bounds),
  bounds: (service, space, bounds) => ipcRenderer.invoke('void:bounds', service, space, bounds),
  hide: (service, space) => ipcRenderer.invoke('void:hide', service, space),
  reload: (service, space) => ipcRenderer.invoke('void:reload', service, space),
  navigate: (service, space, direction) => ipcRenderer.invoke('void:navigate',service,space,direction),
  home: (service, space) => ipcRenderer.invoke('void:home', service, space),
  external: service => ipcRenderer.invoke('void:external', service),
  unload: (service, space) => ipcRenderer.invoke('void:unload', service, space),
  unloadBackground: () => ipcRenderer.invoke('void:unload-background'),
  preferences: value => ipcRenderer.invoke('void:preferences', value),
  minimizeToTray: () => ipcRenderer.invoke('void:minimize-to-tray'),
  diagnostics: () => ipcRenderer.invoke('void:diagnostics'),
  copyDiagnostics: () => ipcRenderer.invoke('void:copy-diagnostics'),
  clearNotices: () => ipcRenderer.invoke('void:clear-notices'),
  metrics: () => ipcRenderer.invoke('void:metrics'),
  onServiceState: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('void:service-state', listener);
    return () => ipcRenderer.removeListener('void:service-state', listener);
  }
});
