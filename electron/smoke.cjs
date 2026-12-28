'use strict';
// Run separately after build. No real service or account is contacted.
const {app, BrowserWindow, session, webContents} = require('electron');
const {mkdtempSync, rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {sessionKey} = require('./policy.cjs');
const testDir=mkdtempSync(join(tmpdir(),'void-smoke-'));
app.setPath('userData',testDir);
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
    const until = async check => { for(let i=0;i<100;i++){ if(await check())return; await wait(100); } throw new Error('Timed out waiting for fixture'); };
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
    await shell("document.querySelector('.rail-service[title^=VK]').click()");
    await until(async()=> (await shell("window.voidDesktop.metrics()")).loaded.some(s=>s.service==='VK'&&s.space==='Личное'&&s.unread===14));
    await until(async()=> await shell("Array.from(document.querySelectorAll('.rail-service')).find(x=>x.title.startsWith('VK'))?.querySelector('.counter')?.textContent==='14'"));
    assert.equal(await shell("document.querySelector('.rail-service').title.startsWith('VK')"),true);
    console.log('Electron smoke passed: six isolated services, title updates, unknown state, notifications, UI navigation/sorting and unload.');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
});
