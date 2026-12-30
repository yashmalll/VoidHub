'use strict';
// Run separately after build. No real service or account is contacted.
const {app, BrowserWindow, session, webContents, dialog} = require('electron');
const {mkdtempSync, rmSync, mkdirSync, writeFileSync, chmodSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {sessionKey} = require('./policy.cjs');
const testDir=mkdtempSync(join(tmpdir(),'void-smoke-'));
app.setPath('userData',testDir);
// Controlled local executable fixtures; never launch installed/account-bearing CLIs.
const cliFixture=process.platform==='linux';
if(cliFixture){
  const bin=join(testDir,'cli-bin'),project=join(testDir,'fixture-project');mkdirSync(bin);mkdirSync(project);
  for(const agent of ['codex','agy']){
    const file=join(bin,agent);
    writeFileSync(file,'#!/bin/sh\nprintf "FIXTURE-'+agent+' ready\\n"\nwhile IFS= read -r line; do printf "ECHO: %s\\n" "$line"; done\n');chmodSync(file,0o700);
  }
  process.env.PATH=bin+':'+process.env.PATH;
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[project]});
}
app.on('quit',()=>{try{rmSync(testDir,{recursive:true,force:true})}catch{}});
const assert = require('node:assert/strict');
require('./main.cjs');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
app.whenReady().then(async()=>{
  try {
    let win;
    for(let i=0;i<100&&!win;i++){win=BrowserWindow.getAllWindows()[0];if(!win)await wait(100);}
    assert.ok(win,'Electron window created');
    let ready=false;
    for(let i=0;i<100&&!ready;i++){
      try {ready=await win.webContents.executeJavaScript("document.querySelector('#root')?.innerText.includes('Void Hub') && !!window.voidDesktop");}catch{}
      if(!ready)await wait(100);
    }
    assert.ok(ready,'React shell and secure preload loaded');
    const result=await win.webContents.executeJavaScript("(async()=>{const m=await window.voidDesktop.metrics();let rejected=false;try{await window.voidDesktop.open('unknown','test',{x:0,y:0,width:20,height:20})}catch{rejected=true}return {m,rejected,nodeAccess:typeof require}})()");
    assert.ok(result.m.processes>0);
    assert.equal(result.m.loaded.length,0);
    assert.equal(result.rejected,true);
    assert.equal(result.nodeAccess,'undefined');
    const shell = code => win.webContents.executeJavaScript(code);
    const screenshots=process.env.VOID_SMOKE_SCREENSHOTS;
    const capture=async (name,target=win)=>{
      if(!screenshots)return;
      mkdirSync(screenshots,{recursive:true});
      await wait(250);
      const image=await target.webContents.capturePage();
      assert.ok(!image.isEmpty(),'Screenshot is not empty');
      writeFileSync(join(screenshots,name+'.png'),image.toPNG());
    };
    await capture('01-overview');
    const until = async check => { for(let i=0;i<100;i++){ if(await check())return; await wait(100); } throw new Error('Timed out waiting for fixture'); };
    const settingsCategory=async key=>{
      await shell("document.querySelector('[data-settings-tab="+key+"]')?.click()");
      await until(async()=>await shell("document.querySelector('[data-settings-tab="+key+"]')?.getAttribute('aria-selected')==='true'&&!document.querySelector('#settings-panel-"+key+"')?.hidden"));
    };
    const typeWorkspaceName=async name=>shell("(()=>{const el=document.querySelector('#space-name');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,"+JSON.stringify(name)+");el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    const submitWorkspace=()=>shell("document.querySelector('.workspace-dialog button[type=submit]').click()");
    const openSpaceSettings=async()=>{
      await shell("document.querySelector('[data-nav=Settings]').click()");
      await until(async()=>await shell("!!document.querySelector('[data-settings-tab=spaces]')"));
      await settingsCategory('spaces');
    };

    // Frost changes the chrome geometry, not only the colors.
    assert.equal(await shell("document.querySelector('.shell').classList.contains('frost')"),true);
    assert.ok(await shell("(()=>{const q=s=>document.querySelector(s).getBoundingClientRect();const top=q('.top'),main=q('main'),dock=q('.rail'),nav=q('.sidebar');return top.bottom<=main.top&&top.bottom<=nav.top&&dock.top>=main.bottom&&nav.right<=main.left&&dock.left>=0&&dock.right<=innerWidth})()"),'Frost has a top bar, separate sidebar, and reserved dock track');
    assert.equal(await shell("document.querySelectorAll('.rail-service').length"),9);
    assert.equal(await shell("document.querySelector('.spaces').closest('.top')!==null"),true);
    assert.ok(await shell("document.querySelector('.shell').style.getPropertyValue('--accent')==='#d1e6ff'"),'Frost has its own default accent');
    const normalSize=await shell("(()=>{const r=document.querySelector('main').getBoundingClientRect();return {w:r.width,h:r.height}})()");
    await shell("document.querySelector('.spaces [aria-label=Работа]').click()");
    await until(async()=>await shell("document.querySelector('.spaces [aria-label=Работа]').classList.contains('space-active')&&document.querySelector('.shell').classList.contains('workspace-expanded')"));
    const focusedSize=await shell("(()=>{const r=document.querySelector('main').getBoundingClientRect();return {w:r.width,h:r.height}})()");
    assert.ok(focusedSize.w>normalSize.w&&focusedSize.h>normalSize.h,'Workspace selection expands both dimensions');
    assert.ok(await shell("getComputedStyle(document.querySelector('.rail')).display==='none'&&getComputedStyle(document.querySelector('.sidebar')).display==='none'&&document.querySelector('.workspace-focus-toggle').getAttribute('aria-pressed')==='true'"),'Focus hides panels, keeps accessible exit');
    await capture('22-workspace-focus');
    // Reload restores the exact active scope and focus state; no service auto-load.
    await win.webContents.reload();
    await until(async()=>await shell("document.querySelector('.shell')?.classList.contains('workspace-expanded')&&document.querySelector('.workspace-picker')?.value==='Работа'").catch(()=>false));
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded.length,0);
    await shell("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>await shell("!document.querySelector('.shell').classList.contains('workspace-expanded')&&document.querySelector('.workspace-picker').value==='Работа'"));
    assert.ok(await shell("getComputedStyle(document.querySelector('.rail')).display!=='none'"),'Exit restores dock without changing scope');
    await shell("document.querySelector('.spaces [aria-label=Работа]').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.quick-toolbar').click()");
    await until(async()=>await shell("!!document.querySelector('.launcher')"));
    await shell("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("!document.querySelector('.launcher')&&document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.spaces button:first-child').click()");
    await until(async()=>await shell("document.querySelector('.workspace-picker').value==='Все пространства'&&!document.querySelector('.shell').classList.contains('workspace-expanded')"));
    // An explicit workspace entry in the command palette uses the same policy.
    await shell("document.querySelector('.quick-toolbar').click()");
    await until(async()=>await shell("!!Array.from(document.querySelectorAll('.launcher-result')).find(b=>b.querySelector('strong')?.textContent==='Работа'&&b.querySelector('small')?.textContent==='Рабочее пространство')"));
    await shell("Array.from(document.querySelectorAll('.launcher-result')).find(b=>b.querySelector('strong')?.textContent==='Работа'&&b.querySelector('small')?.textContent==='Рабочее пространство').click()");
    await until(async()=>await shell("document.querySelector('.workspace-picker').value==='Работа'&&document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.spaces button:first-child').click()");
    await until(async()=>await shell("!document.querySelector('.shell').classList.contains('workspace-expanded')"));
    // Auto-expand can be disabled. Keep regular chrome for existing regression checks;
    // manual focus will be tested again on the same live WebContents below.
    await shell("document.querySelector('[data-nav=Settings]').click()");
    await settingsCategory('appearance');
    await shell("document.querySelector('[aria-label=\"Разворачивать пространство\"]').click()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Разворачивать пространство\"]').getAttribute('aria-checked')==='false'"));
    await shell("document.querySelector('.spaces [aria-label=Работа]').click()");
    await until(async()=>await shell("document.querySelector('.workspace-picker').value==='Работа'&&!document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>await shell("!document.querySelector('.shell').classList.contains('workspace-expanded')"));
    await shell("document.querySelector('.spaces button:first-child').click()");
    await shell("document.querySelector('[data-nav=Overview]').click()");

    // Collapse and expand without losing workspace navigation; persisted preference is real.
    const expandedWidth=await shell("document.querySelector('main').clientWidth");
    await shell("document.querySelector('.sidebar-toggle').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('sidebar-collapsed')"));
    assert.ok(await shell("document.querySelector('main').clientWidth")>expandedWidth);
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Рабочее пространство\"]');el.value='Работа';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Рабочее пространство\"]').value==='Работа'&&document.querySelector('.spaces [aria-label=Работа]').classList.contains('space-active')"));
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Рабочее пространство\"]');el.value='Все пространства';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await capture('17-collapsed-navigation');
    await win.webContents.reload();
    await until(async()=>await shell("document.querySelector('.shell')?.classList.contains('sidebar-collapsed')").catch(()=>false));
    await shell("document.querySelector('.sidebar-toggle').click()");
    await until(async()=>await shell("!document.querySelector('.shell').classList.contains('sidebar-collapsed')"));


    if(cliFixture){
      await shell("document.querySelector('[data-nav=Agents]').click()");
      await until(async()=>await shell("!!document.querySelector('.agent-pane .terminal-surface .xterm')&&document.querySelector('.agent-pane')?.textContent.includes('CLI найден')"));
      await shell("Array.from(document.querySelectorAll('.agent-pane button')).find(b=>b.textContent.includes('Выбрать папку')).click()");
      await until(async()=>await shell("!Array.from(document.querySelectorAll('.agent-pane button')).find(b=>b.textContent.includes('Запустить'))?.disabled"));
      await shell("Array.from(document.querySelectorAll('.agent-pane button')).find(b=>b.textContent.includes('Запустить')).click()");
      await until(async()=>await shell("document.querySelector('.agent-pane .xterm-rows')?.textContent.includes('FIXTURE-codex ready')"));
      const codex=(await shell("window.voidDesktop.agentStatus()")).find(x=>x.agent==='codex');assert.ok(codex.running);
      assert.equal(await shell("window.voidDesktop.agentWrite('codex',"+codex.id+",'fixture-input\\r')"),true);
      await until(async()=>await shell("document.querySelector('.agent-pane .xterm-rows')?.textContent.includes('ECHO: fixture-input')"));
      await capture('12-cli-codex');
      win.setSize(900,600);await wait(300);
      assert.ok(await shell("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"),'No overflow on CLI workbench at minimum window');
      assert.ok(await shell("(()=>{const row=document.querySelector('.agent-controls').getBoundingClientRect();const field=document.querySelector('.agent-directory').getBoundingClientRect();return field.bottom<=row.bottom+1})()"),'CLI directory controls are not clipped');
      await capture('14-compact-cli');win.setSize(1360,900);

      await shell("document.querySelector('.agent-tabs button:last-child').click()");
      await until(async()=>await shell("document.querySelector('.agent-pane:not([hidden])')?.textContent.includes('CLI найден')"));
      await shell("Array.from(document.querySelectorAll('.agent-pane:not([hidden]) button')).find(b=>b.textContent.includes('Выбрать папку')).click()");
      await until(async()=>await shell("!Array.from(document.querySelectorAll('.agent-pane:not([hidden]) button')).find(b=>b.textContent.includes('Запустить'))?.disabled"));
      await shell("Array.from(document.querySelectorAll('.agent-pane:not([hidden]) button')).find(b=>b.textContent.includes('Запустить')).click()");
      await until(async()=>await shell("document.querySelector('.agent-pane:not([hidden]) .xterm-rows')?.textContent.includes('FIXTURE-agy ready')"));
      assert.equal((await shell("window.voidDesktop.metrics()")).agentProcesses,2);
      await shell("window.voidDesktop.overlayToggle()");
      assert.equal((await shell("window.voidDesktop.metrics()")).overlay.active,true);
      await shell("window.voidDesktop.overlayToggle()");
      assert.equal((await shell("window.voidDesktop.metrics()")).agentProcesses,2);
      win.show();
      await shell("document.querySelector('[data-nav=Overview]').click()");
      assert.equal((await shell("window.voidDesktop.metrics()")).agentProcesses,2);
      assert.ok(!JSON.stringify(await shell("window.voidDesktop.diagnostics()")).includes('fixture-project'));
      await shell("document.querySelector('[data-nav=Agents]').click()");
      await shell("document.querySelector('.agent-tabs button:first-child').click()");
      await until(async()=>await shell("document.querySelector('.agent-pane:not([hidden]) .xterm-rows')?.textContent.includes('ECHO: fixture-input')"));
      const agy=(await shell("window.voidDesktop.agentStatus()")).find(x=>x.agent==='agy');
      for(const row of [codex,agy])await shell("window.voidDesktop.agentStop("+JSON.stringify(row.agent)+","+row.id+")");
      await until(async()=> (await shell("window.voidDesktop.metrics()")).agentProcesses===0);
      assert.equal(await shell("(async()=>{try{await window.voidDesktop.agentStart('sh',80,24);return false}catch{return true}})()"),true);
      await shell("Array.from(document.querySelectorAll('.agent-pane:not([hidden]) button')).find(b=>b.textContent.includes('Запустить')).click()");
      await until(async()=> (await shell("window.voidDesktop.metrics()")).agentProcesses===1);
      await win.webContents.reload();
      await until(async()=>await shell("!!document.querySelector('[data-nav=Overview]')&&!!window.voidDesktop").catch(()=>false));
      assert.equal((await shell("window.voidDesktop.metrics()")).agentProcesses,0,'Reload closes local CLI sessions');
      await shell("document.querySelector('[data-nav=Overview]').click()");
    }
    const originalBounds=win.getBounds();
    await shell("document.querySelector('[aria-label=Оверлей]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).overlay.active===true);
    await capture('13-overlay');
    await shell("window.voidDesktop.overlayToggle()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).overlay.active===false);
    assert.deepEqual(win.getBounds(),originalBounds);
    win.show();
    const fixtures = {
      Telegram:'(2) Telegram Web', Gmail:'Inbox (3) - Gmail', Discord:'(4) Discord',
      WhatsApp:'(5) WhatsApp', VK:'(6) ВКонтакте', 'Яндекс Почта':'Входящие (7) — Яндекс Почта',
    };
    const prefs=await shell("(async()=>{const api=window.voidDesktop;let rejected=false;try{await api.preferences({mode:'Invalid'})}catch{rejected=true};return {rejected,...await api.preferences({mode:'Eco',autoUnload:false,notifications:false,closeToTray:false})}})()");
    assert.equal(prefs.rejected,true);
    for(const [service,title] of Object.entries(fixtures)){
      console.log('Opening fixture:',service);
      const key=sessionKey(service,'Smoke test');
      const testSession=session.fromPartition(key);
      testSession.protocol.handle('https', () => new Response('<html><head><title>'+title+'</title></head><body>Offline test page</body></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}}));
      await shell("window.voidDesktop.open("+JSON.stringify(service)+",'Smoke test',{x:330,y:80,width:600,height:400})");
      try{await until(async()=>Number.isSafeInteger((await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service===service)?.unread));}catch(e){console.error(await shell("window.voidDesktop.metrics()"));console.error(webContents.getAllWebContents().map(w=>({url:w.getURL(),title:w.getTitle(),loading:w.isLoadingMainFrame()})));throw e;}
    }
    const before=await shell("window.voidDesktop.metrics()");
    assert.equal(before.loaded.length,6);
    assert.deepEqual(before.loaded.map(s=>s.unread),[2,3,4,5,6,7]);
    assert.equal(before.notices.length,0);
    const telegram=webContents.getAllWebContents().find(w=>w.session===session.fromPartition(sessionKey('Telegram','Smoke test')));
    assert.ok(telegram);
    assert.equal(await telegram.executeJavaScript("typeof require"),'undefined');
    assert.equal(await telegram.executeJavaScript("typeof window.voidDesktop"),'undefined');
    await telegram.executeJavaScript("document.title='(9) Telegram Web'");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).notices.length===1);
    const updated=await shell("window.voidDesktop.metrics()");
    assert.equal(updated.loaded.find(s=>s.service==='Telegram').unread,9);
    assert.equal(updated.notices[0].service,'Telegram');
    assert.equal(updated.notices[0].count,9);
    await telegram.executeJavaScript("document.title='Telegram Web'");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='Telegram').unread===null);
    await telegram.executeJavaScript("document.title='(10) Telegram Web'");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='Telegram').unread===10);
    assert.equal((await shell("window.voidDesktop.metrics()")).notices.length,1);
    const viewResult=await shell("(async()=>{const api=window.voidDesktop;const active=(await api.metrics()).loaded.filter(s=>s.state==='Active');await api.hide('Яндекс Почта','Smoke test');const hidden=(await api.metrics()).loaded;const unloaded=await api.unloadBackground();return {active,hidden,unloaded,remaining:(await api.metrics()).loaded.length}})()");
    assert.equal(viewResult.active[0].service,'Яндекс Почта');
    assert.ok(viewResult.hidden.every(s=>s.state==='Background'));
    assert.equal(viewResult.unloaded,6);
    assert.equal(viewResult.remaining,0);
    // Actual navigation entry point, with a second isolated fixture in the default space.
    session.fromPartition(sessionKey('VK','Личное')).protocol.handle('https', () => new Response('<title>(14) ВКонтакте</title><p>Offline VK</p>', {headers:{'Content-Type':'text/html; charset=utf-8'}}));
    session.fromPartition(sessionKey('VK','Работа')).protocol.handle('https', () => new Response('<title>(8) ВКонтакте</title><p>Offline VK Work</p>', {headers:{'Content-Type':'text/html; charset=utf-8'}}));
    await shell("document.querySelector('.rail-service[title^=VK]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='VK'&&s.space==='Личное'&&s.unread===14));
    await until(async()=> await shell("Array.from(document.querySelectorAll('.rail-service')).find(x=>x.title.startsWith('VK'))?.querySelector('.counter')?.textContent==='14'"));
    assert.equal(await shell("document.querySelector('.rail-service').title.startsWith('VK')"),true);
    const vk=webContents.getAllWebContents().find(w=>w.session===session.fromPartition(sessionKey('VK','Личное')));
    assert.ok(vk);
    const vkView=win.contentView.children.find(child=>child.webContents===vk);
    assert.ok(vkView,'native view is attached');
    const nativeGeometry=await shell("(()=>{const r=document.querySelector('.native-area').getBoundingClientRect(),dock=document.querySelector('.rail').getBoundingClientRect(),top=document.querySelector('.top').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,dockTop:dock.top,headerBottom:top.bottom}})()");
    const attachedBounds=vkView.getBounds();
    assert.ok(attachedBounds.y>=nativeGeometry.headerBottom-1&&attachedBounds.y+attachedBounds.height<=nativeGeometry.dockTop+1,'Native service does not cover header or dock');
    assert.ok(Math.abs(attachedBounds.width-nativeGeometry.width)<=2,'Native service uses measured content width');
    await capture('21-frost-native');
    const originalWidth=vkView.getBounds().width;
    await shell("document.querySelector('.sidebar-toggle').click()");
    await until(async()=>vkView.getBounds().width>originalWidth);
    await shell("document.querySelector('.sidebar-toggle').click()");
    await until(async()=>Math.abs(vkView.getBounds().width-originalWidth)<=2);
    assert.ok(win.contentView.children.includes(vkView),'Collapsing sidebar does not reload the native service');
    const beforeFocus=vkView.getBounds();
    await shell("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>vkView.getBounds().width>beforeFocus.width&&vkView.getBounds().height>beforeFocus.height);
    assert.ok(win.contentView.children.includes(vkView),'Focus mode reuses the active WebContentsView');
    assert.equal(await shell("document.querySelector('.workspace-picker').value"),'Личное');
    const fullBounds=vkView.getBounds(), headerEnd=await shell("document.querySelector('.top').getBoundingClientRect().bottom");
    assert.ok(fullBounds.y>=headerEnd-1,'Expanded native content cannot cover the exit control');
    await capture('23-focus-native');
    win.setSize(900,600);
    await until(async()=>vkView.getBounds().width<fullBounds.width&&vkView.getBounds().height<fullBounds.height);
    assert.ok(await shell("(()=>{const r=document.querySelector('.workspace-focus-toggle').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()"));
    assert.ok(vkView.getBounds().y+vkView.getBounds().height<=600,'Compact native view stays within the window');
    win.setSize(1360,900);
    await until(async()=>Math.abs(vkView.getBounds().width-fullBounds.width)<=2);

    await shell("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>Math.abs(vkView.getBounds().width-beforeFocus.width)<=2&&Math.abs(vkView.getBounds().height-beforeFocus.height)<=2);
    assert.ok(win.contentView.children.includes(vkView),'Restoring panels reuses the native session');

    // Exact persistent session ID survives a user-visible rename and renderer reload.
    const originalPartition=session.fromPartition(sessionKey('VK','Личное'));
    await originalPartition.cookies.set({url:'https://vk.com/',name:'void-fixture-profile',value:'preserve',expirationDate:Date.now()/1000+3600});
    await openSpaceSettings();
    await shell("document.querySelector('[aria-label=\"Переименовать Личное\"]').click()");
    await until(async()=>await shell("!!document.querySelector('.workspace-dialog')"));
    await typeWorkspaceName('Работа');
    await until(async()=>await shell("document.querySelector('.workspace-dialog button[type=submit]').disabled&&!!document.querySelector('.workspace-error')"));
    await typeWorkspaceName('Дом');
    await until(async()=>await shell("!document.querySelector('.workspace-dialog button[type=submit]').disabled"));
    await submitWorkspace();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=Дом]')"));
    assert.equal(await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2')).find(r=>r.label==='Дом').id"),'Личное');
    assert.equal((await originalPartition.cookies.get({name:'void-fixture-profile'}))[0].value,'preserve');
    await shell("document.querySelector('.quick-toolbar').click()");
    await until(async()=>await shell("!!document.querySelector('.launcher-search input')"));
    await shell("(()=>{const el=document.querySelector('.launcher-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'vk дом');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await until(async()=>await shell("document.querySelectorAll('.launcher-result').length===1&&document.querySelector('.launcher-result').textContent.includes('Дом')"));
    await shell("document.querySelector('.launcher-result').click()");
    await until(async()=>await shell("document.querySelector('.live-toolbar')?.textContent.includes('Дом')"));
    await until(async()=>win.contentView.children.includes(vkView));
    assert.equal(vk.session,originalPartition);
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=Дом]')").catch(()=>false));
    await openSpaceSettings();
    await shell("document.querySelector('[aria-label=\"Переименовать Дом\"]').click()");
    await until(async()=>await shell("!!document.querySelector('.workspace-dialog')"));
    await typeWorkspaceName('Личное');
    await until(async()=>await shell("!document.querySelector('.workspace-dialog button[type=submit]').disabled"));
    await submitWorkspace();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=Личное]')"));
    await shell("document.querySelector('.spaces [aria-label=Личное]').click()");
    await shell("document.querySelector('.rail-service[aria-label=VK]').click()");
    await until(async()=>win.contentView.children.includes(vkView));


    const queryLauncher=async query=>{
      await until(async()=>await shell("!!document.querySelector('.launcher-search input')"));
      await shell("(()=>{const el=document.querySelector('.launcher-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,"+JSON.stringify(query)+");el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    };
    const closeLauncher=()=>shell("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
    // Open from a focused native page; it must never cover the shell dialog.
    vk.focus();vk.sendInputEvent({type:'keyDown',keyCode:'K',modifiers:['control','shift']});vk.sendInputEvent({type:'keyUp',keyCode:'K',modifiers:['control','shift']});
    await until(async()=>await shell("!!document.querySelector('.launcher')&&document.activeElement?.matches('.launcher-search input')"));
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='VK').state,'Background');
    await queryLauncher('вк личное');
    await until(async()=>await shell("document.querySelectorAll('.launcher-result').length===1&&document.querySelector('.launcher-result')?.textContent.includes('VK')"));
    await closeLauncher();
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='VK')?.state==='Active');
    // Search across spaces, use arrow navigation and select the already intercepted fixture.
    await shell("document.querySelector('.quick-toolbar').click()");
    await until(async()=>await shell("document.querySelectorAll('.launcher-result').length>5"));
    await capture('15-launcher');
    await queryLauncher('vk');
    await until(async()=>await shell("document.querySelectorAll('.launcher-result').length===2"));
    await shell("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("document.querySelector('[aria-selected=true].launcher-result')?.textContent.includes('Работа')"));
    await shell("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("document.querySelector('[aria-selected=true].launcher-result')?.textContent.includes('Личное')"));
    await shell("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("!document.querySelector('.launcher')&&!!document.querySelector('.native-main')"));
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='VK'&&s.space==='Личное'&&s.state==='Active'));
    // Explicitly opt in to restoring only the last visible service.
    await shell("document.querySelector('[data-nav=Settings]').click()");
    await settingsCategory("startup");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Стартовый экран\"]')"));
    await shell("Array.from(document.querySelectorAll('[aria-label=\"Стартовый экран\"] button')).find(b=>b.textContent==='Последний сервис').click()");
    await until(async()=>await shell("localStorage.getItem('void-startup-mode')===JSON.stringify('Последний сервис')"));
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('.native-main')").catch(()=>false));
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='VK')?.state==='Active');
    // Hidden last services are not reopened even in restore mode.
    await shell("localStorage.setItem('void-service-visibility',JSON.stringify([{space:'Личное',hidden:['VK']}]))");
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('[data-nav=Overview][aria-current=page]')").catch(()=>false));
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='VK').state,'Background');
    await shell("localStorage.setItem('void-service-visibility','[]');localStorage.setItem('void-startup-mode',JSON.stringify('Последний раздел'));localStorage.setItem('void-last-section',JSON.stringify('Catalog'))");
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('[data-nav=Catalog][aria-current=page]')").catch(()=>false));
    await shell("document.querySelector('[data-nav=Settings]').click()");
    await settingsCategory("startup");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Стартовый экран\"]')"));
    await shell("Array.from(document.querySelectorAll('[aria-label=\"Стартовый экран\"] button')).find(b=>b.textContent==='Обзор').click()");
    await settingsCategory("overlay");
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Сочетание оверлея\"]');el.value='CommandOrControl+Alt+Space';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).overlay.key==='CommandOrControl+Alt+Space');
    assert.equal((await shell("window.voidDesktop.metrics()")).overlay.shortcut,false,'Changing disabled hotkey does not register it');
    await shell("document.querySelector('.rail-service[aria-label=VK]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='VK')?.state==='Active');
    // Three additional services are direct WebContentsView entry points, not unread sources.
    for(const [service,domain] of [['Spotify','open.spotify.com'],['Яндекс Музыка','music.yandex.ru'],['Яндекс','ya.ru']]){
      session.fromPartition(sessionKey(service,'Личное')).protocol.handle('https', () => new Response('<title>(42) '+service+'</title><p>Offline fixture</p>'+(service==='Яндекс'?'<a id="fixture-link" href="https://ya.ru/search/?text=fixture">Test result</a>':''),{headers:{'Content-Type':'text/html; charset=utf-8'}}));
      await shell('document.querySelector('+JSON.stringify('.rail-service[aria-label="'+service+'"]')+').click()');
      await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service===service&&s.url==='https://'+domain&&!s.loading));
      const state=(await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service===service);
      assert.equal(state.unread,null);
      assert.equal(state.space,'Личное');
    }
    // Navigate a same-site link using the real native web contents, then the shell back/forward buttons.
    const searchView=webContents.getAllWebContents().find(w=>w.session===session.fromPartition(sessionKey('Яндекс','Личное')));
    assert.ok(searchView);
    await searchView.executeJavaScript("document.getElementById('fixture-link').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='Яндекс')?.canBack===true);
    await until(async()=>await shell("!document.querySelector('[aria-label=\"Назад\"]')?.disabled"));
    await shell("document.querySelector('[aria-label=\"Назад\"]').click()");
    await until(async()=>searchView.getURL()==='https://ya.ru/');
    await until(async()=>await shell("!document.querySelector('[aria-label=\"Вперёд\"]')?.disabled"));
    await shell("document.querySelector('[aria-label=\"Вперёд\"]').click()");
    await until(async()=>searchView.getURL().includes('/search/?text=fixture'));
    assert.equal(await shell("(async()=>{try{await window.voidDesktop.navigate('Яндекс','Личное','invalid');return false}catch{return true}})()"),true);
    await shell("document.querySelector('[aria-label=\"Закрепить сессию\"]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='Яндекс')?.pinned===true);
    await shell("document.querySelector('[data-nav=Overview]').click()");
    await until(async()=>await shell("document.querySelector('.pinned-entry')?.textContent.includes('Яндекс')"));
    await shell("document.querySelector('[data-nav=Catalog]').click()");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Показывать сервис Spotify\"]')"));
    await capture('09-catalog');
    await shell("document.querySelector('[aria-label=\"Показывать сервис Spotify\"]').click()");
    await until(async()=>await shell("!document.querySelector('.rail-service[aria-label=Spotify]')"));
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Пространство для сервисов\"]');el.value='Работа';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Показывать сервис Spotify\"]').getAttribute('aria-pressed')==='true'"));
    await shell("document.querySelector('[data-nav=Settings]').click()");
    await settingsCategory("appearance");
    await shell("document.querySelector('[data-settings-tab=appearance]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("document.activeElement?.dataset.settingsTab==='spaces'&&!document.querySelector('#settings-panel-spaces').hidden"));
    await shell("document.querySelector('[data-settings-tab=spaces]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))");
    await until(async()=>await shell("document.activeElement?.dataset.settingsTab==='appearance'&&!document.querySelector('#settings-panel-appearance').hidden"));
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Liquid Glass\"]')"));
    await capture('02-settings');
    // Previous themes remain real, including their old sidebar geometry.
    await shell("document.querySelector('[aria-label=Палитра] button:nth-child(2)').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('nebula')"));
    assert.ok(await shell("document.querySelector('.rail').getBoundingClientRect().right<=document.querySelector('.sidebar').getBoundingClientRect().left+1"));
    await shell("document.querySelector('[aria-label=Палитра] button:first-child').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('frost')"));

    await shell("document.querySelector('[aria-label=\"Палитра\"] button:last-child').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('monolith')"));
    await shell("document.querySelector('[aria-label=\"Плотность интерфейса\"] button:last-child').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('comfortable')"));
    // Set range using the native setter so React receives a genuine changed input.
    await shell("(()=>{const input=document.querySelector('[aria-label=\"Непрозрачность стекла\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'59');input.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await until(async()=>await shell("document.querySelector('.shell').style.getPropertyValue('--glass-opacity')==='0.59'"));
    await capture('07-monolith-glass');
    await shell("document.querySelector('[aria-label=\"Liquid Glass\"]').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('solid')"));
    await settingsCategory("spaces");
    await shell("document.querySelector('[aria-label=\"Показывать Работа\"]').click()");
    await until(async()=>!(await shell("Array.from(document.querySelectorAll('.spaces button')).some(b=>b.textContent.trim()==='Работа')")));
    assert.equal(await shell("Array.from(document.querySelectorAll('.spaces button')).some(b=>b.textContent.trim()==='Работа')"),false);
    await shell("document.querySelector('.quick-toolbar').click()");
    await queryLauncher('spotify');
    await until(async()=>await shell("document.querySelector('.launcher-list')?.textContent.includes('Ничего не найдено')"));
    await closeLauncher();
    await win.webContents.reload();
    await until(async()=>await shell("document.querySelector('.shell')?.classList.contains('solid')"));
    assert.equal(await shell("Array.from(document.querySelectorAll('.spaces button')).some(b=>b.textContent.trim()==='Работа')"),false);
    assert.ok(await shell("!document.querySelector('.rail-service[aria-label=Spotify]')&&!!document.querySelector('.recent-entry')"),'Catalog and recent sessions persist');
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded.find(s=>s.service==='Яндекс').pinned,true);
    assert.ok(await shell("document.querySelector('.shell').classList.contains('monolith')&&document.querySelector('.shell').classList.contains('comfortable')&&document.querySelector('.shell').style.getPropertyValue('--glass-opacity')==='0.59'"));
    // Browser-renderer preferences persist after reload; show again for subsequent tests.
    await shell("document.querySelector('.primary-nav button:last-child').click()");
    await settingsCategory("appearance");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Liquid Glass\"]')"));
    await shell("Array.from(document.querySelectorAll('.page-actions button')).find(b=>b.textContent.includes('Сбросить стиль')).click()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Разворачивать пространство\"]').getAttribute('aria-checked')==='true'"));
    await shell("document.querySelector('[aria-label=\"Разворачивать пространство\"]').click()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Разворачивать пространство\"]').getAttribute('aria-checked')==='false'"));
    await settingsCategory("spaces");
    await shell("document.querySelector('[aria-label=\"Показывать Работа\"]').click()");
    await until(async()=>await shell("document.querySelector('.shell').classList.contains('glass')"));
    await shell("document.querySelector('.primary-nav button:nth-child(4)').click()");
    await until(async()=>await shell("document.querySelectorAll('.resource-row').length===4"));
    await capture('08-resources');
    await shell("Array.from(document.querySelectorAll('.desktop-resources button')).find(b=>b.textContent.includes('Выгрузить свободные')).click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.length===1);
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded[0].service,'Яндекс');
    assert.equal((await shell("window.voidDesktop.metrics()")).loaded[0].pinned,true);
    await shell("window.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))");
    await until(async()=>await shell("!!document.querySelector('.activity-inbox-row')&&document.activeElement?.id==='search'"));
    await capture('10-live-inbox');
    assert.equal(await shell("Array.from(document.querySelectorAll('.activity-inbox-row')).some(r=>r.textContent.includes('Яндекс Музыка'))"),false);
    await shell("document.querySelector('[aria-label=\"Режим Inbox\"] button:last-child').click()");
    await until(async()=>await shell("!!document.querySelector('.message-open')"));
    await shell("document.querySelector('.message-open').click()");
    await until(async()=>!!(await shell("document.querySelector('.reading-content h2')?.textContent")));
    await capture('03-inbox');
    assert.ok(await shell("innerWidth<=1020||innerHeight<800||document.querySelector('.inbox-split').getBoundingClientRect().height>500"),'Inbox fills wide window');
    win.setSize(900,600);
    await wait(500);
    assert.ok(await shell("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"),'No horizontal overflow at minimum window');
    await capture('04-compact-inbox');
    await shell("document.querySelector('.primary-nav button:first-child').click()");
    assert.ok(await shell("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"),'No overflow on overview at minimum window');
    await capture('05-compact-overview');
    win.setSize(1360,900);
    await shell("document.querySelector('[data-nav=Settings]').click()");
    await settingsCategory("app");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Экспериментальные индикаторы DOM\"]')"));
    await shell("document.querySelector('[aria-label=\"Экспериментальные индикаторы DOM\"]').click()");
    await until(async()=> (await shell("window.voidDesktop.diagnostics()")).domIndicators===true);
    let failOnce=true;
    const gmailSession=session.fromPartition(sessionKey('Gmail','Личное'));
    gmailSession.protocol.handle('https', request=>{
      if(new URL(request.url).pathname==='/fail'&&failOnce){failOnce=false;return new Response('Temporary failure',{status:503,headers:{'Content-Type':'text/html'}});}
      return new Response('<title>Inbox - Gmail</title><a href="#inbox" id="inbox-label" aria-label="Inbox, 0 unread">Inbox</a><a href="https://blocked.invalid/" id="blocked-link">External</a><a href="https://mail.google.com/fail" id="fail-link">Failure</a>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
    });
    await shell("document.querySelector('.rail-service[aria-label=Gmail]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&s.indicatorSource==='dom'&&s.unread===0));
    const gmail=webContents.getAllWebContents().find(w=>w.session===gmailSession);
    assert.ok(gmail);
    let beforeNotices=(await shell("window.voidDesktop.metrics()")).notices.length;
    await gmail.executeJavaScript("document.getElementById('inbox-label').setAttribute('aria-label','Inbox, 5 unread')");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&s.indicatorSource==='dom'&&s.unread===5));
    assert.equal((await shell("window.voidDesktop.metrics()")).notices.length,beforeNotices+1);
    await gmail.executeJavaScript("document.title='Inbox (7) - Gmail'");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&s.indicatorSource==='title'&&s.unread===7));
    assert.equal((await shell("window.voidDesktop.metrics()")).notices.length,beforeNotices+1,'Changing indicator source is not a new event');
    await gmail.executeJavaScript("document.getElementById('blocked-link').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&s.blocked));
    assert.equal(new URL(gmail.getURL()).hostname,'mail.google.com');
    await until(async()=>await shell("!!document.querySelector('.blocked-notice')"));
    const diagnostics=await shell("window.voidDesktop.diagnostics()");
    assert.ok(diagnostics.loaded.some(s=>s.service==='Gmail'&&s.blocked));
    assert.ok(!JSON.stringify(diagnostics).includes('Личное')&&!JSON.stringify(diagnostics).includes('https://'));
    // Simulate renderer termination of this offline fixture, then retry from the actual toolbar.
    gmail.forcefullyCrashRenderer();
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&s.error));
    await until(async()=>await shell("!!document.querySelector('.live-error button')"));
    await shell("document.querySelector('.live-error button').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='Gmail'&&!s.error&&s.indicatorSource==='dom'&&s.unread===0));
    // Real Inbox is searchable and opens the corresponding isolated profile.
    await shell("document.querySelector('[data-nav=Inbox]').click()");
    await shell("document.querySelector('[aria-label=\"Режим Inbox\"] button:first-child').click()");
    await until(async()=>await shell("!!document.querySelector('.activity-inbox-row')"));
    await capture('11-activity-inbox');
    await shell("document.querySelector('[data-nav=Pulse]').click()");
    await shell("Array.from(document.querySelectorAll('.page-actions button')).find(b=>b.textContent.includes('Очистить')).click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).notices.length===0);
    // Corrupt local settings; renderer must fall back individually and keep opening.
    await shell("localStorage.setItem('void-workspace-directory-v2','{}');localStorage.setItem('void-spaces','{}');localStorage.setItem('void-service-visibility','[null,3]');localStorage.setItem('void-pinned-sessions','[null]');localStorage.setItem('void-accent','123');localStorage.setItem('void-recent-services','\"broken\"')");
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('.shell')&&Array.from(document.querySelectorAll('.spaces button')).some(b=>b.textContent.trim()==='Личное')"));
    assert.ok(await shell("document.querySelector('.shell').style.getPropertyValue('--accent').startsWith('#')"));
    // Copy service visibility only into a new opaque profile; no browser cookies,
    // pins, recent entries or loaded pages are cloned.
    await shell("document.querySelector('[data-nav=Catalog]').click()");
    await until(async()=>await shell("!!document.querySelector('[aria-label=\"Пространство для сервисов\"]')"));
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Пространство для сервисов\"]');el.value='Личное';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Пространство для сервисов\"]').value==='Личное'"));
    await shell("(()=>{const el=document.querySelector('[aria-label=\"Показывать сервис Spotify\"]');if(el.getAttribute('aria-pressed')==='true')el.click()})()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Показывать сервис Spotify\"]').getAttribute('aria-pressed')==='false'"));
    await openSpaceSettings();
    await capture('18-workspace-directory');
    await shell("document.querySelector('[aria-label=\"Копировать Личное\"]').click()");
    await until(async()=>await shell("document.querySelector('#space-name')?.value==='Личное (копия)'"));
    await capture('19-copy-workspace');
    await submitWorkspace();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=\"Личное (копия)\"]')"));
    await until(async()=>await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2')).some(r=>r.label==='Личное (копия)')"));
    const copyId=await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2')).find(r=>r.label==='Личное (копия)').id");
    assert.ok(copyId.startsWith('ws-')&&copyId!=='Личное');
    assert.equal((await session.fromPartition(sessionKey('VK',copyId)).cookies.get({name:'void-fixture-profile'})).length,0);
    assert.ok(!(await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.space===copyId));
    assert.ok(await shell("!JSON.parse(localStorage.getItem('void-pinned-sessions')||'[]').some(r=>r.space==="+JSON.stringify(copyId)+")&&!JSON.parse(localStorage.getItem('void-recent-services')||'[]').some(r=>r.space==="+JSON.stringify(copyId)+")"));
    await shell("document.querySelector('[data-nav=Catalog]').click()");
    await until(async()=>await shell("document.querySelector('[aria-label=\"Пространство для сервисов\"]').value==="+JSON.stringify(copyId)));
    assert.equal(await shell("document.querySelector('[aria-label=\"Показывать сервис Spotify\"]').getAttribute('aria-pressed')"),'false');
    await openSpaceSettings();
    await shell("document.querySelector('[aria-label=\"Поднять Личное (копия)\"]').click()");
    await until(async()=>await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2'))[1].id==="+JSON.stringify(copyId)));
    await shell("document.querySelector('[aria-label=\"Показывать Личное (копия)\"]').click()");
    await until(async()=>await shell("!document.querySelector('.spaces [aria-label=\"Личное (копия)\"]')"));
    await shell("document.querySelector('#settings-panel-spaces .section-title button').click()");
    await until(async()=>await shell("!!document.querySelector('.workspace-dialog')"));
    await typeWorkspaceName('Учёба');
    await until(async()=>await shell("!document.querySelector('.workspace-dialog button[type=submit]').disabled"));
    await submitWorkspace();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=Учёба]')"));
    await until(async()=>await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2')).some(r=>r.label==='Учёба')"));
    const schoolId=await shell("JSON.parse(localStorage.getItem('void-workspace-directory-v2')).find(r=>r.label==='Учёба').id");
    assert.ok(schoolId.startsWith('ws-')&&schoolId!==copyId);
    await win.webContents.reload();
    await until(async()=>await shell("!!document.querySelector('.spaces [aria-label=Учёба]')&&!document.querySelector('.spaces [aria-label=\"Личное (копия)\"]')").catch(()=>false));
    await openSpaceSettings();
    win.setSize(900,600);await wait(300);
    assert.ok(await shell("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"),'Workspace directory fits minimum desktop window');
    await capture('20-compact-workspaces');
    win.setSize(1360,900);
    // Browser mode without native bridge, no third-party service loaded.
    const narrow=new BrowserWindow({width:430,height:760,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
    await narrow.loadFile(join(__dirname,'../dist/index.html'));
    await wait(500);
    assert.ok(await narrow.webContents.executeJavaScript("document.querySelector('.shell').scrollWidth<=document.querySelector('.shell').clientWidth+2"),'No horizontal overflow in narrow browser');
    await capture('06-narrow-browser',narrow);
    assert.ok(await narrow.webContents.executeJavaScript("(()=>{const r=document.querySelector('.rail').getBoundingClientRect(),m=document.querySelector('main').getBoundingClientRect(),s=document.querySelector('.workspace-picker');return r.top>=m.bottom&&r.right<=innerWidth&&getComputedStyle(s).display!=='none'&&document.querySelector('.rail-scroll').scrollWidth>document.querySelector('.rail-scroll').clientWidth})()"),'Small Frost layout has accessible workspace selector and horizontally scrollable dock');
    await narrow.webContents.executeJavaScript("document.querySelector('.mobile-menu').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("document.querySelector('.sidebar').classList.contains('mobile-open')"));
    await narrow.webContents.executeJavaScript("document.querySelector('.mobile-close').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!document.querySelector('.sidebar').classList.contains('mobile-open')"));
    await narrow.webContents.executeJavaScript("(()=>{const x=document.querySelector('.workspace-picker');x.value='Личное';x.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=>await narrow.webContents.executeJavaScript("document.querySelector('.workspace-picker').value==='Личное'&&!!document.querySelector('.workspace-focus-toggle')"));
    await narrow.webContents.executeJavaScript("(()=>{const b=document.querySelector('.workspace-focus-toggle');if(b.getAttribute('aria-pressed')!=='true')b.click()})()");
    await until(async()=>await narrow.webContents.executeJavaScript("document.querySelector('.shell').classList.contains('workspace-expanded')"));
    assert.ok(await narrow.webContents.executeJavaScript("(()=>{const r=document.querySelector('main').getBoundingClientRect(),b=document.querySelector('.workspace-focus-toggle').getBoundingClientRect();return r.width>=innerWidth-12&&r.bottom>=innerHeight-12&&b.x>=0&&b.right<=innerWidth})()"),'Narrow expanded workspace retains a visible exit');
    await capture('24-focus-mobile',narrow);
    await narrow.webContents.executeJavaScript("document.querySelector('.workspace-focus-toggle').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!document.querySelector('.shell').classList.contains('workspace-expanded')"));


    await narrow.webContents.executeJavaScript("document.querySelector('.quick-toolbar').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!!document.querySelector('.launcher')"));
    assert.ok(await narrow.webContents.executeJavaScript("(()=>{const r=document.querySelector('.launcher').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),'Launcher fits narrow browser');
    await capture('16-narrow-launcher',narrow);
    await narrow.webContents.executeJavaScript("(()=>{const el=document.querySelector('.launcher-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Настройки');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await until(async()=>await narrow.webContents.executeJavaScript("document.querySelectorAll('.launcher-result').length===1"));
    await narrow.webContents.executeJavaScript("document.querySelector('.launcher-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
    await until(async()=>await narrow.webContents.executeJavaScript("!!document.querySelector('[data-settings-tab=appearance]')&&!document.querySelector('.launcher')"));
    await narrow.webContents.executeJavaScript("document.querySelector('[data-settings-tab=startup]').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!document.querySelector('#settings-panel-startup')?.hidden"));
    assert.ok(await narrow.webContents.executeJavaScript("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"));
    await narrow.webContents.executeJavaScript("document.querySelector('[data-settings-tab=spaces]').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!document.querySelector('#settings-panel-spaces')?.hidden"));
    assert.ok(await narrow.webContents.executeJavaScript("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+2"),'Workspace directory fits narrow browser');
    await narrow.webContents.executeJavaScript("document.querySelector('#settings-panel-spaces .section-title button').click()");
    await until(async()=>await narrow.webContents.executeJavaScript("!!document.querySelector('.workspace-dialog')"));
    assert.ok(await narrow.webContents.executeJavaScript("(()=>{const r=document.querySelector('.workspace-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),'Workspace dialog fits narrow browser');
    narrow.destroy();
    console.log('Electron smoke passed: automatic/manual workspace focus, persistence, full native bounds and compact exit, Frost shell geometry, non-overlapping native service, theme switching and compact dock, workspace rename preserves cookies and native session, config-only cloning, reordering and stable IDs, collapsible navigation, workspace picker, categorized settings, quick launcher from native page, keyboard selection, startup restore, overlay hotkey choice, local CLI PTY fixtures (Linux), overlay lifecycle, nine isolated services, title updates, unknown states, navigation/sorting, settings persistence, pinned sessions, history navigation, catalog isolation, DOM fallback, source baselines, diagnostics, recovery, real Inbox, corrupt settings and compact layout.');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
});
