'use strict';
// Local PTYs for two fixed, explicitly launched executables. No shell, API keys,
// transcript persistence, command arguments, or access from service WebContents.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const AGENTS=Object.freeze(['codex','agy']);
const isAgent=value=>AGENTS.includes(value);
const requireAgent=value=>{if(!isAgent(value))throw new Error('Неизвестный CLI');return value;};
function dimensions(cols,rows){
  if(!Number.isInteger(cols)||!Number.isInteger(rows)||cols<2||cols>500||rows<2||rows>250)throw new Error('Неверный размер терминала');
  return {cols,rows};
}
function isExecutable(file,platform=process.platform){
  if(typeof file!=='string'||!path.isAbsolute(file))return false;
  try{return fs.statSync(file).isFile()&&(fs.accessSync(file,platform==='win32'?fs.constants.F_OK:fs.constants.X_OK),true);}catch{return false;}
}
function selectedExecutable(agent,file,platform=process.platform){
  requireAgent(agent);
  if(!isExecutable(file,platform))return false;
  const name=path.basename(file).toLowerCase();
  return platform==='win32'?name===agent+'.exe'||name.startsWith(agent+'-')&&name.endsWith('.exe'):name===agent||name.startsWith(agent+'-');
}
function resolveExecutable(agent,env=process.env,platform=process.platform,home=os.homedir()){
  requireAgent(agent);
  const win=platform==='win32';
  const locations=[...(env.PATH||env.Path||'').split(path.delimiter),
    path.join(home,'.local','bin'),path.join(home,'.agy','bin'),
    ...(win&&env.LOCALAPPDATA?[path.join(env.LOCALAPPDATA,'agy','bin')]:[])];
  const filename=agent+(win?'.exe':'');
  for(const directory of locations){
    if(!path.isAbsolute(directory))continue; // never search the selected repository
    const candidate=path.join(directory,filename);
    if(isExecutable(candidate,platform))return candidate;
  }
  return null;
}
function createAgents({emit,chooseDirectory,chooseBinary=async()=>null,loadPty=()=>require('node-pty'),resolve=resolveExecutable}){
  let backend=null,checked=false,nextId=0;
  const states=new Map(AGENTS.map(agent=>[agent,{agent,cwd:null,binary:null,entry:null,exitCode:null}]));
  const stateFor=agent=>states.get(requireAgent(agent));
  const getBackend=()=>{if(!checked){checked=true;try{backend=loadPty()}catch{backend=null}}return backend;};
  const binaryFor=s=>s.binary?selectedExecutable(s.agent,s.binary)?s.binary:null:resolve(s.agent);
  const snapshot=s=>({agent:s.agent,cwd:s.cwd,binarySelected:!!s.binary,installed:!!binaryFor(s),ptyAvailable:!!getBackend(),running:!!s.entry&&!s.entry.exited,stopping:!!s.entry?.stopping,id:s.entry?.id??null,exitCode:s.exitCode});
  const sendState=s=>emit({type:'state',...snapshot(s)});
  const current=(s,e)=>s.entry===e;
  function flush(s,e){
    if(!current(s,e)||e.awaiting)return;
    clearTimeout(e.timer);e.timer=null;
    if(e.buffer.length){
      const data=e.buffer.slice(0,65536);e.buffer=e.buffer.slice(data.length);
      e.awaiting=true;try{e.pty.pause()}catch{}
      emit({type:'data',agent:s.agent,id:e.id,data});
    }else if(e.exited){
      s.entry=null;s.exitCode=e.exitCode;sendState(s);
    }else{try{e.pty.resume()}catch{}}
  }
  const status=()=>AGENTS.map(agent=>snapshot(stateFor(agent)));
  async function select(agent){
    const s=stateFor(agent);
    if(s.entry||s.selecting)throw new Error('Сначала завершите текущую сессию');
    s.selecting=true;
    try{
      const selected=await chooseDirectory(s.cwd);
      if(selected&&path.isAbsolute(selected)&&fs.statSync(selected).isDirectory())s.cwd=selected;
      return snapshot(s);
    }finally{s.selecting=false;}
  }
  async function selectBinary(agent){
    const s=stateFor(agent);
    if(s.entry||s.selecting)throw new Error('Сначала завершите текущую сессию');
    s.selecting=true;
    try{
      const selected=await chooseBinary(agent,s.binary);
      if(selected&&!selectedExecutable(agent,selected))throw new Error('Выберите исполняемый файл '+agent+(process.platform==='win32'?'.exe':''));
      if(selected)s.binary=selected;
      return snapshot(s);
    }finally{s.selecting=false;}
  }
  function start(agent,cols,rows){
    const s=stateFor(agent),size=dimensions(cols,rows);
    if(s.entry||s.selecting)throw new Error('Эта сессия уже запущена');
    const pty=getBackend(),binary=binaryFor(s);
    if(!pty)throw new Error('PTY недоступен. Установите зависимости сборки node-pty.');
    if(!binary)throw new Error('CLI не найден в PATH. Установите его отдельно или выберите исполняемый файл.');
    if(!s.cwd||!fs.statSync(s.cwd).isDirectory())throw new Error('Выберите рабочую папку');
    const env={...process.env,TERM:'xterm-256color',COLORTERM:'truecolor'};
    // Never let environment flags reinterpret Electron as a Node subprocess.
    delete env.ELECTRON_RUN_AS_NODE;
    const processPty=pty.spawn(binary,[],{name:'xterm-256color',cwd:s.cwd,env,...size});
    const e={id:++nextId,pty:processPty,buffer:'',awaiting:false,timer:null,stopping:false,exited:false,exitCode:null};
    s.entry=e;s.exitCode=null;
    processPty.onData(data=>{
      if(!current(s,e))return;
      e.buffer+=data;
      // Coalesce writes; backpressure until the renderer has rendered each chunk.
      if(e.buffer.length>=65536){try{e.pty.pause()}catch{};flush(s,e);}
      else if(!e.timer&&!e.awaiting)e.timer=setTimeout(()=>flush(s,e),16);
    });
    processPty.onExit(({exitCode})=>{if(current(s,e)){e.exited=true;e.exitCode=exitCode;flush(s,e);}});
    sendState(s);return snapshot(s);
  }
  function ack(agent,id){
    const s=stateFor(agent),e=s.entry;
    if(!e||e.id!==id||!e.awaiting)return false;
    e.awaiting=false;flush(s,e);return true;
  }
  function write(agent,id,data){
    const e=stateFor(agent).entry;
    if(typeof data!=='string'||data.length>65536)throw new Error('Слишком большой ввод');
    if(!e||e.id!==id||e.stopping||e.exited)return false;
    e.pty.write(data);return true;
  }
  function resize(agent,id,cols,rows){
    const {cols:c,rows:r}=dimensions(cols,rows),e=stateFor(agent).entry;
    if(!e||e.id!==id||e.exited)return false;
    e.pty.resize(c,r);return true;
  }
  function stop(agent,id){
    const s=stateFor(agent),e=s.entry;
    if(!e||e.id!==id||e.stopping||e.exited)return false;
    e.stopping=true;sendState(s);e.pty.kill();
    // Handle a process that ignores the normal hangup. Do not kill unrelated PIDs.
    const timer=setTimeout(()=>{if(current(s,e)&&!e.exited){try{e.pty.kill('SIGKILL')}catch{}}},3000);timer.unref?.();
    return true;
  }
  function closeAll(){
    for(const s of states.values()){
      const e=s.entry;if(!e)continue;s.entry=null;clearTimeout(e.timer);
      if(!e.exited)try{e.pty.kill()}catch{}
    }
  }
  function runningCount(){return [...states.values()].filter(s=>s.entry&&!s.entry.exited).length;}
  return {status,select,selectBinary,start,ack,write,resize,stop,closeAll,runningCount};
}
module.exports={AGENTS,isAgent,dimensions,resolveExecutable,selectedExecutable,createAgents};
