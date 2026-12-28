'use strict';
const { app, BrowserWindow, WebContentsView, ipcMain, session, shell } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { services, isService, validateSpace, sessionKey, allowedURL, clampBounds } = require('./policy.cjs');
const rendererPath = join(__dirname, '../dist/index.html');
const rendererURL = pathToFileURL(rendererPath).href;
let window = null;
let visibleKey = null;
const views = new Map();
const configuredSessions = new Set();
const MAX_LOADED = 12;

function requireShell(event) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== rendererURL) throw new Error('Unauthorized IPC sender');
}
function handle(name, handler) {
  ipcMain.handle('void:' + name, (event, ...args) => { requireShell(event); return handler(...args); });
}
function hide() {
  const view = views.get(visibleKey);
  if (view && window && !window.isDestroyed()) window.contentView.removeChildView(view.view);
  visibleKey = null;
}
function snapshot(entry) {
  const wc = entry.view.webContents;
  return {key: entry.key, service: entry.service, space: entry.space, state: visibleKey === entry.key ? 'Active' : 'Background', loading: wc.isLoading(), url: wc.getURL(), error: entry.error || null};
}
function publish(entry) {
  if (window && !window.isDestroyed() && !window.webContents.isDestroyed() && views.has(entry.key))
    window.webContents.send('void:service-state', snapshot(entry));
}
function unload(key) {
  const entry = views.get(key);
  if (!entry) return false;
  if (visibleKey === key) hide();
  views.delete(key);
  if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close({waitForBeforeUnload:false});
  return true;
}
function configureSession(key) {
  if (configuredSessions.has(key)) return;
  const ses = session.fromPartition(key);
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', event => event.preventDefault());
  configuredSessions.add(key);
}
function getOrCreate(service, space) {
  const key = sessionKey(service, space);
  if (views.has(key)) return views.get(key);
  if (views.size >= MAX_LOADED) {
    const oldest = [...views.values()].filter(e => e.key !== visibleKey).sort((a,b) => a.lastUsed - b.lastUsed)[0];
    if (oldest) unload(oldest.key); else throw new Error('Too many active services');
  }
  configureSession(key);
  const view = new WebContentsView({webPreferences: {
    partition: key, nodeIntegration: false, contextIsolation: true, sandbox: true,
    webSecurity: true, allowRunningInsecureContent: false, backgroundThrottling: true,
    webviewTag: false, navigateOnDragDrop: false
  }});
  const wc = view.webContents;
  const entry = {key, service, space, view, error: null, lastUsed: Date.now()};
  views.set(key, entry);
  wc.on('will-navigate', details => { if (!allowedURL(service, details.url)) details.preventDefault(); });
  wc.on('will-redirect', details => { if (details.isMainFrame && !allowedURL(service, details.url)) details.preventDefault(); });
  wc.setWindowOpenHandler(({url}) => {
    if (allowedURL(service, url)) { void wc.loadURL(url).catch(() => {}); }
    return {action:'deny'};
  });
  wc.on('will-attach-webview', event => event.preventDefault());
  wc.on('did-start-loading', () => { entry.error = null; publish(entry); });
  wc.on('did-stop-loading', () => publish(entry));
  wc.on('did-navigate', () => publish(entry));
  wc.on('did-navigate-in-page', () => publish(entry));
  wc.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) { entry.error = description; publish(entry); }
  });
  wc.on('render-process-gone', () => { entry.error = 'Процесс страницы остановлен. Нажмите обновить.'; publish(entry); });
  wc.on('destroyed', () => { if (views.get(key) === entry) { views.delete(key); if (visibleKey === key) visibleKey = null; } });
  void wc.loadURL(services[service].url).catch(error => { if (!entry.error && !wc.isDestroyed()) { entry.error = error.message; publish(entry); } });
  return entry;
}
function applyBounds(entry, rect) {
  const bounds = clampBounds(rect, window.getContentBounds());
  entry.view.setBounds(bounds);
}
function open(service, space, rect) {
  if (!isService(service)) throw new Error('Unsupported service');
  validateSpace(space);
  clampBounds(rect, window.getContentBounds());
  const entry = getOrCreate(service, space);
  if (visibleKey !== entry.key) {
    hide();
    window.contentView.addChildView(entry.view);
    visibleKey = entry.key;
  }
  entry.lastUsed = Date.now();
  applyBounds(entry, rect);
  publish(entry);
  return snapshot(entry);
}
function matchingEntry(service, space) { return views.get(sessionKey(service, space)); }
handle('open', open);
handle('bounds', (service, space, rect) => { const entry = matchingEntry(service, space); if (entry && visibleKey === entry.key) applyBounds(entry, rect); });
handle('hide', (service, space) => { if (visibleKey === sessionKey(service, space)) hide(); });
handle('reload', (service, space) => { const entry = matchingEntry(service, space); if (entry) { entry.error = null; if (!entry.view.webContents.getURL()) void entry.view.webContents.loadURL(services[service].url).catch(() => {}); else entry.view.webContents.reload(); } });
handle('home', (service, space) => { const entry = matchingEntry(service, space); if (entry) void entry.view.webContents.loadURL(services[service].url).catch(() => {}); });
handle('external', service => { if (!isService(service)) throw new Error('Unsupported service'); return shell.openExternal(services[service].url); });
handle('unload', (service, space) => unload(sessionKey(service, space)));
handle('unload-background', () => { let count = 0; for (const key of [...views.keys()]) if (key !== visibleKey && unload(key)) count++; return count; });
handle('metrics', () => {
  const metrics = app.getAppMetrics();
  return { processes: metrics.length,
    memoryMB: Math.round(metrics.reduce((sum, p) => sum + (p.memory?.workingSetSize || 0), 0) / 1024),
    cpu: Math.round(metrics.reduce((sum, p) => sum + (p.cpu?.percentCPUUsage || 0), 0) * 10) / 10,
    loaded: [...views.values()].map(snapshot) };
});
function createWindow() {
  window = new BrowserWindow({width: 1360, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#10101c',
    title: 'Void Hub — Nebula', autoHideMenuBar: true,
    webPreferences: {preload: join(__dirname, 'preload.cjs'), nodeIntegration:false, contextIsolation:true, sandbox:true, webSecurity:true, webviewTag:false}
  });
  window.webContents.on('will-navigate', details => { if (details.url !== rendererURL) details.preventDefault(); });
  window.webContents.on('will-redirect', details => { if (details.url !== rendererURL) details.preventDefault(); });
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.on('did-start-navigation', details => { if (details.isMainFrame) hide(); });
  window.on('close', () => { hide(); for (const key of [...views.keys()]) unload(key); });
  window.on('closed', () => { window = null; });
  void window.loadFile(rendererPath);
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  createWindow();
  app.on('activate', () => { if (!window) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
