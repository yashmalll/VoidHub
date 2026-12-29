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
  agentDocs: agent => ipcRenderer.invoke('void:agent-docs',agent),
  agentStatus: () => ipcRenderer.invoke('void:agent-status'),
  agentSelectBinary: agent => ipcRenderer.invoke('void:agent-select-binary',agent),
  agentSelect: agent => ipcRenderer.invoke('void:agent-select',agent),
  agentStart: (agent,cols,rows) => ipcRenderer.invoke('void:agent-start',agent,cols,rows),
  agentWrite: (agent,id,data) => ipcRenderer.invoke('void:agent-write',agent,id,data),
  agentResize: (agent,id,cols,rows) => ipcRenderer.invoke('void:agent-resize',agent,id,cols,rows),
  agentAck: (agent,id) => ipcRenderer.invoke('void:agent-ack',agent,id),
  agentStop: (agent,id) => ipcRenderer.invoke('void:agent-stop',agent,id),
  overlayToggle: () => ipcRenderer.invoke('void:overlay-toggle'),
  overlayShortcut: (enabled,key) => ipcRenderer.invoke('void:overlay-shortcut',enabled,key),
  onAgentEvent: callback => {
    const listener=(_event,payload)=>callback(payload);
    ipcRenderer.on('void:agent-event',listener);
    return ()=>ipcRenderer.removeListener('void:agent-event',listener);
  },
  onQuickLauncher: callback => {
    const listener=()=>callback();
    ipcRenderer.on('void:quick-launcher',listener);
    return ()=>ipcRenderer.removeListener('void:quick-launcher',listener);
  },
  onServiceState: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('void:service-state', listener);
    return () => ipcRenderer.removeListener('void:service-state', listener);
  }
});
