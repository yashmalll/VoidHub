'use strict';
// Run separately after build. No real service or account is contacted.
const {app, BrowserWindow, session} = require('electron');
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
    const key = sessionKey('Telegram','Smoke test');
    const testSession=session.fromPartition(key);
    testSession.protocol.handle('https', () => new Response('<html><body>Offline test page</body></html>',{headers:{'Content-Type':'text/html'}}));
    const viewResult=await win.webContents.executeJavaScript("(async()=>{const api=window.voidDesktop;await api.open('Telegram','Smoke test',{x:330,y:80,width:600,height:400});const active=(await api.metrics()).loaded;await api.hide('Telegram','Smoke test');const hidden=(await api.metrics()).loaded;const unloaded=await api.unload('Telegram','Smoke test');return {active,hidden,unloaded,remaining:(await api.metrics()).loaded.length}})()");
    assert.equal(viewResult.active[0].state,'Active');
    assert.equal(viewResult.hidden[0].state,'Background');
    assert.equal(viewResult.unloaded,true);
    assert.equal(viewResult.remaining,0);
    console.log('Electron smoke test passed: shell, IPC, isolated view, hide/unload and metrics.');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
});
