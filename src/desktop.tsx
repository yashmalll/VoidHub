import {useEffect,useRef,useState} from 'react';
import {Activity,ExternalLink,Globe,House,RefreshCw,Shield,Trash2,X,Volume2,ArrowLeft,ArrowRight,Pin} from 'lucide-react';

export type ServiceName = 'Telegram'|'Gmail'|'Discord'|'WhatsApp'|'VK'|'Яндекс Почта'|'Яндекс'|'Spotify'|'Яндекс Музыка';
export type SessionRef = {service:ServiceName;space:string};
type Bounds = {x:number;y:number;width:number;height:number};
export type ServiceState = {key:string;service:ServiceName;space:string;state:'Active'|'Background';url:string;loading:boolean;error:string|null;unread:number|null;audible:boolean;pinned:boolean;canBack:boolean;canForward:boolean;indicatorSource:'none'|'title'|'dom';indicatorChecked:number|null;indicatorStatus:'known'|'unknown'|'loading'|'unavailable'|'error'|'not-applicable';blocked:boolean};
export type Notice = {id:string;service:ServiceName;space:string;count:number;at:number};
export type AgentId='codex'|'agy';
export type AgentStatus={agent:AgentId;cwd:string|null;binarySelected:boolean;installed:boolean;ptyAvailable:boolean;running:boolean;stopping:boolean;id:number|null;exitCode:number|null};
export type AgentEvent=({type:'state'}&AgentStatus)|{type:'data';agent:AgentId;id:number;data:string};
export type OverlayState={active:boolean;shortcut:boolean;key:string};
export type Metrics = {processes:number;memoryMB:number;cpu:number;loaded:ServiceState[];notices:Notice[];trayAvailable:boolean;agentProcesses:number;overlay:OverlayState};
export type DesktopPreferences = {mode:'Eco'|'Balanced'|'Performance';autoUnload:boolean;notifications:boolean;closeToTray:boolean;pinned:SessionRef[];domIndicators:boolean};
interface DesktopAPI {
  open(service:ServiceName,space:string,bounds:Bounds):Promise<ServiceState>;
  bounds(service:ServiceName,space:string,bounds:Bounds):Promise<void>;
  hide(service:ServiceName,space:string):Promise<void>;
  reload(service:ServiceName,space:string):Promise<boolean>;
  navigate(service:ServiceName,space:string,direction:'back'|'forward'):Promise<boolean>;
  home(service:ServiceName,space:string):Promise<void>;
  external(service:ServiceName):Promise<void>;
  unload(service:ServiceName,space:string):Promise<boolean>;
  unloadBackground():Promise<number>;
  preferences(value:DesktopPreferences):Promise<{trayAvailable:boolean}>;
  minimizeToTray():Promise<boolean>;
  copyDiagnostics():Promise<boolean>;
  clearNotices():Promise<number>;
  metrics():Promise<Metrics>;
  agentDocs(agent:AgentId):Promise<void>;
  agentStatus():Promise<AgentStatus[]>;
  agentSelectBinary(agent:AgentId):Promise<AgentStatus>;
  agentSelect(agent:AgentId):Promise<AgentStatus>;
  agentStart(agent:AgentId,cols:number,rows:number):Promise<AgentStatus>;
  agentWrite(agent:AgentId,id:number,data:string):Promise<boolean>;
  agentResize(agent:AgentId,id:number,cols:number,rows:number):Promise<boolean>;
  agentAck(agent:AgentId,id:number):Promise<boolean>;
  agentStop(agent:AgentId,id:number):Promise<boolean>;
  onAgentEvent(callback:(event:AgentEvent)=>void):()=>void;
  overlayToggle():Promise<OverlayState>;
  overlayShortcut(enabled:boolean,key?:string):Promise<OverlayState>;
  onQuickLauncher(callback:()=>void):()=>void;
  onServiceState(callback:(state:ServiceState)=>void):()=>void;
}
declare global { interface Window {voidDesktop?:DesktopAPI} }
export const desktop=window.voidDesktop;
export function LiveService({service,space,spaceName,onClose,paused,pinned,onPin}:{service:ServiceName;space:string;spaceName:string;onClose:()=>void;paused:boolean;pinned:boolean;onPin:()=>void}){
 const ref=useRef<HTMLDivElement>(null);
 const [state,setState]=useState<ServiceState|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!desktop||paused)return;
  const api=desktop;let disposed=false;let frame=0;let opened=false;
  setState(null);setError('');
  const bounds=()=>{const r=ref.current?.getBoundingClientRect();return r?{x:r.x,y:r.y,width:r.width,height:r.height}:null};
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const b=bounds();if(b&&opened&&!disposed)void api.bounds(service,space,b).catch(()=>{})})};
  const unsubscribe=api.onServiceState(s=>{if(!disposed&&s.service===service&&s.space===space)setState(s)});
  const observer=new ResizeObserver(update);if(ref.current)observer.observe(ref.current);
  window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
  const b=bounds();if(b)void api.open(service,space,b).then(s=>{if(!disposed){opened=true;setState(s);update()}}).catch(e=>{if(!disposed)setError(String(e.message||e))});
  return()=>{disposed=true;observer.disconnect();unsubscribe();cancelAnimationFrame(frame);window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);void api.hide(service,space).catch(()=>{})};
 },[service,space,paused,retry]);
 const action=async (fn:()=>Promise<unknown>)=>{try{setError('');await fn()}catch(e){setError(e instanceof Error?e.message:String(e))}};
 const recover=async()=>{if(!desktop)return;setError('');try{if(!await desktop.reload(service,space))setRetry(n=>n+1)}catch{setRetry(n=>n+1)}};
 const hasUnread=!['Spotify','Яндекс Музыка','Яндекс'].includes(service);
 const mediaService=service==='Spotify'||service==='Яндекс Музыка';
 const domain=(()=>{try{return new URL(state?.url||'').hostname}catch{return service}})();
 return <div className="live-service">
  <div className="live-toolbar"><div className="row"><button className="icon-button" title="Назад" aria-label="Назад" disabled={!state?.canBack} onClick={()=>desktop&&action(()=>desktop.navigate(service,space,'back'))}><ArrowLeft size={17}/></button><button className="icon-button" title="Вперёд" aria-label="Вперёд" disabled={!state?.canForward} onClick={()=>desktop&&action(()=>desktop.navigate(service,space,'forward'))}><ArrowRight size={17}/></button><Globe size={18}/><div><strong>{service}</strong><small>Изолированная сессия · {spaceName}</small></div></div>
  <div className="live-address"><Shield size={14}/><span>{domain}</span>{state?.loading&&<span className="live-loading">Загрузка…</span>}{!state?.loading&&hasUnread&&<span title={state?.indicatorSource==='dom'?'Экспериментальная метка Inbox':'Индикатор из заголовка страницы'}>{state?.unread??'—'}</span>}{state?.audible&&<Volume2 size={14} aria-label="Воспроизведение"/>}</div>
  <div className="row"><button className="icon-button" title="Главная страница сервиса" onClick={()=>desktop&&action(()=>desktop.home(service,space))}><House size={18}/></button><button className="icon-button" title="Обновить" onClick={()=>void recover()}><RefreshCw size={18}/></button><button className="icon-button" title="Открыть в системном браузере" onClick={()=>desktop&&action(()=>desktop.external(service))}><ExternalLink size={18}/></button><button className={'icon-button '+(pinned?'pinned':'')} title={pinned?'Открепить сессию':'Закрепить сессию'} aria-label="Закрепить сессию" aria-pressed={pinned} onClick={onPin}><Pin size={17} fill={pinned?'currentColor':'none'}/></button><button className="secondary" onClick={onClose}><X size={15}/> Закрыть</button></div></div>
  {(error||state?.error)&&<div className="live-error row"><span>{error||state?.error}</span><button className="secondary" onClick={()=>void recover()}>Повторить подключение</button></div>}
  {state?.blocked&&<div className="live-error blocked-notice">Переход за пределы разрешённых доменов заблокирован. Используйте контекстное меню ссылки для открытия в системном браузере.</div>}
  <div className="native-area" ref={ref}>{paused?'Веб-страница временно скрыта':'Загрузка веб-страницы…'}</div>
  <div className="live-footer"><Shield size={14}/> {mediaService?'Веб-плеер · поддержка DRM и входа зависит от сервиса.':service==='Яндекс'?'Поиск · внешняя ссылка: контекстное меню → открыть в браузере.':'Локальная изолированная сессия · разрешения ограничены.'}</div>
 </div>
}
export function DesktopResources({spaceLabel,pins,onPin,onOpen,metrics,refresh}:{spaceLabel:(id:string)=>string;pins:SessionRef[];onPin:(ref:SessionRef)=>void;onOpen:(ref:SessionRef)=>void;metrics:Metrics|null;refresh:()=>Promise<void>}){
 const isPinned=(ref:SessionRef)=>pins.some(p=>p.service===ref.service&&p.space===ref.space);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const run=async (fn:()=>Promise<unknown>)=>{setBusy(true);try{setError('');await fn();await refresh()}catch(e){setError(String(e))}finally{setBusy(false)}};
 return <section className="desktop-resources"><div className="section-title"><h2><Activity size={18}/> Реальные ресурсы Electron</h2><span className="demo"><i className="status-dot"/> Локально</span></div>
 {error&&<p className="live-error">{error}</p>}
 <div className="stats"><div className="stat"><span>Память процессов</span><strong>{metrics?metrics.memoryMB+' МБ':'—'}</strong><small>Суммарный working set, не уникальная RAM</small></div><div className="stat"><span>CPU процессов</span><strong>{metrics?metrics.cpu+'%':'—'}</strong><small>По данным Electron</small></div><div className="stat"><span>Загруженные страницы</span><strong>{metrics?.loaded.length??'—'}</strong><small>{metrics?.processes??'—'} процессов Electron · CLI: {metrics?.agentProcesses??'—'}</small></div></div>
 <div className="section-title"><h2>Загруженные сессии</h2><button className="secondary" disabled={busy||!metrics?.loaded.some(s=>s.state==='Background'&&!s.audible&&!s.loading&&!isPinned(s))} onClick={()=>desktop&&run(()=>desktop.unloadBackground())}><Trash2 size={15}/> Выгрузить свободные</button></div>
 <div className="panel">{metrics?.loaded.map(s=><div className="resource-row" key={s.key}><div><strong>{s.service}</strong><small>{spaceLabel(s.space)} · {s.audible?'Воспроизведение':s.state==='Active'?'Открыт':'Фон'}{!['Spotify','Яндекс Музыка','Яндекс'].includes(s.service)&&' · Индикатор: '+(s.unread??'—')}</small></div><div className="session-actions"><button className={'icon-button '+(isPinned(s)?'pinned':'')} title={isPinned(s)?'Открепить':'Закрепить'} aria-label={'Закрепить '+s.service+' · '+spaceLabel(s.space)} aria-pressed={isPinned(s)} onClick={()=>onPin({service:s.service,space:s.space})}><Pin size={16} fill={isPinned(s)?'currentColor':'none'}/></button><button className="secondary" onClick={()=>onOpen({service:s.service,space:s.space})}>Открыть</button><button className="secondary" disabled={busy} title="Выгрузить эту страницу (даже закреплённую)" onClick={()=>desktop&&run(()=>desktop.unload(s.service,s.space))}><Trash2 size={15}/> Выгрузить</button></div></div>)}{!metrics?.loaded.length&&<p className="empty">Откройте веб-сервис, чтобы увидеть его здесь.</p>}</div>
 <p className="hint">Закреплённые, загружающиеся и звучащие страницы защищены от таймера и массовой выгрузки. Ручная выгрузка отдельной страницы завершает WebContents, но не удаляет профиль. Новые события из выгруженного сервиса не отслеживаются.</p></section>
}
