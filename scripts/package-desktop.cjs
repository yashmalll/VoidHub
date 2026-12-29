'use strict';
// Package the installed Electron runtime for the current host platform.
// No downloading extra Chromium builds, no account/session data, no node_modules in the app.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const meta=require(path.join(root,'package.json'));
if(!['linux','win32'].includes(process.platform))throw new Error('Portable packaging currently supports Linux and Windows hosts.');
const electron=require('electron');
const runtime=path.dirname(electron);
const executable=process.platform==='win32'?'VoidHub.exe':'VoidHub';
const output=path.join(root,'release',`VoidHub-${meta.version}-${process.platform}-${process.arch}`);
assert.ok(fs.existsSync(path.join(root,'dist','index.html')),'Run npm run build first.');
if(fs.existsSync(output))throw new Error('Target already exists: '+output+'. Move or delete that release directory first.');
fs.mkdirSync(path.dirname(output),{recursive:true});
const staging=fs.mkdtempSync(path.join(path.dirname(output),'.void-package-'));
try{
  fs.cpSync(runtime,staging,{recursive:true});
  fs.renameSync(path.join(staging,path.basename(electron)),path.join(staging,executable));
  const resources=path.join(staging,'resources');
  fs.rmSync(path.join(resources,'default_app.asar'),{force:true});
  const appRoot=path.join(resources,'app');
  fs.mkdirSync(appRoot,{recursive:true});
  fs.cpSync(path.join(root,'dist'),path.join(appRoot,'dist'),{recursive:true});
  fs.mkdirSync(path.join(appRoot,'electron'));
  for(const name of ['main.cjs','preload.cjs','policy.cjs','activity.cjs','inbox-adapter.cjs','tray.png']){
    fs.copyFileSync(path.join(root,'electron',name),path.join(appRoot,'electron',name));
  }
  fs.writeFileSync(path.join(appRoot,'package.json'),JSON.stringify({
    name:meta.name,version:meta.version,main:meta.main,type:meta.type,private:true,
  },null,2)+'\n');
  fs.copyFileSync(path.join(root,'README.md'),path.join(staging,'README.md'));
  fs.cpSync(path.join(root,'docs'),path.join(staging,'docs'),{recursive:true});
  fs.renameSync(staging,output);
  console.log('Portable build: '+path.join(output,executable));
}catch(e){
  fs.rmSync(staging,{recursive:true,force:true});
  throw e;
}
