import {useEffect,useRef,useState,memo} from 'react';
import {Terminal as Xterm} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';
import {FolderOpen,Play,Square,Terminal,RefreshCw,ShieldCheck} from 'lucide-react';
import {desktop,type AgentId,type AgentStatus} from './desktop';
import {PageTitle} from './ui';
import '@xterm/xterm/css/xterm.css';

const names={codex:'Codex',agy:'Antigravity'};
const empty=(agent:AgentId):AgentStatus=>({agent,cwd:null,binarySelected:false,installed:false,ptyAvailable:false,running:false,stopping:false,id:null,exitCode:null});
function AgentPane({agent,visible,onState}:{agent:AgentId;visible:boolean;onState:(s:AgentStatus)=>void}){
  const [status,setStatus]=useState<AgentStatus>(empty(agent)),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const host=useRef<HTMLDivElement>(null),terminal=useRef<Xterm|null>(null),fit=useRef<FitAddon|null>(null),id=useRef<number|null>(null);
  const onStateRef=useRef(onState);onStateRef.current=onState;
  const update=(s:AgentStatus)=>{setStatus(s);onStateRef.current(s);id.current=s.id;};
  const resize=()=>{
    const el=host.current,t=terminal.current;
    if(!el||!t||!el.clientWidth||!el.clientHeight)return;
    fit.current?.fit();
    if(id.current!==null)void desktop?.agentResize(agent,id.current,t.cols,t.rows).catch(()=>{});
  };
  useEffect(()=>{
    const api=desktop,el=host.current;
    if(!api||!el)return;
    const t=new Xterm({cursorBlink:false,fontFamily:'JetBrains Mono, Consolas, monospace',fontSize:13,lineHeight:1.15,
      scrollback:2500,allowTransparency:false,theme:{background:'#121217',foreground:'#e4e3eb',cursor:'#b1a3e4',selectionBackground:'#524872',
      black:'#282830',red:'#e39a9e',green:'#98d3ad',yellow:'#e1c38b',blue:'#8faee2',magenta:'#c7a8e8',cyan:'#8ed1dc',white:'#e4e3eb'}});
    const f=new FitAddon();t.loadAddon(f);t.open(el);terminal.current=t;fit.current=f;
    let disposed=false,frame=0;
    const sub=api.onAgentEvent(event=>{
      if(disposed||event.agent!==agent)return;
      if(event.type==='state'){update(event);return;}
      if(id.current!==event.id){void api.agentAck(agent,event.id).catch(()=>{});return;}
      t.write(event.data,()=>{if(!disposed)void api.agentAck(agent,event.id).catch(()=>{});});
    });
    const data=t.onData(input=>{const running=id.current;if(running!==null){
      // Paste can be large; bound each IPC message instead of truncating input.
      for(let i=0;i<input.length;i+=65536)void api.agentWrite(agent,running,input.slice(i,i+65536)).catch(e=>{if(!disposed)setError(String(e.message||e));});
    }});
    const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(resize)});observer.observe(el);
    api.agentStatus().then(rows=>{if(!disposed){const s=rows.find(x=>x.agent===agent);if(s)update(s);setReady(true);}}).catch(e=>{if(!disposed)setError(String(e.message||e))});
    t.writeln('Выберите рабочую папку и запустите '+names[agent]+'.');
    return()=>{disposed=true;sub();data.dispose();observer.disconnect();cancelAnimationFrame(frame);t.dispose();terminal.current=null;fit.current=null;};
  },[agent]);
  useEffect(()=>{if(visible){const frame=requestAnimationFrame(resize);return()=>cancelAnimationFrame(frame)}},[visible]);
  const run=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
  const refresh=()=>run(async()=>{const s=(await desktop!.agentStatus()).find(x=>x.agent===agent);if(s)update(s);setReady(true)});
  const selectBinary=()=>run(async()=>update(await desktop!.agentSelectBinary(agent)));
  const select=()=>run(async()=>update(await desktop!.agentSelect(agent)));
  const start=()=>run(async()=>{
    const t=terminal.current;if(!t)return;resize();t.reset();
    const s=await desktop!.agentStart(agent,t.cols,t.rows);update(s);t.focus();
  });
  const stop=()=>run(async()=>{if(status.id!==null&&window.confirm('Завершить текущую CLI-сессию? Работа агента может прерваться.'))await desktop!.agentStop(agent,status.id);});
  return <section className="agent-pane" hidden={!visible} aria-label={names[agent]}>
    <div className="panel agent-controls">
      <div className="agent-info"><Terminal size={19}/><div><strong>{names[agent]} <code>{agent}</code></strong><small>{!ready?'Проверка локального CLI…':!status.ptyAvailable?'PTY недоступен':status.installed?(status.binarySelected?'CLI выбран вручную':'CLI найден'):'CLI не найден в PATH'}{status.exitCode!==null?' · Код выхода '+status.exitCode:''}</small></div></div>
      <button className="icon-button" title="Проверить CLI" aria-label="Проверить CLI" disabled={busy} onClick={refresh}><RefreshCw size={17}/></button>
      <div className="agent-directory"><FolderOpen size={16}/><span title={status.cwd??undefined}>{status.cwd??'Рабочая папка не выбрана'}</span><button className="secondary" disabled={busy||status.id!==null||!ready} onClick={select}>Выбрать папку</button></div>
      {status.id!==null?<button className="secondary" disabled={busy||status.stopping||!status.running} onClick={stop}><Square size={14}/> {status.stopping?'Завершение…':'Остановить'}</button>:<button className="primary" disabled={busy||!ready||!status.ptyAvailable||!status.installed||!status.cwd} onClick={start}><Play size={15}/> Запустить</button>}
    </div>
    {!status.installed&&ready&&<p className="hint">Установите {names[agent]} отдельно по <button className="text-button" onClick={()=>void desktop?.agentDocs(agent).catch(()=>setError("Не удалось открыть браузер"))}>официальной инструкции</button>, затем перезапустите приложение или <button className="text-button" disabled={busy} onClick={selectBinary}>выберите файл CLI</button>. Windows: нужен нативный .exe, не .cmd.</p>}
    {error&&<p className="live-error" role="alert">{error}</p>}
    <div className="terminal-frame panel"><div className="terminal-caption"><span><i className={'status-dot '+(status.running?'online':'')}/>{status.running?'Сессия работает':'Терминал готов'}</span><span>{agent} · локально</span></div><div className="terminal-surface" ref={host}/></div>
    <p className="hint agent-foot"><ShieldCheck size={14}/> Команды выполняются от вашего пользователя в выбранной папке. Разрешения и вход управляются самим CLI. Void Hub не записывает вывод; переключение раздела не завершает процесс.</p>
  </section>
}
function AgentsPage({visible}:{visible:boolean}){
  const [agent,setAgent]=useState<AgentId>('codex'),[visited,setVisited]=useState<AgentId[]>(['codex']),[statuses,setStatuses]=useState<Partial<Record<AgentId,AgentStatus>>>({});
  if(!desktop)return <><PageTitle title="CLI-агенты" description="Локальные инструменты разработки"/><div className="panel empty"><Terminal size={24}/><strong>Терминалы доступны в Electron</strong><small>В веб-прототипе CLI не запускаются.</small></div></>;
  return <div className="agents-page">
    <PageTitle title="CLI-агенты" description="Codex и Antigravity в одном локальном рабочем пространстве."/>
    <div className="agent-tabs" role="group" aria-label="CLI-агент">{(['codex','agy'] as const).map(x=><button key={x} className={x===agent?'active':''} aria-pressed={x===agent} onClick={()=>{setAgent(x);setVisited(old=>old.includes(x)?old:[...old,x])}}><Terminal size={16}/>{names[x]}<code>{x}</code>{statuses[x]?.running&&<i className="status-dot online"/>}</button>)}</div>
    {visited.map(x=><AgentPane key={x} agent={x} visible={visible&&agent===x} onState={s=>setStatuses(old=>({...old,[x]:s}))}/>)}
  </div>
}

export default memo(AgentsPage);
