'use strict';
const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, Tray, Menu, Notification, clipboard, dialog, globalShortcut, screen } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { services, isService, validateSpace, sessionKey, allowedURL, navigationTarget, clampBounds } = require('./policy.cjs');
const { contentURL, parseTitle, supportsUnread, shouldUnload, increased } = require('./activity.cjs');
const {probeCode,canAcceptProbe}=require('./inbox-adapter.cjs');
const {createAgents}=require('./agents.cjs');
const {ACCELERATOR,validOverlayKey,overlayBounds}=require('./overlay.cjs');
const {quickShortcut}=require('./shortcut.cjs');
const rendererPath = join(__dirname, '../dist/index.html');
const rendererURL = pathToFileURL(rendererPath).href;
let window = null;
let visibleKey = null;
const views = new Map();
const configuredSessions = new Set();
const MAX_LOADED = 12;
let tray = null, quitting = false, timer = null;
let preferences = {mode:'Balanced', autoUnload:false, notifications:true, closeToTray:false,domIndicators:false};
let pinnedKeys = new Set();
const notices = [];
const notificationObjects = new Set();
let noticeSequence=0;
let overlayActive=false, overlayShortcut=false, overlayKey=ACCELERATOR, normalPlacement=null;
const sendAgentEvent=payload=>{
  if(window&&!window.isDestroyed()&&!window.webContents.isDestroyed()&&window.webContents.getURL()===rendererURL)
    window.webContents.send('void:agent-event',payload);
};
const agents=createAgents({emit:sendAgentEvent,chooseDirectory:async cwd=>{
  const result=await dialog.showOpenDialog(window,{title:'Рабочая папка CLI',defaultPath:cwd||app.getPath('home'),properties:['openDirectory']});
  return result.canceled?null:result.filePaths[0];
},chooseBinary:async(agent,current)=>{
  const result=await dialog.showOpenDialog(window,{title:'Исполняемый файл '+agent,defaultPath:current||app.getPath('home'),properties:['openFile'],...(process.platform==='win32'?{filters:[{name:'Исполняемый файл',extensions:['exe']}]}:{})});
  return result.canceled?null:result.filePaths[0];
}});
function overlayState(){return {active:overlayActive,shortcut:overlayShortcut,key:overlayKey};}
function leaveOverlay(keepVisible=false){
  if(!overlayActive||!window||window.isDestroyed())return overlayState();
  overlayActive=false;window.setAlwaysOnTop(false);
  if(!keepVisible)window.hide();
  if(normalPlacement){window.setBounds(normalPlacement.bounds);if(normalPlacement.maximized)window.maximize();normalPlacement=null;}
  return overlayState();
}
function toggleOverlay(){
  if(overlayActive)return leaveOverlay();
  if(!window||window.isDestroyed())createWindow();
  if(window.isMinimized())window.restore();
  // A standard foreground window, never a game hook or injected overlay.
  if(window.isFullScreen()){window.setFullScreen(false);return overlayState();}
  normalPlacement={bounds:window.getNormalBounds(),maximized:window.isMaximized()};
  if(normalPlacement.maximized)window.unmaximize();
  let display;try{display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());}catch{display=screen.getPrimaryDisplay();}
  window.setBounds(overlayBounds(display.workArea));
  window.setAlwaysOnTop(true,'floating');overlayActive=true;
  window.show();window.focus();return overlayState();
}
function configureOverlayShortcut(enabled,key=ACCELERATOR){
  if(!validOverlayKey(key))throw new Error('Unsupported overlay shortcut');
  if(overlayShortcut&&(!enabled||key!==overlayKey)){globalShortcut.unregister(overlayKey);overlayShortcut=false;}
  overlayKey=key;
  if(enabled&&!overlayShortcut){try{overlayShortcut=globalShortcut.register(overlayKey,()=>{try{toggleOverlay()}catch(error){console.warn('Overlay unavailable:',error.message);}});}catch{overlayShortcut=false;}}
  return overlayState();
}

function showWindow() {
  if (!window || window.isDestroyed()) createWindow();
  if (overlayActive) leaveOverlay(true);
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
function confirmAgentExit(){
  return !agents.runningCount()||dialog.showMessageBoxSync(window,{type:'warning',title:'CLI-агенты работают',message:'Закрыть Void Hub и завершить CLI-сессии?',detail:'Несохранённая работа агентов может прерваться.',buttons:['Отмена','Завершить'],defaultId:0,cancelId:0})===1;
}
function createTray() {
  // GTK tray creation requires a desktop display; skip in headless CI.
  if (process.platform==='linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return;
  try {
    tray = new Tray(join(__dirname, 'tray.png'));
    tray.setToolTip('Void Hub — Nebula');
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Открыть Void Hub', click:showWindow},
      {label:'Открыть поверх окон', click:toggleOverlay},
      {label:'Выход', click:()=>{if(confirmAgentExit())app.quit();}}
    ]));
    tray.on('click',showWindow);
  } catch (error) { console.warn('Tray unavailable:', error.message); tray = null; }
}
function recordActivity(entry, count, source='title') {
  const previous = entry.unread,previousSource=entry.indicatorSource;
  const nextSource=count===null?'none':source;
  entry.indicatorChecked=Date.now();
  if (count === previous&&nextSource===previousSource) return;
  entry.unread = count;
  entry.indicatorSource=nextSource;
  if (previousSource===nextSource&&increased(previous,count)) {
    const notice = {id:Date.now()+'-'+(++noticeSequence), service:entry.service, space:entry.space, count, at:Date.now()};
    notices.unshift(notice);
    if (notices.length > 50) notices.pop();
    // Never include message content, contact names or login information.
    if (preferences.notifications && Date.now() - entry.lastNotified >= 30_000 && Notification.isSupported()) {
      try {
        const n = new Notification({title:'Void Hub · '+entry.service,body:'Обновился индикатор активности: '+count});
        entry.lastNotified = Date.now();
        notificationObjects.add(n);
        n.on('click',showWindow);
        n.on('close',()=>notificationObjects.delete(n));
        n.on('failed',()=>notificationObjects.delete(n));
        setTimeout(()=>notificationObjects.delete(n),60_000).unref();
        n.show();
      } catch (error) { console.warn('Notification unavailable:',error.message); }
    }
  }
  publish(entry);
}
function invalidateIndicator(entry){
  entry.generation++;
  entry.unread=null;
  entry.indicatorSource='none';
  entry.indicatorChecked=null;
  entry.lastProbe=0;
}
function refreshActivity(entry) {
  const wc = entry.view.webContents;
  if (wc.isDestroyed() || views.get(entry.key)!==entry) return;
  if (!supportsUnread(entry.service))return;
  if (wc.isLoadingMainFrame() || entry.error || !contentURL(entry.service,wc.getURL())) {
    recordActivity(entry,null);
    return;
  }
  const titleCount=parseTitle(entry.service,wc.getTitle());
  if(titleCount!==null){recordActivity(entry,titleCount,'title');return;}
  const code=preferences.domIndicators?probeCode(entry.service):null;
  if(!code){recordActivity(entry,null);return;}
  if(entry.indicatorSource!=='dom')recordActivity(entry,null);
  if(entry.pendingProbe||Date.now()-entry.lastProbe<4000)return;
  entry.lastProbe=Date.now();
  const generation=entry.generation,expected=wc.getURL();
  const marker={expired:false};entry.pendingProbe=marker;
  const valid=()=>!wc.isDestroyed()&&views.get(entry.key)===entry&&!entry.error&&canAcceptProbe({
    current:wc.getURL(),expected,generation:entry.generation,expectedGeneration:generation,
    enabled:preferences.domIndicators,expired:marker.expired,loading:wc.isLoadingMainFrame(),titleCount:parseTitle(entry.service,wc.getTitle()),
  });
  const timeout=setTimeout(()=>{if(valid())recordActivity(entry,null);marker.expired=true;},2000);
  timeout.unref();
  void Promise.resolve().then(()=>wc.executeJavaScriptInIsolatedWorld(1001,[{code}],false)).then(value=>{
    if(valid())recordActivity(entry,Number.isSafeInteger(value)&&value>=0&&value<=9999999?value:null,'dom');
  }).catch(()=>{if(valid())recordActivity(entry,null);}).finally(()=>{
    clearTimeout(timeout);
    if(entry.pendingProbe===marker)entry.pendingProbe=null;
  });
}
function housekeeping() {
  const now = Date.now();
  for (const entry of views.values()) {
    const wc = entry.view.webContents;
    if (wc.isDestroyed()) continue;
    try{refreshActivity(entry)}catch{invalidateIndicator(entry);}
    if (shouldUnload({mode:preferences.mode,enabled:preferences.autoUnload,
        active:entry.key===visibleKey,loading:wc.isLoading(),audible:wc.isCurrentlyAudible(),pinned:pinnedKeys.has(entry.key),
        lastUsed:entry.lastUsed,now})) unload(entry.key);
  }
}

function requireShell(event) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== rendererURL) throw new Error('Unauthorized IPC sender');
}
function handle(name, handler) {
  ipcMain.handle('void:' + name, (event, ...args) => { requireShell(event); return handler(...args); });
}
function hide() {
  const view = views.get(visibleKey);
  if (view && window && !window.isDestroyed()) { window.contentView.removeChildView(view.view); view.lastUsed = Date.now(); }
  visibleKey = null;
}
function bindQuickLauncher(wc,entry=null){
  wc.on('before-input-event',(event,input)=>{
    if(!quickShortcut(input)||entry&&visibleKey!==entry.key)return;
    event.preventDefault();
    if(input.isAutoRepeat||!window||window.isDestroyed()||window.webContents.getURL()!==rendererURL)return;
    // Remove the native child first so it cannot cover the renderer dialog.
    if(visibleKey!==null)hide();
    if(entry)window.webContents.focus();
    window.webContents.send('void:quick-launcher');
  });
}
function originOf(url) { try{return new URL(url).origin;}catch{return '';} }
function snapshot(entry) {
  const wc = entry.view.webContents;
  return {key: entry.key, service: entry.service, space: entry.space, state: visibleKey === entry.key ? 'Active' : 'Background', loading: wc.isLoading(), url: originOf(wc.getURL()), error: entry.error || null, unread: entry.unread, indicatorSource:entry.indicatorSource, indicatorChecked:entry.indicatorChecked, indicatorStatus:!supportsUnread(entry.service)?'not-applicable':entry.error?'error':wc.isLoadingMainFrame()?'loading':!contentURL(entry.service,wc.getURL())?'unavailable':entry.unread===null?'unknown':'known', blocked:entry.blocked, audible: wc.isCurrentlyAudible(), pinned:pinnedKeys.has(entry.key), canBack:navigationTarget(entry.service,wc.navigationHistory,'back')!==null, canForward:navigationTarget(entry.service,wc.navigationHistory,'forward')!==null};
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
  if (views.has(key)) {const existing=views.get(key);if(!existing.view.webContents.isDestroyed())return existing;unload(key);}
  if (views.size >= MAX_LOADED) throw new Error('Лимит 12 сессий. Выгрузите фоновую страницу в разделе «Ресурсы».');
  configureSession(key);
  const view = new WebContentsView({webPreferences: {
    partition: key, nodeIntegration: false, contextIsolation: true, sandbox: true,
    webSecurity: true, allowRunningInsecureContent: false, backgroundThrottling: true,
    webviewTag: false, navigateOnDragDrop: false
  }});
  const wc = view.webContents;
  const entry = {key, service, space, view, error: null, blocked:false, unread:null, indicatorSource:'none', indicatorChecked:null, generation:0, pendingProbe:null, lastProbe:0, lastNotified:0, lastUsed: Date.now()};
  views.set(key, entry);
  bindQuickLauncher(wc,entry);
  wc.on('will-navigate', details => { if (!allowedURL(service, details.url)) {details.preventDefault();entry.blocked=true;publish(entry);} });
  wc.on('will-redirect', details => { if (details.isMainFrame && !allowedURL(service, details.url)) {details.preventDefault();entry.blocked=true;publish(entry);} });
  wc.setWindowOpenHandler(({url}) => {
    if (allowedURL(service, url)) { void wc.loadURL(url).catch(() => {}); } else {entry.blocked=true;publish(entry);}
    return {action:'deny'};
  });
  wc.on('context-menu', (_event, params) => {
    let target;
    try {const u=new URL(params.linkURL);if(u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443'))target=u.href;} catch {}
    if(target) Menu.buildFromTemplate([{label:'Открыть ссылку во внешнем браузере',click:()=>void shell.openExternal(target).catch(()=>{})}]).popup({window});
  });
  wc.on('will-attach-webview', event => event.preventDefault());
  wc.on('did-start-loading', () => { entry.error = null; entry.blocked=false; invalidateIndicator(entry); publish(entry); });
  wc.on('did-stop-loading', () => { refreshActivity(entry); publish(entry); });
  wc.on('page-title-updated', () => refreshActivity(entry));
  wc.on('did-navigate', () => { invalidateIndicator(entry); refreshActivity(entry); publish(entry); });
  wc.on('did-navigate-in-page', () => { entry.generation++;entry.lastProbe=0;refreshActivity(entry);publish(entry); });
  wc.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) { entry.error = 'Не удалось загрузить страницу ('+code+').'; invalidateIndicator(entry); publish(entry); }
  });
  wc.on('render-process-gone', () => { entry.error = 'Процесс страницы остановлен. Повторите подключение.'; invalidateIndicator(entry); publish(entry); });
  wc.on('destroyed', () => { if (views.get(key) === entry) { views.delete(key); if (visibleKey === key) {if(window&&!window.isDestroyed())window.contentView.removeChildView(entry.view);visibleKey=null;} } });
  void wc.loadURL(services[service].url).catch(error => { if (!entry.error && !wc.isDestroyed()) { entry.error = 'Не удалось загрузить страницу'; invalidateIndicator(entry); publish(entry); } });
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
  if(window.isFocused())entry.view.webContents.focus();
  publish(entry);
  return snapshot(entry);
}
function matchingEntry(service, space) { const entry=views.get(sessionKey(service,space));return entry&&!entry.view.webContents.isDestroyed()?entry:undefined; }
handle('open', open);
handle('bounds', (service, space, rect) => { const entry = matchingEntry(service, space); if (entry && visibleKey === entry.key) applyBounds(entry, rect); });
handle('hide', (service, space) => { if (visibleKey === sessionKey(service, space)) hide(); });
handle('reload', (service, space) => { const entry = matchingEntry(service, space); if (!entry)return false;entry.error=null;entry.blocked=false;invalidateIndicator(entry);if(!allowedURL(service,entry.view.webContents.getURL()))void entry.view.webContents.loadURL(services[service].url).catch(()=>{});else entry.view.webContents.reload();return true; });
handle('home', (service, space) => { const entry = matchingEntry(service, space); if (entry) void entry.view.webContents.loadURL(services[service].url).catch(() => {}); });
handle('navigate', (service,space,direction) => {
  if(direction!=='back'&&direction!=='forward')throw new Error('Invalid navigation direction');
  const entry=matchingEntry(service,space);
  if(!entry||entry.key!==visibleKey)return false;
  const history=entry.view.webContents.navigationHistory;
  const step=navigationTarget(service,history,direction);
  if(step===null)return false;
  history.goToOffset(step);
  return true;
});
handle('external', service => { if (!isService(service)) throw new Error('Unsupported service'); return shell.openExternal(services[service].url); });
handle('unload', (service, space) => unload(sessionKey(service, space)));
handle('unload-background', () => { let count = 0; for (const key of [...views.keys()]) if (key !== visibleKey && !pinnedKeys.has(key) && !views.get(key)?.view.webContents.isCurrentlyAudible() && !views.get(key)?.view.webContents.isLoading() && unload(key)) count++; return count; });
handle('preferences', value => {
  if (!value || !['Eco','Balanced','Performance'].includes(value.mode) ||
      !['autoUnload','notifications','closeToTray'].every(k=>typeof value[k]==='boolean')) throw new Error('Invalid preferences');
  const pins=value.pinned??[];
  if(!Array.isArray(pins)||pins.length>120||!pins.every(p=>p&&isService(p.service)&&typeof p.space==='string'))throw new Error('Invalid pinned sessions');
  const nextPins=new Set(pins.map(p=>sessionKey(p.service,p.space)));
  if(value.domIndicators!==undefined&&typeof value.domIndicators!=='boolean')throw new Error('Invalid DOM indicator preference');
  pinnedKeys=nextPins;
  const domChanged=preferences.domIndicators!==(value.domIndicators??false);
  preferences = {mode:value.mode,autoUnload:value.autoUnload,notifications:value.notifications,closeToTray:value.closeToTray,domIndicators:value.domIndicators??false};
  if(domChanged)for(const e of views.values()){invalidateIndicator(e);refreshActivity(e);publish(e);}
  return {trayAvailable:!!tray};
});
handle('minimize-to-tray', () => {
  if (!tray) return false;
  if(overlayActive)leaveOverlay();else window.hide();
  return true;
});
handle('agent-status',()=>agents.status());
handle('agent-docs',agent=>{const urls={codex:'https://github.com/openai/codex',agy:'https://antigravity.google/docs/cli/reference/'};if(!Object.hasOwn(urls,agent))throw new Error('Unsupported CLI');return shell.openExternal(urls[agent]);});
handle('agent-select',agent=>agents.select(agent));
handle('agent-select-binary',agent=>agents.selectBinary(agent));
handle('agent-start',(agent,cols,rows)=>agents.start(agent,cols,rows));
handle('agent-write',(agent,id,data)=>agents.write(agent,id,data));
handle('agent-resize',(agent,id,cols,rows)=>agents.resize(agent,id,cols,rows));
handle('agent-ack',(agent,id)=>agents.ack(agent,id));
handle('agent-stop',(agent,id)=>agents.stop(agent,id));
handle('overlay-toggle',toggleOverlay);
handle('overlay-shortcut',(enabled,key)=>{if(typeof enabled!=='boolean')throw new Error('Invalid shortcut preference');return configureOverlayShortcut(enabled,key);});
function diagnosticData(){
  return {version:app.getVersion(),platform:process.platform,arch:process.arch,electron:process.versions.electron,agentProcesses:agents.runningCount(),overlay:overlayState(),mode:preferences.mode,domIndicators:preferences.domIndicators,loaded:[...views.values()].filter(e=>!e.view.webContents.isDestroyed()).map(e=>({service:e.service,loading:e.view.webContents.isLoading(),error:!!e.error,blocked:e.blocked,indicator:e.indicatorSource,pinned:pinnedKeys.has(e.key)}))};
}
handle('diagnostics',diagnosticData);
handle('copy-diagnostics', () => {clipboard.writeText(JSON.stringify(diagnosticData(),null,2));return true;});
handle('clear-notices', () => {const count=notices.length;notices.length=0;return count;});
handle('metrics', () => {
  const metrics = app.getAppMetrics();
  return { processes: metrics.length,
    memoryMB: Math.round(metrics.reduce((sum, p) => sum + (p.memory?.workingSetSize || 0), 0) / 1024),
    cpu: Math.round(metrics.reduce((sum, p) => sum + (p.cpu?.percentCPUUsage || 0), 0) * 10) / 10,
    loaded: [...views.values()].filter(e=>!e.view.webContents.isDestroyed()).map(snapshot), notices:[...notices], trayAvailable:!!tray, agentProcesses:agents.runningCount(), overlay:overlayState() };
});
function createWindow() {
  window = new BrowserWindow({width: 1360, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#10101c',
    title: 'Void Hub — Nebula', icon:join(__dirname,'app-icon.png'), autoHideMenuBar: true,
    webPreferences: {preload: join(__dirname, 'preload.cjs'), nodeIntegration:false, contextIsolation:true, sandbox:true, webSecurity:true, webviewTag:false}
  });
  bindQuickLauncher(window.webContents);
  window.webContents.on('will-navigate', details => { if (details.url !== rendererURL) details.preventDefault(); });
  window.webContents.on('will-redirect', details => { if (details.url !== rendererURL) details.preventDefault(); });
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.on('did-start-navigation', details => { if (details.isMainFrame) {hide();agents.closeAll();} });
  window.on('close', event => {
    if (!quitting && preferences.closeToTray && tray) { event.preventDefault();if(overlayActive)leaveOverlay();else window.hide();return; }
    if(!quitting&&!confirmAgentExit()){event.preventDefault();return;}
    agents.closeAll();hide(); for (const key of [...views.keys()]) unload(key);
  });
  window.on('closed', () => { window = null;overlayActive=false;normalPlacement=null; });
  void window.loadFile(rendererPath);
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  createWindow();
  createTray();
  if(require.main===module&&process.argv.includes('--overlay')){try{toggleOverlay()}catch(error){console.warn('Overlay unavailable:',error.message);}}
  timer = setInterval(housekeeping, 5_000);
  timer.unref();
  app.on('activate', showWindow);
});
app.on('before-quit', () => { quitting=true;agents.closeAll();globalShortcut.unregisterAll();if(timer)clearInterval(timer); if(tray){tray.destroy();tray=null;} });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
// The offline smoke harness imports this module in an isolated temporary profile.
if (require.main === module) {
  if (!app.requestSingleInstanceLock()) app.quit();
  else app.on('second-instance',(_event,argv)=>{if(argv.includes('--overlay')){try{toggleOverlay()}catch{showWindow();}}else showWindow();});
}
