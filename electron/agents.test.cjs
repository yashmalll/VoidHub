'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {dimensions,resolveExecutable,selectedExecutable,createAgents}=require('./agents.cjs');
const {overlayBounds,validOverlayKey,OVERLAY_KEYS}=require('./overlay.cjs');
test('CLI validates fixed commands and terminal geometry',()=>{
  assert.deepEqual(dimensions(80,24),{cols:80,rows:24});
  for(const size of [[1,24],[80,251],[NaN,24],[501,24]])assert.throws(()=>dimensions(...size));
  assert.throws(()=>resolveExecutable('sh'));
});
test('Executable discovery is absolute and never uses working directory entries',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'void-agent-discovery-'));
  try{
    const exe=path.join(root,process.platform==='win32'?'agy.exe':'agy');
    fs.writeFileSync(exe,'fixture',{mode:0o700});
    assert.equal(resolveExecutable('agy',{PATH:'.'},process.platform,root),null);
    assert.equal(resolveExecutable('agy',{PATH:root},process.platform,root),exe);
    assert.equal(resolveExecutable('codex',{PATH:root},process.platform,root),null);
    assert.equal(selectedExecutable('agy',exe),true);assert.equal(selectedExecutable('codex',exe),false);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('CLI session requires explicit folder, isolates IDs and acknowledges terminal output',async()=>{
  const events=[],spawned=[];
  const backend={spawn:(cmd,args,opts)=>{
    const fake={cmd,args,opts,writes:[],paused:false,killed:false,onData(fn){this.data=fn},onExit(fn){this.exit=fn},
      pause(){this.paused=true},resume(){this.paused=false},write(data){this.writes.push(data)},resize(c,r){this.size=[c,r]},kill(){this.killed=true;this.exit({exitCode:0})}};
    spawned.push(fake);return fake;
  }};
  const manager=createAgents({emit:event=>events.push(event),chooseDirectory:async()=>os.tmpdir(),loadPty:()=>backend,resolve:agent=>'/fixture/'+agent});
  assert.equal(manager.runningCount(),0);
  assert.throws(()=>manager.start('codex',80,24),/папку/);
  await manager.select('codex');
  const first=manager.start('codex',80,24);assert.equal(first.running,true);assert.equal(spawned[0].cmd,'/fixture/codex');assert.deepEqual(spawned[0].args,[]);assert.equal(spawned[0].opts.cwd,os.tmpdir());
  assert.throws(()=>manager.start('codex',80,24));
  await manager.select('agy');const second=manager.start('agy',80,24);
  assert.notEqual(first.id,second.id);assert.equal(manager.runningCount(),2);
  assert.equal(manager.write('codex',second.id,'wrong'),false);
  assert.equal(manager.write('codex',first.id,'input'),true);assert.deepEqual(spawned[0].writes,['input']);
  assert.throws(()=>manager.write('codex',first.id,'a'.repeat(65537)));
  manager.resize('agy',second.id,100,30);assert.deepEqual(spawned[1].size,[100,30]);
  spawned[0].data('x'.repeat(70000));assert.equal(spawned[0].paused,true);
  assert.equal(events.at(-1).data.length,65536);
  assert.equal(manager.ack('codex',second.id),false);
  assert.equal(manager.ack('codex',first.id),true);assert.equal(events.at(-1).data.length,4464);
  manager.ack('codex',first.id);assert.equal(spawned[0].paused,false);
  assert.equal(manager.stop('codex',first.id),true);assert.equal(manager.runningCount(),1);
  assert.equal(spawned[0].killed,true);manager.closeAll();assert.equal(spawned[1].killed,true);
});
test('missing native backend keeps hub usable and reports unavailable CLI',()=>{
  const m=createAgents({emit:()=>{},chooseDirectory:async()=>null,resolve:()=>null,loadPty:()=>{throw new Error('ABI')}});
  assert.ok(m.status().every(s=>!s.ptyAvailable&&!s.installed));
  assert.throws(()=>m.start('agy',80,24),/PTY/);
});
test('overlay fits work area and preserves monitor offsets',()=>{
  assert.deepEqual(overlayBounds({x:1920,y:30,width:1920,height:1050}),{x:2320,y:175,width:1120,height:760});
  assert.deepEqual(overlayBounds({x:-800,y:0,width:800,height:500}),{x:-800,y:0,width:800,height:500});
});

test('overlay shortcut is limited to the supported combinations',()=>{assert.equal(OVERLAY_KEYS.length,3);for(const key of OVERLAY_KEYS)assert.equal(validOverlayKey(key),true);assert.equal(validOverlayKey('Alt+F4'),false);assert.equal(validOverlayKey(null),false);});
