import React,{useEffect,useRef,useState,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,ArrowUpRight,ArrowUp,ArrowDown,Bell,Check,ChevronRight,Copy,Pencil,Folder,Grid2X2,Inbox,Layers,LayoutGrid,Menu,Maximize2,Minimize2,PanelLeft,Pin,Plus,RefreshCw,Search,Settings, X,TerminalSquare,PictureInPicture2} from 'lucide-react';
import {desktop,LiveService,DesktopResources,type DesktopPreferences,type Metrics,type ServiceName,type SessionRef} from './desktop';
import {communication,media,utilities,services,seed,urls,type Message} from './data';
import {readLocal,readWorkspaceDirectory,WORKSPACE_DIRECTORY_KEY} from './storage';
import {ALL_WORKSPACES,MAX_WORKSPACES,createWorkspace,renameWorkspace,moveWorkspace,workspaceLabelError,labelForWorkspace,duplicateLabel,type Workspace} from './workspace-model.mjs';
import {ActivityInbox,type InboxRow} from './activity-inbox';
import {InboxView} from './inbox';
import {CheckMark,PageTitle,Section,Segmented,ServiceIcon,Toggle,VoidMark,ThemePicker} from './ui';
import {QuickLauncher,type LaunchEntry} from './launcher';
import './style.css';
import './frost.css';

const AgentsPage=lazy(()=>import('./agents'));
type View='Overview'|'Inbox'|'Pulse'|'Resources'|'Settings'|'Catalog'|'Agents'|ServiceName;
const ALL=ALL_WORKSPACES;
type WorkspaceDraft={kind:'create'}|{kind:'rename'|'duplicate';id:string};
const settingsTabs=[['appearance','Внешний вид'],['spaces','Пространства'],['startup','Запуск'],['overlay','Оверлей'],['app','Приложение']] as const;
const overlayKeys=[['CommandOrControl+Shift+Space','Ctrl+Shift+Space'],['CommandOrControl+Alt+Space','Ctrl+Alt+Space'],['CommandOrControl+Shift+F12','Ctrl+Shift+F12']] as const;
const navigation=[
  {id:'Overview',label:'Обзор',icon:LayoutGrid},
  {id:'Inbox',label:'Unified Inbox',icon:Inbox},
  {id:'Pulse',label:'Уведомления',icon:Bell},
  {id:'Resources',label:'Ресурсы',icon:Activity},
  {id:'Catalog',label:'Сервисы',icon:Grid2X2},
  {id:'Agents',label:'CLI-агенты',icon:TerminalSquare},
  {id:'Settings',label:'Настройки',icon:Settings},
] as const;
const isService=(v:View):v is ServiceName=>services.includes(v as ServiceName);
function useSaved<T>(key:string,initial:T){
  const [value,setValue]=useState<T>(()=>readLocal(key,initial));
  useEffect(()=>{try{localStorage.setItem('void-'+key,JSON.stringify(value))}catch{}},[key,value]);
  return [value,setValue] as const;
}
const range=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
const statusText=(s:{state:string;loading:boolean;error:string|null;audible:boolean})=>s.error?'Ошибка':s.loading?'Загрузка':s.audible?'Воспроизведение':s.state==='Active'?'Открыт':'Фон';
function App(){
  const [view,setView]=useState<View>('Overview');
  const [messages,setMessages]=useSaved<Message[]>('messages',seed);
  const [directory,setDirectory]=useState<Workspace[]>(readWorkspaceDirectory);
  const spaces=directory.map(row=>row.id);
  const hiddenSpaces=directory.filter(row=>row.hidden).map(row=>row.id);
  const spaceLabel=(id:string)=>labelForWorkspace(directory,id);
  useEffect(()=>{try{localStorage.setItem(WORKSPACE_DIRECTORY_KEY,JSON.stringify(directory))}catch{}},[directory]);
  const [space,setSpace]=useSaved('space',ALL);
  const [serviceVisibility,setServiceVisibility]=useSaved<{space:string;hidden:ServiceName[]}[]>('service-visibility',[]);
  const [recent,setRecent]=useSaved<SessionRef[]>('recent-services',[]);
  const [pins,setPins]=useSaved<SessionRef[]>('pinned-sessions',[]);
  const [catalogWorkspace,setCatalogWorkspace]=useState<string|null>(null);
  const [mode,setMode]=useSaved('mode','Balanced');
  const [theme,setTheme]=useSaved('theme-style-v2','Frost');
  const activeTheme=theme==='Monolith'||theme==='Nebula'?theme:'Frost';
  const frost=activeTheme==='Frost';
  const [accent,setAccent]=useSaved('accent','#b1a3e4');
  const [frostAccent,setFrostAccent]=useSaved('frost-accent','#d1e6ff');
  const selectedAccent=frost?frostAccent:accent;
  const setSelectedAccent=frost?setFrostAccent:setAccent;
  const [radius,setRadius]=useSaved('radius',9);
  const [sidebarCollapsed,setSidebarCollapsed]=useSaved('sidebar-collapsed',false);
  const [autoExpandWorkspace,setAutoExpandWorkspace]=useSaved('auto-expand-workspace',true);
  const [workspaceExpanded,setWorkspaceExpanded]=useSaved('workspace-expanded',false);
  const [settingsTab,setSettingsTab]=useState<string>('appearance');
  const [effects,setEffects]=useSaved('effects',true);
  const [glass,setGlass]=useSaved('liquid-glass',true);
  const [opacity,setOpacity]=useSaved('glass-opacity',82);
  const [blur,setBlur]=useSaved('glass-blur',18);
  const [density,setDensity]=useSaved('density','Compact');
  const [autoUnload,setAutoUnload]=useSaved('auto-unload',false);
  const [notifications,setNotifications]=useSaved('native-notifications',true);
  const [closeToTray,setCloseToTray]=useSaved('close-to-tray',false);
  const [domIndicators,setDomIndicators]=useSaved('dom-indicators',false);
  const [inboxMode,setInboxMode]=useSaved('inbox-mode','Активность');
  const [metrics,setMetrics]=useState<Metrics|null>(null);
  const [startupMode,setStartupMode]=useSaved('startup-mode','Обзор');
  const [lastSection,setLastSection]=useSaved('last-section','Overview');
  const [quickOpen,setQuickOpen]=useState(false);
  const [agentsVisited,setAgentsVisited]=useState(false);
  const [overlayEnabled,setOverlayEnabled]=useSaved('overlay-shortcut',false);
  const [overlayKey,setOverlayKey]=useSaved('overlay-key',String(overlayKeys[0][0]));
  const effectiveOverlay=overlayKeys.find(option=>option[0]===overlayKey)??overlayKeys[0];
  const metricsInFlight=useRef<Promise<void>|null>(null);
  const metricsMounted=useRef(true);
  const refreshMetrics=():Promise<void>=>{
    if(!desktop)return Promise.resolve();
    if(metricsInFlight.current)return metricsInFlight.current;
    const pending=desktop.metrics().then(m=>{if(metricsMounted.current)setMetrics(m)}).catch(()=>{if(metricsMounted.current)setMetrics(null)}).finally(()=>{metricsInFlight.current=null});
    metricsInFlight.current=pending;return pending;
  };
  const [menu,setMenu]=useState(false),[modal,setModal]=useState<WorkspaceDraft|null>(null),[newSpace,setNewSpace]=useState('');
  const [toast,setToast]=useState(''),[searchFocus,setSearchFocus]=useState(0);
  const [live,setLive]=useState(false);
  const toastTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const realMode:DesktopPreferences['mode']=mode==='Eco'||mode==='Performance'?mode:'Balanced';
  const displaySpaces=spaces.filter(s=>!hiddenSpaces.includes(s));
  const activeSpace=space===ALL||spaces.includes(space)?space:ALL;
  const focusWorkspace=frost&&activeSpace!==ALL&&workspaceExpanded;
  const visibleIn=(service:ServiceName,target:string)=>!(serviceVisibility.find(s=>s.space===target)?.hidden??[]).includes(service);
  const visibleService=(service:ServiceName)=>activeSpace===ALL?spaces.some(s=>visibleIn(service,s)):visibleIn(service,activeSpace);
  const catalogSpace=catalogWorkspace&&spaces.includes(catalogWorkspace)?catalogWorkspace:activeSpace===ALL?(displaySpaces[0]??spaces[0]??'Личное'):activeSpace;
  const toggleService=(service:ServiceName,target:string,visible:boolean)=>setServiceVisibility(old=>{
    const hidden=old.find(s=>s.space===target)?.hidden??[];
    return [...old.filter(s=>s.space!==target),{space:target,hidden:visible?hidden.filter(x=>x!==service):[...new Set([...hidden,service])]}];
  });
  const isPinned=(ref:SessionRef)=>pins.some(p=>p.service===ref.service&&p.space===ref.space);
  const togglePin=(ref:SessionRef)=>setPins(old=>old.some(p=>p.service===ref.service&&p.space===ref.space)?old.filter(p=>p.service!==ref.service||p.space!==ref.space):old.length>=120?old:[...old,ref]);
  const remember=(ref:SessionRef)=>setRecent(old=>[ref,...old.filter(p=>p.service!==ref.service||p.space!==ref.space)].slice(0,8));
  const scoped=messages.filter(m=>activeSpace===ALL||m.space===activeSpace);
  const scopedSessions=(metrics?.loaded??[]).filter(s=>activeSpace===ALL||s.space===activeSpace);
  const scopedNotices=(metrics?.notices??[]).filter(n=>activeSpace===ALL||n.space===activeSpace);
  const useLive=!!desktop&&live&&isService(view);
  const inboxRows:InboxRow[]=(activeSpace===ALL?spaces:[activeSpace]).flatMap(target=>communication.filter(service=>visibleIn(service,target)||scopedSessions.some(s=>s.service===service&&s.space===target)).map(service=>({service,space:target,state:scopedSessions.find(s=>s.service===service&&s.space===target)})));
  const count=(service:ServiceName):number|null=>{
    if(!communication.includes(service))return null;
    if(!desktop)return scoped.filter(m=>m.service===service&&m.unread).length;
    const known=scopedSessions.filter(s=>s.service===service&&s.unread!==null);
    return known.length?known.reduce((sum,s)=>sum+(s.unread??0),0):null;
  };
  const sortedCommunication=communication.filter(visibleService).sort((a,b)=>(count(b)??-1)-(count(a)??-1));
  const shownMedia=media.filter(visibleService),shownUtilities=utilities.filter(visibleService);
  const badgeText=(s:ServiceName)=>{const n=count(s);return n===null?'—':n>99?'99+':String(n)};
  const effectiveAccent=/^#[0-9a-f]{6}$/i.test(selectedAccent)?selectedAccent:frost?'#d1e6ff':'#b1a3e4';
  const rgb=effectiveAccent.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const accentInk=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#14131a':'#ffffff';

  useEffect(()=>{if(!desktop)return;void desktop.preferences({mode:realMode,autoUnload,notifications,closeToTray,pinned:pins,domIndicators}).catch(()=>{})},[realMode,autoUnload,notifications,closeToTray,pins,domIndicators]);
  useEffect(()=>{
    const api=desktop;if(!api)return;
    metricsMounted.current=true;
    let active=true,epoch=0,timer:ReturnType<typeof setTimeout>|undefined,eventTimer:ReturnType<typeof setTimeout>|undefined;
    const cycle=async()=>{const generation=++epoch;await refreshMetrics();if(active&&generation===epoch)timer=setTimeout(cycle,document.hidden?15000:3000)};
    const request=()=>{if(document.hidden||eventTimer)return;eventTimer=setTimeout(()=>{eventTimer=undefined;void refreshMetrics()},500)};
    const visibility=()=>{clearTimeout(timer);if(active)void cycle()};
    void cycle();const off=api.onServiceState(request);document.addEventListener('visibilitychange',visibility);
    return()=>{active=false;metricsMounted.current=false;clearTimeout(timer);clearTimeout(eventTimer);off();document.removeEventListener('visibilitychange',visibility)};
  },[]);
  useEffect(()=>{if(desktop)void desktop.overlayShortcut(overlayEnabled,effectiveOverlay[0]).then(()=>refreshMetrics()).catch(()=>{})},[overlayEnabled,effectiveOverlay[0]]);
  useEffect(()=>()=>{if(toastTimer.current)clearTimeout(toastTimer.current)},[]);
  const notify=(text:string)=>{setToast(text);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),2500)};
  const go=(next:View,targetSpace?:string)=>{
    let destination=targetSpace??activeSpace;
    if(desktop&&isService(next)&&destination===ALL)destination=displaySpaces.find(s=>visibleIn(next,s))??spaces.find(s=>visibleIn(next,s))??spaces[0]??'Личное';
    if(destination!==activeSpace)setSpace(destination);
    if(destination===ALL)setWorkspaceExpanded(false);
    else if(frost&&autoExpandWorkspace&&next==='Overview'&&targetSpace!==undefined)setWorkspaceExpanded(true);
    if(desktop&&isService(next))remember({service:next,space:destination});
    if(!isService(next))setLastSection(next);
    if(next==='Agents')setAgentsVisited(true);
    if(next==='Catalog')setCatalogWorkspace(destination===ALL?null:destination);
    setView(next);setLive(!!desktop&&isService(next));setMenu(false);setQuickOpen(false);
  };
  const chooseSpace=(next:string)=>{
    setSpace(next);setMenu(false);
    if(next===ALL)setWorkspaceExpanded(false);
    else if(frost&&autoExpandWorkspace)setWorkspaceExpanded(true);
    if(useLive&&isService(view)){if(next===ALL||!visibleIn(view,next)){setLive(false);setView('Overview');setLastSection('Overview')}else remember({service:view,space:next})}
    if(view==='Catalog')setCatalogWorkspace(next===ALL?null:next);
  };
  const toggleSpace=(name:string,visible:boolean)=>{
    setDirectory(old=>old.map(row=>row.id===name?{...row,hidden:!visible}:row));
    if(!visible&&activeSpace===name){setSpace(ALL);setWorkspaceExpanded(false);if(useLive){setLive(false);setView('Overview');setLastSection('Overview')}}
  };
  const openCreate=()=>{setNewSpace('');setModal({kind:'create'});setMenu(false)};
  const openRename=(id:string)=>{setNewSpace(spaceLabel(id));setModal({kind:'rename',id})};
  const openDuplicate=(id:string)=>{setNewSpace(duplicateLabel(directory,spaceLabel(id)));setModal({kind:'duplicate',id})};
  const draftError=modal?workspaceLabelError(newSpace,directory,modal.kind==='rename'?modal.id:undefined):null;
  const draftAtLimit=!!modal&&modal.kind!=='rename'&&directory.length>=MAX_WORKSPACES;
  const saveWorkspace=()=>{
    if(!modal||draftError||draftAtLimit)return;
    const label=newSpace.trim();
    if(modal.kind==='rename'){
      setDirectory(old=>renameWorkspace(old,modal.id,label));notify('Название пространства изменено');
    }else{
      const id='ws-'+crypto.randomUUID();
      setDirectory(old=>createWorkspace(old,id,label));
      if(modal.kind==='duplicate'){
        const sourceVisibility=serviceVisibility.find(row=>row.space===modal.id)?.hidden??[];
        setServiceVisibility(old=>[...old,{space:id,hidden:[...sourceVisibility]}]);
      }
      go('Overview',id);notify(modal.kind==='duplicate'?'Набор сервисов скопирован':'Пространство создано');
    }
    setNewSpace('');setModal(null);
  };
  const focusSearch=()=>{setView('Inbox');setLastSection('Inbox');setLive(false);setMenu(false);setQuickOpen(false);setSearchFocus(n=>n+1)};
  const openQuick=()=>{setModal(null);setMenu(false);setQuickOpen(true)};
  // Automatic external page loading is strictly opt-in, and only the single
  // last service in a still-visible workspace can be restored.
  useEffect(()=>{
    if(startupMode==='Последний раздел'&&navigation.some(item=>item.id===lastSection))go(lastSection as View);
    if(startupMode==='Последний сервис'&&desktop){
      const last=recent[0];
      if(last&&displaySpaces.includes(last.space)&&visibleIn(last.service,last.space))go(last.service,last.space);
    }
  },[]);
  useEffect(()=>desktop?.onQuickLauncher(openQuick),[]);

  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      const shortcut=(e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyK'||e.key.toLowerCase()==='k');
      if(shortcut&&e.shiftKey){e.preventDefault();if(!e.repeat)openQuick();return;}
      if(shortcut&&!e.shiftKey&&!(e.target instanceof Element&&e.target.closest('.terminal-surface'))){e.preventDefault();focusSearch();}
      if(e.key==='Escape'){setModal(null);setMenu(false);setQuickOpen(false);}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[]);
  const resetStyle=()=>{setTheme('Frost');setAccent('#b1a3e4');setFrostAccent('#d1e6ff');setRadius(9);setEffects(true);setGlass(true);setOpacity(82);setBlur(18);setDensity('Compact');setSidebarCollapsed(false);setAutoExpandWorkspace(true);setWorkspaceExpanded(false)};
  const known=sortedCommunication.map(count).filter((n):n is number=>n!==null);
  const displayTitle=isService(view)?view:navigation.find(n=>n.id===view)?.label;
  const inboxModeControl=<Segmented label="Режим Inbox" options={['Активность','Демо']} value={inboxMode==='Демо'?'Демо':'Активность'} onChange={setInboxMode}/>;
  const railService=(s:ServiceName)=><button key={s} className={'rail-service '+(view===s?'active':'')} aria-label={s} title={s+(communication.includes(s)?' · индикатор '+(count(s)??'недоступен'):'')} onClick={()=>go(s)} aria-current={view===s?'page':undefined}><ServiceIcon service={s} size={20}/>{frost&&<span className="dock-label">{s}</span>}{(count(s)??0)>0&&<b className="counter">{badgeText(s)}</b>}{scopedSessions.some(x=>x.service===s&&x.audible)&&<i className="playing-dot" title="Воспроизведение"/>}</button>;
  const noticeRows=(limit?:number)=><div className="panel event-list">{scopedNotices.slice(0,limit).map(n=><button className="activity-event" key={n.id} onClick={()=>go(n.service,n.space)}><ServiceIcon service={n.service}/><span><strong>{n.service}</strong><small>{spaceLabel(n.space)} · индикатор {n.count}</small></span><time>{new Date(n.at).toLocaleTimeString('ru-RU', {hour:'2-digit',minute:'2-digit',hour12:false})}</time><ChevronRight size={15}/></button>)}{scopedNotices.length===0&&<div className="empty small-empty"><Bell size={20}/><span>Изменений индикаторов пока нет.</span></div>}</div>;
  const serviceTable=(items:ServiceName[],label:string)=><Section title={label}><div className={'service-table service-list '+(items.some(s=>communication.includes(s))?'':'no-indicators')}>
    {items.map(s=>{const loaded=scopedSessions.filter(x=>x.service===s),n=count(s);const current=loaded.find(x=>x.state==='Active')??loaded.find(x=>x.audible)??loaded[0];return <button key={s} className="service-table-row" title={new URL(urls[s]).hostname} onClick={()=>go(s,current?.space)}><span className="service-name"><ServiceIcon service={s} size={19}/><span>{s}{activeSpace===ALL&&desktop&&loaded.length>0&&<small>{loaded.length===1&&current?spaceLabel(current.space):loaded.length+' сесс.'}</small>}</span></span><span className={'service-state '+(current&&!current.error?'connected':'')+(current?.error?' error':'')}><i className="status-dot"/>{current?statusText(current):desktop?'Не открыт':'Демо'}</span>{communication.includes(s)&&<span className={'numeric service-count '+(n===null?'unknown':'')} title={n===null?'Индикатор неизвестен':'Доступный индикатор'}>{n??'—'}</span>}<ChevronRight size={15}/></button>})}</div></Section>;
  const launcherEntries=():LaunchEntry[]=>{
    const refKey=(ref:SessionRef)=>JSON.stringify([ref.space,ref.service]);
    const aliases:Partial<Record<ServiceName,string>>={Gmail:'google mail почта гугл',Telegram:'телеграм тг',Discord:'дискорд',WhatsApp:'ватсап',VK:'вк вконтакте','Яндекс Почта':'yandex mail почта','Яндекс':'yandex поиск','Яндекс Музыка':'yandex music музыка',Spotify:'спотифай музыка'};
    const refs=displaySpaces.flatMap(target=>services.filter(service=>visibleIn(service,target)).map(service=>({space:target,service})));
    const rank=(ref:SessionRef)=>{
      const recentIndex=recent.findIndex(r=>refKey(r)===refKey(ref));
      return (isPinned(ref)?-100:0)+(recentIndex<0?20:recentIndex)+(ref.space===activeSpace?-10:0);
    };
    refs.sort((a,b)=>rank(a)-rank(b)||services.indexOf(a.service)-services.indexOf(b.service)||displaySpaces.indexOf(a.space)-displaySpaces.indexOf(b.space));
    const serviceEntry=(ref:SessionRef):LaunchEntry=>{
      const loaded=metrics?.loaded.find(x=>x.service===ref.service&&x.space===ref.space);
      return {id:'service:'+refKey(ref),title:ref.service,subtitle:spaceLabel(ref.space),keywords:aliases[ref.service],icon:<ServiceIcon service={ref.service}/>,detail:loaded?statusText(loaded):desktop?'Не открыт':'Демо',pinned:isPinned(ref),run:()=>go(ref.service,ref.space)};
    };
    const shortcuts=refs.filter(ref=>isPinned(ref)||recent.some(r=>refKey(r)===refKey(ref))).slice(0,8);
    const used=new Set(shortcuts.map(refKey));
    return [
      ...shortcuts.map(serviceEntry),
      ...navigation.map(({id,label,icon:Icon})=>({id:'page:'+id,title:label,subtitle:'Раздел приложения',keywords:id,icon:<Icon size={18}/>,run:()=>go(id)})),
      ...[ALL,...displaySpaces].map(target=>({id:'space:'+target,title:spaceLabel(target),subtitle:'Рабочее пространство',icon:<Folder size={18}/>,run:()=>go('Overview',target)})),
      ...refs.filter(ref=>!used.has(refKey(ref))).map(serviceEntry),
    ];
  };
  const workspaceButtons=<div className="spaces"><button className={'nav-item '+(activeSpace===ALL?'space-active':'')} title={ALL} aria-label={ALL} aria-pressed={activeSpace===ALL} onClick={()=>chooseSpace(ALL)}><Layers size={16}/><span>{ALL}</span></button>{displaySpaces.map(s=><button className={'nav-item '+(activeSpace===s?'space-active':'')} key={s} title={spaceLabel(s)} aria-label={spaceLabel(s)} aria-pressed={activeSpace===s} onClick={()=>chooseSpace(s)}><Folder size={16}/><span>{spaceLabel(s)}</span></button>)}</div>;
  const frostPins=pins.filter(ref=>displaySpaces.includes(ref.space)&&visibleIn(ref.service,ref.space)&&(activeSpace===ALL||activeSpace===ref.space)).slice(0,4);
  const topHeader=<header className={'top'+(frost&&(displaySpaces.length>4||activeSpace!==ALL&&!displaySpaces.includes(activeSpace))?' frost-picker-only':'')}><div className="row breadcrumbs"><button className="icon-button mobile-menu" title="Меню" onClick={()=>setMenu(!menu)}><Menu size={19}/></button><button className="icon-button sidebar-toggle" title={sidebarCollapsed?'Развернуть навигацию':'Свернуть навигацию'} aria-label={sidebarCollapsed?'Развернуть навигацию':'Свернуть навигацию'} aria-pressed={sidebarCollapsed} onClick={()=>setSidebarCollapsed(!sidebarCollapsed)}><PanelLeft size={18}/></button>{frost&&<button className="frost-brand" onClick={()=>go('Overview')} aria-label="На обзор"><span className="logo"><VoidMark size={22}/></span><span className="frost-brand-name">Void <b>Hub</b></span></button>}<select className="workspace-picker" aria-label="Рабочее пространство" value={activeSpace} onChange={e=>chooseSpace(e.target.value)}><option>{ALL}</option>{[...new Set([...displaySpaces,...(activeSpace!==ALL?[activeSpace]:[])])].map(s=><option key={s} value={s}>{spaceLabel(s)}</option>)}</select>{!frost&&<><ChevronRight size={14}/><strong>{displayTitle}</strong></>}</div>{frost&&<div className="frost-workspaces" role="group" aria-label="Пространства">{workspaceButtons}<button className="icon-button frost-add-space" title="Добавить пространство" aria-label="Добавить пространство" disabled={directory.length>=MAX_WORKSPACES} onClick={openCreate}><Plus size={17}/></button></div>}<div className="row top-actions">{frost&&activeSpace!==ALL&&<button className={'icon-button workspace-focus-toggle '+(focusWorkspace?'focus-active':'')} title={focusWorkspace?'Вернуть панели':'Развернуть пространство'} aria-label={focusWorkspace?'Вернуть панели':'Развернуть пространство'} aria-pressed={focusWorkspace} onClick={()=>{setMenu(false);setWorkspaceExpanded(!focusWorkspace)}}>{focusWorkspace?<Minimize2 size={18}/>:<Maximize2 size={18}/>}<span>{focusWorkspace?'Вернуть панели':'Развернуть'}</span></button>}<button className="icon-button quick-toolbar" title="Быстрый переход (Ctrl+Shift+K)" aria-label="Открыть быстрый переход" onClick={openQuick}><Search size={17}/>{frost&&<><span className="frost-search-label">Перейти…</span><kbd>Ctrl ⇧ K</kbd></>}</button>{(!desktop||metrics?.overlay.active)&&<span className="mode-label"><i className={'status-dot '+(desktop?'online':'')}/>{desktop?'Оверлей':'Демо'}</span>}{desktop&&<button className={'icon-button '+(metrics?.overlay.active?'pinned':'')} title={metrics?.overlay.active?'Скрыть оверлей':'Открыть поверх окон'} aria-label="Оверлей" aria-pressed={!!metrics?.overlay.active} onClick={()=>void desktop?.overlayToggle().then(()=>refreshMetrics()).catch(()=>notify('Оверлей недоступен'))}><PictureInPicture2 size={18}/></button>}<button className="icon-button extra-toolbar" title="Уведомления" onClick={()=>go('Pulse')}><Bell size={18}/></button><button className="icon-button extra-toolbar" title="Настройки" onClick={()=>go('Settings')}><Settings size={18}/></button>{desktop&&metrics?.trayAvailable&&<button className="icon-button" title="Свернуть в трей" onClick={()=>void desktop?.minimizeToTray().catch(()=>notify('Трей недоступен'))}><Minimize2 size={18}/></button>}</div></header>;
  const serviceDock=<aside className="rail" aria-label={frost?'Док сервисов':'Сервисы'}>
      {!frost&&<button className="logo" title="Обзор" aria-label="Обзор" onClick={()=>go('Overview')}><VoidMark size={24}/></button>}
      <div className="rail-scroll">{sortedCommunication.length>0&&<div className="rail-group">{sortedCommunication.map(railService)}</div>}{shownMedia.length>0&&<><div className="rail-divider"/><div className="rail-group">{shownMedia.map(railService)}</div></>}{shownUtilities.length>0&&<><div className="rail-divider"/><div className="rail-group">{shownUtilities.map(railService)}</div></>}{frost&&!services.some(visibleService)&&<button className="secondary dock-empty" onClick={()=>go('Catalog')}>Настроить сервисы</button>}</div>
      {!frost&&<button className="icon-button rail-settings" title="Настройки" aria-label="Настройки" onClick={()=>go('Settings')}><Settings size={19}/></button>}
    </aside>;
  return <div className={'shell '+(glass?'glass ':'solid ')+(activeTheme.toLowerCase()+' ')+(density==='Comfortable'?'comfortable ':'compact ')+(effects?'motion':'no-motion')+(sidebarCollapsed?' sidebar-collapsed':'')+(focusWorkspace?' workspace-expanded':'')} style={{'--accent':effectiveAccent,'--accent-ink':accentInk,'--radius':range(radius,0,16,9)+'px','--glass-opacity':range(opacity,45,95,82)/100,'--glass-blur':range(blur,0,30,18)+'px'} as React.CSSProperties}>
    {frost&&topHeader}
    {!frost&&serviceDock}
    <aside className={'sidebar '+(menu?'mobile-open':'')} aria-label="Навигация">
      <div className="brand"><div><strong>{frost?'Навигация':'Void Hub'}</strong><small>{activeTheme} · 0.12.0</small></div><button className="icon-button mobile-close" onClick={()=>setMenu(false)} aria-label="Закрыть меню"><X size={18}/></button></div>
      <button className="search-side quick-open" aria-label="Быстрый переход" title="Быстрый переход · Ctrl+Shift+K" onClick={openQuick}><Search size={16}/> <span>Перейти…</span><kbd>Ctrl ⇧ K</kbd></button>
      <nav className="primary-nav">{navigation.map(({id,label,icon:Icon})=><button className={'nav-item '+(view===id?'active':'')} key={id} title={label} aria-label={label} data-nav={id} onClick={()=>go(id)} aria-current={view===id?'page':undefined}><Icon size={17} strokeWidth={1.8}/><span>{label}</span>{id==='Inbox'&&!desktop&&<b>{scoped.filter(m=>m.unread).length}</b>}{id==='Pulse'&&desktop&&scopedNotices.length>0&&<b>{scopedNotices.length}</b>}</button>)}</nav>
      {frost?<div className="frost-pins"><div className="nav-heading"><span>Закреплённые</span><Pin size={14}/></div>{frostPins.length?frostPins.map(ref=><button className="frost-pin" key={JSON.stringify([ref.service,ref.space])} title={ref.service+' · '+spaceLabel(ref.space)} onClick={()=>go(ref.service,ref.space)}><ServiceIcon service={ref.service}/><span><strong>{ref.service}</strong><small>{spaceLabel(ref.space)}</small></span><ChevronRight size={13}/></button>):<small className="frost-pins-empty">Закрепите нужную сессию в сервисе.</small>}</div>:<div className="nav-heading"><span>Пространства</span><button className="icon-button" title="Добавить пространство" disabled={directory.length>=MAX_WORKSPACES} onClick={()=>openCreate()}><Plus size={16}/></button></div>}
      {!frost&&workspaceButtons}
      {!frost&&displaySpaces.length===0&&<small className="sidebar-hint">Все пространства скрыты из меню.</small>}
      <button className="text-button sidebar-manage" title="Настроить пространства" onClick={()=>{setSettingsTab('spaces');go('Settings')}}><span>{frost?'Управлять пространствами':'Настроить отображение'}</span> <ChevronRight size={13}/></button>
      <div className="sidebar-footer"><div className="row"><i className={'status-dot '+(desktop?'online':'')}/><span>{desktop?'Локальная сессия':'Демо-режим'}</span></div><button className="status-line" onClick={()=>go('Resources')}><span>{realMode}</span><span className="numeric">{desktop&&metrics?metrics.memoryMB+' МБ':'—'}</span></button></div>
    </aside>
    {menu&&<button className="menu-scrim" aria-label="Закрыть меню" onClick={()=>setMenu(false)}/>}
    <main className={useLive?'native-main':''}>
      {!frost&&topHeader}
      <div className={'content '+(useLive?'native-content':view==='Agents'?'agents-content':view==='Settings'?'settings-content':view==='Overview'?'overview-content':view==='Inbox'||view==='Pulse'&&!desktop||isService(view)&&communication.includes(view)?'inbox-content':'')}>
      {agentsVisited&&<div className="agents-host" hidden={view!=='Agents'}><Suspense fallback={<div className="panel empty">Загрузка терминала…</div>}><AgentsPage visible={view==='Agents'}/></Suspense></div>}
      {view==='Agents'?null:useLive&&isService(view)?<LiveService key={view+activeSpace} service={view} space={activeSpace===ALL?(spaces[0]??'Личное'):activeSpace} spaceName={spaceLabel(activeSpace===ALL?(spaces[0]??'Личное'):activeSpace)} onClose={()=>go('Overview')} paused={menu||!!modal||quickOpen} pinned={isPinned({service:view,space:activeSpace})} onPin={()=>togglePin({service:view,space:activeSpace})}/>:
      view==='Overview'?<>
        <PageTitle title="Обзор" description={(activeSpace===ALL?'Все рабочие пространства':spaceLabel(activeSpace))+' · '+services.filter(visibleService).length+' сервисов'} actions={<button className="secondary" onClick={()=>go('Catalog')}><Grid2X2 size={16}/> Каталог</button>}/>
        <div className="overview-metrics status-overview"><button title={desktop?'Сумма доступных индикаторов, не число сообщений':'Демонстрационные непрочитанные'} onClick={()=>go(desktop?'Pulse':'Inbox')}><Inbox size={17}/><span>{desktop?'Индикаторы':'Непрочитанные'}</span><strong className="numeric">{known.length?known.reduce((a,b)=>a+b,0):'—'}</strong></button><button onClick={()=>go('Resources')}><Layers size={17}/><span>Сессии</span><strong className="numeric">{desktop?scopedSessions.length:'—'}</strong></button><button title="Сумма working set процессов Electron" onClick={()=>go('Resources')}><Activity size={17}/><span>Память</span><strong className="numeric">{metrics?metrics.memoryMB+' МБ':'—'}</strong></button></div>
        {desktop&&pins.some(ref=>spaces.includes(ref.space)&&(activeSpace===ALL||activeSpace===ref.space))&&<Section title="Закреплённые сессии"><div className="recent-list pinned-list">{pins.filter(ref=>spaces.includes(ref.space)&&(activeSpace===ALL||activeSpace===ref.space)).map(ref=>{
          const state=metrics?.loaded.find(x=>x.service===ref.service&&x.space===ref.space);return <button key={JSON.stringify([ref.service,ref.space])} className="recent-entry pinned-entry" onClick={()=>go(ref.service,ref.space)}><ServiceIcon service={ref.service}/><span><strong>{ref.service}</strong><small>{spaceLabel(ref.space)} · {state?statusText(state):'Не загружен'}</small></span><Pin size={14}/></button>
        })}</div></Section>}
        {desktop&&recent.filter(r=>(activeSpace===ALL||r.space===activeSpace)&&!isPinned(r)).length>0&&<Section title="Недавние сессии" actions={<button className="text-button" onClick={()=>setRecent([])}>Очистить список</button>}><div className="recent-list">{recent.filter(r=>(activeSpace===ALL||r.space===activeSpace)&&!isPinned(r)).slice(0,4).map(r=><button key={JSON.stringify([r.service,r.space])} className="recent-entry" onClick={()=>go(r.service,r.space)}><ServiceIcon service={r.service}/><span><strong>{r.service}</strong><small>{spaceLabel(r.space)}</small></span><ChevronRight size={15}/></button>)}</div></Section>}
        <div className={'overview-workbench '+(!sortedCommunication.length&&services.some(visibleService)?'no-primary':'')}><div className="overview-primary">{sortedCommunication.length>0&&serviceTable(sortedCommunication,'Коммуникации')}{!services.some(visibleService)&&<div className="empty small-empty"><Grid2X2 size={20}/><span>Нет видимых сервисов.</span><button className="secondary" onClick={()=>go('Catalog')}>Настроить</button></div>}</div><div className="overview-secondary">{shownMedia.length>0&&serviceTable(shownMedia,'Музыка')}{shownUtilities.length>0&&serviceTable(shownUtilities,'Инструменты')}{frost&&<Section title="CLI-агенты"><button className="frost-agents-link" onClick={()=>go('Agents')}><TerminalSquare size={18}/><span><strong>Codex · Antigravity</strong><small>Локальные терминалы</small></span><ChevronRight size={15}/></button></Section>}{desktop&&<Section title="Активность" actions={<button className="text-button" onClick={()=>go('Pulse')}>Все события <ChevronRight size={13}/></button>}>{scopedNotices.length?noticeRows(4):<div className="quiet-state"><Bell size={16}/><span>Новых событий нет</span></div>}</Section>}</div></div>

      </>:
      view==='Pulse'&&desktop?<><PageTitle title="Уведомления" description="Изменения доступных индикаторов за текущий запуск." actions={<button className="secondary" disabled={!metrics?.notices.length} onClick={()=>void desktop?.clearNotices().then(()=>notify('История текущего запуска очищена'))}>Очистить все события</button>}/>{noticeRows()}<p className="hint">Первое известное значение служит базой. Неизвестный индикатор не считается нулём. Текст сообщений не считывается.</p></>:
      view==='Inbox'&&desktop?(inboxMode==='Демо'?<InboxView spaceLabel={spaceLabel} key={view+activeSpace} messages={scoped} onUpdate={setMessages} onNotify={notify} desktopMode searchFocus={searchFocus} headerAction={inboxModeControl}/>:<ActivityInbox spaceLabel={spaceLabel} rows={inboxRows} onOpen={ref=>go(ref.service,ref.space)} searchFocus={searchFocus} headerAction={inboxModeControl}/>):

      view==='Inbox'||view==='Pulse'||isService(view)&&communication.includes(view)?<InboxView spaceLabel={spaceLabel} key={view+activeSpace} messages={scoped} service={isService(view)?view:undefined} unreadOnly={view==='Pulse'} onUpdate={setMessages} onNotify={notify} desktopMode={!!desktop} searchFocus={searchFocus} openWeb={desktop&&isService(view)?()=>setLive(true):undefined}/>:
      isService(view)?<><PageTitle title={view} description="Официальная веб-версия"/><div className="panel external-service"><ServiceIcon service={view} size={28}/><strong>{new URL(urls[view]).hostname}</strong><p className="hint">В браузерном режиме встроенные страницы недоступны.</p><a className="primary" href={urls[view]} target="_blank" rel="noopener noreferrer">Открыть в браузере <ArrowUpRight size={15}/></a></div></>:
      view==='Catalog'?<>
        <PageTitle title="Сервисы" description="Настройте набор ярлыков для каждого рабочего пространства." actions={<select aria-label="Пространство для сервисов" value={catalogSpace} onChange={e=>setCatalogWorkspace(e.target.value)}>{spaces.map(s=><option key={s} value={s}>{spaceLabel(s)}</option>)}</select>}/>
        <div className="catalog-info"><span>{services.filter(s=>visibleIn(s,catalogSpace)).length} из {services.length} в навигации · {spaceLabel(catalogSpace)}</span><button className="text-button" onClick={()=>setServiceVisibility(old=>old.filter(s=>s.space!==catalogSpace))}>Показать все</button></div>
        {[[communication,'Коммуникации'],[media,'Музыка'],[utilities,'Инструменты']].map(([items,label])=><Section key={String(label)} title={String(label)}><div className="panel settings">{(items as ServiceName[]).map(s=><div key={s} className="setting catalog-row"><div className="row"><ServiceIcon service={s}/><div><strong>{s}</strong><small>{new URL(urls[s]).hostname}</small></div></div><button className="visibility-control" aria-label={'Показывать сервис '+s} aria-pressed={visibleIn(s,catalogSpace)} onClick={()=>toggleService(s,catalogSpace,!visibleIn(s,catalogSpace))}><CheckMark active={visibleIn(s,catalogSpace)}/> В навигации</button><button className="secondary" onClick={()=>go(s,catalogSpace)}>Открыть <ChevronRight size={14}/></button></div>)}</div></Section>)}
        <p className="hint">Скрытие ярлыка не удаляет данные и не закрывает браузерную сессию. События остаются доступны в Pulse и загруженные страницы в «Ресурсах».</p>
      </>:
      view==='Resources'?<>
        <PageTitle title="Ресурсы" description="Загруженные страницы и политика работы в фоне." actions={desktop?<button className="secondary" onClick={()=>void desktop?.copyDiagnostics().then(()=>notify('Диагностика скопирована')).catch(()=>notify('Не удалось скопировать диагностику'))}>Копировать диагностику</button>:undefined}/>
        {desktop?<DesktopResources spaceLabel={spaceLabel} pins={pins} metrics={metrics} refresh={refreshMetrics} onPin={togglePin} onOpen={ref=>go(ref.service,ref.space)}/>:<div className="panel empty"><Activity size={23}/><strong>Доступно в приложении Electron</strong><small>В веб-прототипе системные метрики не имитируются.</small></div>}
        <Section title="Режим производительности"><div className="panel settings"><div className="setting"><div><strong>Профиль</strong><small>Eco: 2 минуты · Balanced: 15 минут · Performance: без таймера</small></div><Segmented label="Профиль производительности" options={['Eco','Balanced','Performance']} value={realMode} onChange={setMode}/></div><Toggle label="Автоматическая выгрузка" description="Только незакреплённые фоновые страницы без звука и загрузки. Черновики могут потеряться." value={autoUnload} onChange={setAutoUnload} disabled={!desktop}/></div><p className="hint">Выгруженные сессии не получают события. Профиль авторизации сохраняется.</p></Section>
      </>:
      <>
        <PageTitle title="Настройки" description="Персонализация и управление приложением" actions={settingsTab==='appearance'?<button className="secondary" onClick={resetStyle}><RefreshCw size={15}/> Сбросить стиль</button>:undefined}/>
        <div className="settings-tabs" role="tablist" aria-label="Категории настроек">{settingsTabs.map(([key,label])=><button key={key} type="button" role="tab" id={'settings-tab-'+key} aria-controls={'settings-panel-'+key} aria-selected={settingsTab===key} tabIndex={settingsTab===key?0:-1} data-settings-tab={key} onClick={()=>setSettingsTab(key)} onKeyDown={e=>{const index=settingsTabs.findIndex(tab=>tab[0]===key);const offset=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(offset){e.preventDefault();const next=settingsTabs[(index+offset+settingsTabs.length)%settingsTabs.length][0];setSettingsTab(next);document.getElementById('settings-tab-'+next)?.focus();}}}>{label}</button>)}</div>
        <div className="settings-group" role="tabpanel" id="settings-panel-appearance" aria-labelledby="settings-tab-appearance" hidden={settingsTab!=='appearance'}>
        <Section title="Стиль и компоновка"><ThemePicker value={activeTheme} onChange={value=>{setTheme(value);if(value!=='Frost')setWorkspaceExpanded(false)}}/></Section>
        <Section title="Материал и цвет"><div className="panel settings">
          <Toggle label="Liquid Glass" description="Полупрозрачные панели навигации и диалогов. Веб-страницы и терминалы остаются непрозрачными." value={glass} onChange={setGlass}/>
          <div className="setting"><div><strong>Непрозрачность стекла</strong><small>{Math.round(range(opacity,45,95,82))}%</small></div><input aria-label="Непрозрачность стекла" type="range" min="45" max="95" step="1" value={range(opacity,45,95,82)} style={{'--range-progress':((range(opacity,45,95,82)-45)/50*100)+'%'} as React.CSSProperties} disabled={!glass} onChange={e=>setOpacity(+e.target.value)}/></div>
          <div className="setting"><div><strong>Размытие стекла</strong><small>{range(blur,0,30,18)} px</small></div><input aria-label="Размытие стекла" type="range" min="0" max="30" value={range(blur,0,30,18)} style={{'--range-progress':(range(blur,0,30,18)/30*100)+'%'} as React.CSSProperties} disabled={!glass} onChange={e=>setBlur(+e.target.value)}/></div>
          <div className="setting"><div><strong>Акцентный цвет</strong><small>{effectiveAccent.toUpperCase()}</small></div><div className="swatches">{['#d1e6ff','#b1a3e4','#88a9d8','#86c2ac','#df989f','#d3b891','#dedee5'].map(c=><button key={c} title={c} aria-label={'Цвет '+c} aria-pressed={effectiveAccent.toLowerCase()===c} style={{background:c}} onClick={()=>setSelectedAccent(c)}>{effectiveAccent.toLowerCase()===c&&<Check size={15}/>}</button>)}<label className="custom-swatch" title="Свой акцент"><input type="color" aria-label="Свой акцент" value={effectiveAccent} onChange={e=>setSelectedAccent(e.target.value)}/><Plus size={14} style={{color:accentInk}}/></label></div></div>
          </div></Section>
        <Section title="Компоновка"><div className="panel settings"><Toggle label="Разворачивать пространство" description="При выборе отдельного пространства в Frost скрывать боковую панель и док. Верхняя кнопка возвращает панели." value={autoExpandWorkspace} onChange={v=>{setAutoExpandWorkspace(v);if(!v)setWorkspaceExpanded(false)}} disabled={!frost}/><Toggle label="Компактная навигация" description="Показывать иконки вместо длинных названий разделов." value={sidebarCollapsed} onChange={setSidebarCollapsed}/><div className="setting"><div><strong>Плотность</strong><small>Высота строк списка и навигации.</small></div><Segmented options={['Компактная','Свободная']} label="Плотность интерфейса" value={density==='Comfortable'?'Свободная':'Компактная'} onChange={v=>setDensity(v==='Свободная'?'Comfortable':'Compact')}/></div>
          <div className="setting"><div><strong>Скругление</strong><small>{range(radius,0,16,9)} px</small></div><input aria-label="Скругление" type="range" min="0" max="16" value={range(radius,0,16,9)} style={{'--range-progress':(range(radius,0,16,9)/16*100)+'%'} as React.CSSProperties} onChange={e=>setRadius(+e.target.value)}/></div>
          <Toggle label="Анимации" description="Короткие переходы интерфейса, без фоновых анимаций." value={effects} onChange={setEffects}/>
        </div></Section>
        </div><div className="settings-group" role="tabpanel" id="settings-panel-spaces" aria-labelledby="settings-tab-spaces" hidden={settingsTab!=='spaces'}>
        <Section title="Рабочие пространства" actions={<button className="secondary" disabled={directory.length>=MAX_WORKSPACES} onClick={openCreate}><Plus size={15}/> Добавить</button>}>
          <div className="panel settings workspace-directory">{directory.map((row,index)=>{
            const label=row.label,visibleCount=services.filter(service=>visibleIn(service,row.id)).length;
            return <div className="setting workspace-row" key={row.id} data-workspace-id={row.id}>
              <div className="row workspace-identity"><span className="workspace-icon"><Folder size={18}/></span><div><strong>{label}</strong><small>{visibleCount} из {services.length} сервисов · {row.hidden?'Скрыто':'В навигации'}</small></div></div>
              <button className="visibility-control" aria-label={'Показывать '+label} aria-pressed={!row.hidden} onClick={()=>toggleSpace(row.id,row.hidden)}><CheckMark active={!row.hidden}/> Показывать</button>
              <div className="workspace-actions"><button className="icon-button" title="Выше" aria-label={'Поднять '+label} disabled={index===0} onClick={()=>setDirectory(old=>moveWorkspace(old,row.id,-1))}><ArrowUp size={16}/></button><button className="icon-button" title="Ниже" aria-label={'Опустить '+label} disabled={index===directory.length-1} onClick={()=>setDirectory(old=>moveWorkspace(old,row.id,1))}><ArrowDown size={16}/></button><button className="icon-button" title="Переименовать" aria-label={'Переименовать '+label} onClick={()=>openRename(row.id)}><Pencil size={16}/></button><button className="icon-button" title="Копировать только набор сервисов" aria-label={'Копировать '+label} disabled={directory.length>=MAX_WORKSPACES} onClick={()=>openDuplicate(row.id)}><Copy size={16}/></button><button className="text-button" title={'Открыть '+label} onClick={()=>go('Overview',row.id)}>Открыть <ChevronRight size={14}/></button></div>
            </div>;
          })}</div>
          <p className="hint">Переименование и порядок не меняют профиль. Скрытые пространства входят в общий обзор. Копирование переносит только набор ярлыков, без авторизации и истории. <button className="text-button" onClick={()=>go('Catalog')}>Настроить сервисы <ChevronRight size={14}/></button></p>
        </Section>
        </div><div className="settings-group" role="tabpanel" id="settings-panel-startup" aria-labelledby="settings-tab-startup" hidden={settingsTab!=='startup'}>
        <Section title="Запуск и навигация"><div className="panel settings"><div className="setting startup-setting"><div><strong>Стартовый экран</strong><small>По умолчанию открывается обзор и не загружаются сайты.</small></div><Segmented label="Стартовый экран" options={['Обзор','Последний раздел','Последний сервис']} value={['Обзор','Последний раздел','Последний сервис'].includes(startupMode)?startupMode:'Обзор'} onChange={setStartupMode}/></div><p className="setting settings-hint">«Последний сервис» автоматически открывает только один последний видимый сайт в прежнем пространстве. CLI никогда не запускаются автоматически.</p><div className="setting"><div><strong>Быстрый переход</strong><small>Сервисы, разделы и видимые пространства.</small></div><button className="secondary" onClick={openQuick}><Search size={15}/> Ctrl+Shift+K</button></div><div className="setting"><div><strong>Поиск в Inbox</strong><small>Не затрагивает ввод в CLI-терминале.</small></div><button className="secondary" onClick={focusSearch}>Ctrl+K</button></div></div></Section>
        </div><div className="settings-group" role="tabpanel" id="settings-panel-overlay" aria-labelledby="settings-tab-overlay" hidden={settingsTab!=='overlay'}>
        <Section title="Оверлей"><div className="panel settings"><Toggle label="Глобальная клавиша оверлея" description={overlayEnabled?(metrics?.overlay.shortcut&&metrics.overlay.key===effectiveOverlay[0]?effectiveOverlay[1]+' · активна':'Регистрация недоступна или сочетание занято; выберите другую клавишу.'):'Вызвать или скрыть окно поверх других приложений.'} value={overlayEnabled} onChange={setOverlayEnabled} disabled={!desktop}/><div className="setting"><div><strong>Сочетание оверлея</strong><small>Выберите свободное сочетание клавиш.</small></div><select aria-label="Сочетание оверлея" disabled={!desktop} value={effectiveOverlay[0]} onChange={e=>setOverlayKey(e.target.value)}>{overlayKeys.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div><div className="setting"><div><strong>Открыть поверх окон</strong><small>Без внедрения в игры. Wayland и эксклюзивный fullscreen могут ограничивать оверлей.</small></div><button className="secondary" disabled={!desktop} onClick={()=>void desktop?.overlayToggle().then(()=>refreshMetrics()).catch(()=>notify('Оверлей недоступен'))}><PictureInPicture2 size={15}/> Оверлей</button></div></div></Section>
        </div><div className="settings-group" role="tabpanel" id="settings-panel-app" aria-labelledby="settings-tab-app" hidden={settingsTab!=='app'}>
        <Section title="Приложение"><div className="panel settings"><Toggle label="Экспериментальные индикаторы DOM" description="Только числовая подпись ссылки Inbox для Gmail и Яндекс Почты, без текста сообщений. Выключено по умолчанию." value={domIndicators} onChange={setDomIndicators} disabled={!desktop}/><Toggle label="Системные уведомления" description="Только рост индикатора, без текста сообщений." value={notifications} onChange={setNotifications} disabled={!desktop}/><Toggle label="Закрывать в трей" description={metrics?.trayAvailable?'Полный выход доступен в меню трея.':'Трей недоступен в текущей среде.'} value={closeToTray} onChange={setCloseToTray} disabled={!metrics?.trayAvailable}/><div className="setting"><div><strong>Демо-данные Inbox</strong><small>Не затрагивает сторонние аккаунты и реальные сессии.</small></div><button className="secondary" onClick={()=>{setMessages(seed);notify('Демо-данные восстановлены')}}>Сбросить</button></div></div></Section>
        </div>
      </>}
      </div>
    </main>
    {frost&&serviceDock}
    {quickOpen&&<QuickLauncher entries={launcherEntries()} onClose={()=>setQuickOpen(false)}/>}
    {modal&&<div className="modal-backdrop" onClick={()=>setModal(null)}><form className="modal workspace-dialog" role="dialog" aria-modal="true" aria-label={modal.kind==='rename'?'Переименовать пространство':modal.kind==='duplicate'?'Копировать набор сервисов':'Новое пространство'} onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();saveWorkspace()}}>
      <h2>{modal.kind==='rename'?'Переименовать пространство':modal.kind==='duplicate'?'Копировать набор сервисов':'Новое пространство'}</h2>
      <p className="hint">{modal.kind==='rename'?'Авторизация, закрепления и история останутся в прежней сессии.':modal.kind==='duplicate'?'Новый изолированный профиль. Будут скопированы только настройки видимых сервисов.':'Независимый профиль для нового набора аккаунтов.'}</p>
      <label htmlFor="space-name">Название</label><input id="space-name" placeholder="Например, Учёба" maxLength={120} value={newSpace} onChange={e=>setNewSpace(e.target.value)} aria-invalid={!!newSpace.trim()&&!!draftError} autoFocus/>
      {newSpace.trim()&&draftError&&<small role="alert" className="workspace-error">{draftError}</small>}
      {draftAtLimit&&<small role="alert" className="workspace-error">Достигнут лимит пространств.</small>}
      <div className="row"><div className="spacer"/><button className="secondary" type="button" onClick={()=>setModal(null)}>Отмена</button><button className="primary" disabled={!!draftError||draftAtLimit} type="submit">{modal.kind==='rename'?'Сохранить':modal.kind==='duplicate'?'Копировать':'Создать'}</button></div>
    </form></div>}

    {toast&&<div className="toast" role="status"><Check size={16}/>{toast}</div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
