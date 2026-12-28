import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity,ArrowUpRight,Bell,Check,ChevronRight,Folder,Inbox,Layers,LayoutGrid,Menu,Minimize2,Orbit,Plus,RefreshCw,Search,Settings, X} from 'lucide-react';
import {desktop,LiveService,DesktopResources,type DesktopPreferences,type Metrics,type ServiceName} from './desktop';
import {communication,media,utilities,services,seed,urls,type Message} from './data';
import {InboxView} from './inbox';
import {CheckMark,PageTitle,Section,Segmented,ServiceIcon,Toggle} from './ui';
import './style.css';

type View='Overview'|'Inbox'|'Pulse'|'Resources'|'Settings'|ServiceName;
const ALL='Все пространства';
const navigation=[
  {id:'Overview',label:'Обзор',icon:LayoutGrid},
  {id:'Inbox',label:'Unified Inbox',icon:Inbox},
  {id:'Pulse',label:'Уведомления',icon:Bell},
  {id:'Resources',label:'Ресурсы',icon:Activity},
  {id:'Settings',label:'Настройки',icon:Settings},
] as const;
const isService=(v:View):v is ServiceName=>services.includes(v as ServiceName);
const readLocal=<T,>(key:string,initial:T):T=>{try{return JSON.parse(localStorage.getItem('void-'+key)||'null')??initial}catch{return initial}};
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
  const [spaces,setSpaces]=useSaved('spaces',['Личное','Работа']);
  const [hiddenSpaces,setHiddenSpaces]=useSaved<string[]>('hidden-spaces',[]);
  const [space,setSpace]=useSaved('space',ALL);
  const [mode,setMode]=useSaved('mode','Balanced');
  const [theme,setTheme]=useSaved('theme-style','Nebula');
  const [accent,setAccent]=useSaved('accent','#b1a3e4');
  const [radius,setRadius]=useSaved('radius',5);
  const [effects,setEffects]=useSaved('effects',true);
  const [glass,setGlass]=useSaved('liquid-glass',true);
  const [opacity,setOpacity]=useSaved('glass-opacity',82);
  const [blur,setBlur]=useSaved('glass-blur',18);
  const [density,setDensity]=useSaved('density','Compact');
  const [autoUnload,setAutoUnload]=useSaved('auto-unload',false);
  const [notifications,setNotifications]=useSaved('native-notifications',true);
  const [closeToTray,setCloseToTray]=useSaved('close-to-tray',false);
  const [metrics,setMetrics]=useState<Metrics|null>(null);
  const [menu,setMenu]=useState(false),[modal,setModal]=useState(false),[newSpace,setNewSpace]=useState('');
  const [toast,setToast]=useState(''),[searchFocus,setSearchFocus]=useState(0);
  const [live,setLive]=useState(false);
  const toastTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const realMode:DesktopPreferences['mode']=mode==='Eco'||mode==='Performance'?mode:'Balanced';
  const displaySpaces=spaces.filter(s=>!hiddenSpaces.includes(s));
  const activeSpace=space===ALL||spaces.includes(space)?space:ALL;
  const scoped=messages.filter(m=>activeSpace===ALL||m.space===activeSpace);
  const scopedSessions=(metrics?.loaded??[]).filter(s=>activeSpace===ALL||s.space===activeSpace);
  const scopedNotices=(metrics?.notices??[]).filter(n=>activeSpace===ALL||n.space===activeSpace);
  const useLive=!!desktop&&live&&isService(view);
  const count=(service:ServiceName):number|null=>{
    if(!communication.includes(service))return null;
    if(!desktop)return scoped.filter(m=>m.service===service&&m.unread).length;
    const known=scopedSessions.filter(s=>s.service===service&&s.unread!==null);
    return known.length?known.reduce((sum,s)=>sum+(s.unread??0),0):null;
  };
  const sortedCommunication=[...communication].sort((a,b)=>(count(b)??-1)-(count(a)??-1));
  const badgeText=(s:ServiceName)=>{const n=count(s);return n===null?'—':n>99?'99+':String(n)};
  const effectiveAccent=/^#[0-9a-f]{6}$/i.test(accent)?accent:'#b1a3e4';
  const rgb=effectiveAccent.slice(1).match(/../g)!.map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const accentInk=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#14131a':'#ffffff';

  useEffect(()=>{if(!desktop)return;void desktop.preferences({mode:realMode,autoUnload,notifications,closeToTray}).catch(()=>{})},[realMode,autoUnload,notifications,closeToTray]);
  useEffect(()=>{
    const api=desktop;if(!api)return;
    let active=true,busy=false;
    const tick=async()=>{if(busy)return;busy=true;try{const m=await api.metrics();if(active)setMetrics(m)}catch{if(active)setMetrics(null)}finally{busy=false}};
    void tick();const id=setInterval(tick,2000);const off=api.onServiceState(()=>{void tick()});
    return()=>{active=false;clearInterval(id);off()};
  },[]);
  useEffect(()=>()=>{if(toastTimer.current)clearTimeout(toastTimer.current)},[]);
  const notify=(text:string)=>{setToast(text);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),2500)};
  const go=(next:View,targetSpace?:string)=>{
    if(targetSpace)setSpace(targetSpace);
    else if(desktop&&isService(next)&&activeSpace===ALL)setSpace(displaySpaces[0]??spaces[0]??'Личное');
    setView(next);setLive(!!desktop&&isService(next));setMenu(false);
  };
  const chooseSpace=(next:string)=>{
    setSpace(next);setMenu(false);
    if(next===ALL&&useLive){setLive(false);setView('Overview')}
  };
  const toggleSpace=(name:string,visible:boolean)=>{
    setHiddenSpaces(old=>visible?old.filter(s=>s!==name):[...new Set([...old,name])]);
    if(!visible&&activeSpace===name){setSpace(ALL);if(useLive){setLive(false);setView('Overview')}}
  };
  const focusSearch=()=>{setView('Inbox');setLive(false);setMenu(false);setSearchFocus(n=>n+1)};
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();focusSearch()}if(e.key==='Escape'){setModal(false);setMenu(false)}};
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[]);
  const resetStyle=()=>{setTheme('Nebula');setAccent('#b1a3e4');setRadius(5);setEffects(true);setGlass(true);setOpacity(82);setBlur(18);setDensity('Compact')};
  const known=communication.map(count).filter((n):n is number=>n!==null);
  const displayTitle=isService(view)?view:navigation.find(n=>n.id===view)?.label;
  const railService=(s:ServiceName)=><button key={s} className={'rail-service '+(view===s?'active':'')} aria-label={s} title={s+(communication.includes(s)?' · индикатор '+(count(s)??'недоступен'):'')} onClick={()=>go(s)} aria-current={view===s?'page':undefined}><ServiceIcon service={s} size={20}/>{(count(s)??0)>0&&<b className="counter">{badgeText(s)}</b>}{scopedSessions.some(x=>x.service===s&&x.audible)&&<i className="playing-dot" title="Воспроизведение"/>}</button>;
  const noticeRows=(limit?:number)=><div className="panel event-list">{scopedNotices.slice(0,limit).map(n=><button className="activity-event" key={n.id} onClick={()=>go(n.service,n.space)}><ServiceIcon service={n.service}/><span><strong>{n.service}</strong><small>{n.space} · индикатор {n.count}</small></span><time>{new Date(n.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time><ChevronRight size={15}/></button>)}{scopedNotices.length===0&&<div className="empty small-empty"><Bell size={20}/><span>Изменений индикаторов пока нет.</span></div>}</div>;
  const serviceTable=(items:ServiceName[],label:string)=><Section title={label}><div className={'panel service-table '+(items.some(s=>communication.includes(s))?'':'no-indicators')}><div className="table-heading"><span>Сервис</span><span>Состояние</span>{items.some(s=>communication.includes(s))&&<span className="indicator-heading">Индикатор</span>}<span/></div>
    {items.map(s=>{const loaded=scopedSessions.filter(x=>x.service===s),n=count(s);const current=loaded.find(x=>x.state==='Active')??loaded.find(x=>x.audible)??loaded[0];return <button key={s} className="service-table-row" onClick={()=>go(s,current?.space)}><span className="service-name"><ServiceIcon service={s}/><span>{s}<small>{activeSpace===ALL&&desktop&&loaded.length?loaded.length+' сесс.':new URL(urls[s]).hostname}</small></span></span><span className={'service-state '+(current&&!current.error?'connected':'')}>{current?statusText(current):desktop?'Не открыт':'Демо'}</span>{communication.includes(s)&&<span className="numeric">{n??'—'}</span>}<ChevronRight size={16}/></button>})}</div></Section>;
  return <div className={'shell '+(glass?'glass ':'solid ')+(theme==='Monolith'?'monolith ':'nebula ')+(density==='Comfortable'?'comfortable ':'compact ')+(effects?'motion':'no-motion')} style={{'--accent':effectiveAccent,'--accent-ink':accentInk,'--radius':range(radius,0,16,5)+'px','--glass-opacity':range(opacity,45,95,82)/100,'--glass-blur':range(blur,0,30,18)+'px'} as React.CSSProperties}>
    <aside className="rail" aria-label="Сервисы">
      <button className="logo" title="Обзор" aria-label="Обзор" onClick={()=>go('Overview')}><Orbit size={24} strokeWidth={1.7}/></button>
      <div className="rail-scroll"><div className="rail-group">{sortedCommunication.map(railService)}</div><div className="rail-divider"/><div className="rail-group">{media.map(railService)}</div><div className="rail-divider"/><div className="rail-group">{utilities.map(railService)}</div></div>
      <button className="icon-button rail-settings" title="Настройки" aria-label="Настройки" onClick={()=>go('Settings')}><Settings size={19}/></button>
    </aside>
    <aside className={'sidebar '+(menu?'mobile-open':'')} aria-label="Навигация">
      <div className="brand"><div><strong>Void Hub</strong><small>Nebula / 0.4.0</small></div><button className="icon-button mobile-close" onClick={()=>setMenu(false)} aria-label="Закрыть меню"><X size={18}/></button></div>
      <button className="search-side" onClick={focusSearch}><Search size={16}/> <span>Поиск в Inbox</span><kbd>Ctrl K</kbd></button>
      <nav className="primary-nav">{navigation.map(({id,label,icon:Icon})=><button className={'nav-item '+(view===id?'active':'')} key={id} onClick={()=>go(id)} aria-current={view===id?'page':undefined}><Icon size={17} strokeWidth={1.8}/><span>{label}</span>{id==='Inbox'&&!desktop&&<b>{scoped.filter(m=>m.unread).length}</b>}{id==='Pulse'&&desktop&&scopedNotices.length>0&&<b>{scopedNotices.length}</b>}</button>)}</nav>
      <div className="nav-heading"><span>Пространства</span><button className="icon-button" title="Добавить пространство" onClick={()=>setModal(true)}><Plus size={16}/></button></div>
      <div className="spaces"><button className={'nav-item '+(activeSpace===ALL?'space-active':'')} onClick={()=>chooseSpace(ALL)}><Layers size={16}/><span>{ALL}</span></button>{displaySpaces.map(s=><button className={'nav-item '+(activeSpace===s?'space-active':'')} key={s} onClick={()=>chooseSpace(s)}><Folder size={16}/><span>{s}</span></button>)}</div>
      {displaySpaces.length===0&&<small className="sidebar-hint">Все пространства скрыты из меню.</small>}
      <button className="text-button sidebar-manage" onClick={()=>go('Settings')}>Настроить отображение <ChevronRight size={13}/></button>
      <div className="sidebar-footer"><div className="row"><i className={'status-dot '+(desktop?'online':'')}/><span>{desktop?'Локальная сессия':'Демо-режим'}</span></div><button className="status-line" onClick={()=>go('Resources')}><span>{realMode}</span><span className="numeric">{desktop&&metrics?metrics.memoryMB+' МБ':'—'}</span></button></div>
    </aside>
    {menu&&<button className="menu-scrim" aria-label="Закрыть меню" onClick={()=>setMenu(false)}/>}
    <main className={useLive?'native-main':''}>
      <header className="top"><div className="row breadcrumbs"><button className="icon-button mobile-menu" title="Меню" onClick={()=>setMenu(!menu)}><Menu size={19}/></button><span className="breadcrumb">{activeSpace}</span><ChevronRight size={14}/><strong>{displayTitle}</strong></div><div className="row top-actions"><span className="mode-label"><i className={'status-dot '+(desktop?'online':'')}/>{desktop?'Electron':'Демо'}</span><button className="icon-button" title="Уведомления" onClick={()=>go('Pulse')}><Bell size={18}/></button><button className="icon-button" title="Настройки" onClick={()=>go('Settings')}><Settings size={18}/></button>{desktop&&metrics?.trayAvailable&&<button className="icon-button" title="Свернуть в трей" onClick={()=>void desktop?.minimizeToTray().catch(()=>notify('Трей недоступен'))}><Minimize2 size={18}/></button>}</div></header>
      <div className={'content '+(useLive?'native-content':view==='Inbox'||view==='Pulse'&&!desktop||isService(view)&&communication.includes(view)?'inbox-content':'')}>
      {useLive&&isService(view)?<LiveService key={view+activeSpace} service={view} space={activeSpace===ALL?(spaces[0]??'Личное'):activeSpace} onClose={()=>go('Overview')} paused={menu||modal}/>:
      view==='Overview'?<>
        <PageTitle title="Обзор" description={activeSpace===ALL?'Сервисы во всех рабочих пространствах.':activeSpace} actions={<button className="secondary" onClick={()=>go('Resources')}><Activity size={15}/> Ресурсы</button>}/>
        <div className="overview-metrics panel"><button onClick={()=>go(desktop?'Pulse':'Inbox')}><span>{desktop?'Сумма индикаторов':'Демо-непрочитанные'}</span><strong className="numeric">{known.length?known.reduce((a,b)=>a+b,0):'—'}</strong><small>{desktop?'Не число сообщений':'В выбранном пространстве'}</small></button><button onClick={()=>go('Resources')}><span>Загруженные сессии</span><strong className="numeric">{desktop?scopedSessions.length:'—'}</strong><small>{services.length} доступных сервисов</small></button><button onClick={()=>go('Resources')}><span>Память приложения</span><strong className="numeric">{metrics?metrics.memoryMB+' МБ':'—'}</strong><small>Сумма working set</small></button></div>
        {serviceTable(sortedCommunication,'Коммуникации')}
        <div className="overview-columns">{serviceTable(media,'Музыка')}{serviceTable(utilities,'Инструменты')}</div>
        {desktop&&<Section title="Последние события" actions={<button className="text-button" onClick={()=>go('Pulse')}>Все события <ChevronRight size={14}/></button>}>{noticeRows(4)}</Section>}
      </>:
      view==='Pulse'&&desktop?<><PageTitle title="Уведомления" description="Изменения доступных индикаторов за текущий запуск."/>{noticeRows()}<p className="hint">Первое известное значение служит базой. Неизвестный индикатор не считается нулём. Текст сообщений не считывается.</p></>:
      view==='Inbox'||view==='Pulse'||isService(view)&&communication.includes(view)?<InboxView key={view+activeSpace} messages={scoped} service={isService(view)?view:undefined} unreadOnly={view==='Pulse'} onUpdate={setMessages} onNotify={notify} desktopMode={!!desktop} searchFocus={searchFocus} openWeb={desktop&&isService(view)?()=>setLive(true):undefined}/>:
      isService(view)?<><PageTitle title={view} description="Официальная веб-версия"/><div className="panel external-service"><ServiceIcon service={view} size={28}/><strong>{new URL(urls[view]).hostname}</strong><p className="hint">В браузерном режиме встроенные страницы недоступны.</p><a className="primary" href={urls[view]} target="_blank" rel="noopener noreferrer">Открыть в браузере <ArrowUpRight size={15}/></a></div></>:
      view==='Resources'?<>
        <PageTitle title="Ресурсы" description="Загруженные страницы и политика работы в фоне."/>
        {desktop?<DesktopResources/>:<div className="panel empty"><Activity size={23}/><strong>Доступно в приложении Electron</strong><small>В веб-прототипе системные метрики не имитируются.</small></div>}
        <Section title="Режим производительности"><div className="panel settings"><div className="setting"><div><strong>Профиль</strong><small>Eco: 2 минуты · Balanced: 15 минут · Performance: без таймера</small></div><Segmented label="Профиль производительности" options={['Eco','Balanced','Performance']} value={realMode} onChange={setMode}/></div><Toggle label="Автоматическая выгрузка" description="Только фоновые страницы без звука и загрузки. Черновики могут потеряться." value={autoUnload} onChange={setAutoUnload} disabled={!desktop}/></div><p className="hint">Выгруженные сессии не получают события. Профиль авторизации сохраняется.</p></Section>
      </>:
      <>
        <PageTitle title="Настройки" description="Внешний вид, пространства и поведение приложения." actions={<button className="secondary" onClick={resetStyle}><RefreshCw size={15}/> Сбросить стиль</button>}/>
        <Section title="Внешний вид"><div className="panel settings">
          <div className="setting"><div><strong>Палитра</strong><small>Графит с фиолетовым оттенком или нейтральный монохром.</small></div><Segmented options={['Nebula','Monolith']} label="Палитра" value={theme} onChange={setTheme}/></div>
          <Toggle label="Liquid Glass" description="Полупрозрачные панели, мягкое размытие фона и блики на границах." value={glass} onChange={setGlass}/>
          <div className="setting"><div><strong>Непрозрачность стекла</strong><small>{Math.round(range(opacity,45,95,82))}%</small></div><input aria-label="Непрозрачность стекла" type="range" min="45" max="95" step="1" value={range(opacity,45,95,82)} disabled={!glass} onChange={e=>setOpacity(+e.target.value)}/></div>
          <div className="setting"><div><strong>Размытие стекла</strong><small>{range(blur,0,30,18)} px</small></div><input aria-label="Размытие стекла" type="range" min="0" max="30" value={range(blur,0,30,18)} disabled={!glass} onChange={e=>setBlur(+e.target.value)}/></div>
          <div className="setting"><div><strong>Акцентный цвет</strong><small>{effectiveAccent.toUpperCase()}</small></div><div className="swatches">{['#b1a3e4','#88a9d8','#86c2ac','#df989f','#d3b891','#dedee5'].map(c=><button key={c} title={c} aria-label={'Цвет '+c} aria-pressed={effectiveAccent.toLowerCase()===c} style={{background:c}} onClick={()=>setAccent(c)}>{effectiveAccent.toLowerCase()===c&&<Check size={15}/>}</button>)}<input type="color" aria-label="Свой акцент" value={effectiveAccent} onChange={e=>setAccent(e.target.value)}/></div></div>
          <div className="setting"><div><strong>Плотность</strong><small>Высота строк списка и навигации.</small></div><Segmented options={['Compact','Comfortable']} label="Плотность интерфейса" value={density} onChange={setDensity}/></div>
          <div className="setting"><div><strong>Скругление</strong><small>{range(radius,0,16,5)} px</small></div><input aria-label="Скругление" type="range" min="0" max="16" value={range(radius,0,16,5)} onChange={e=>setRadius(+e.target.value)}/></div>
          <Toggle label="Анимации" description="Короткие переходы интерфейса, без фоновых анимаций." value={effects} onChange={setEffects}/>
        </div></Section>
        <Section title="Рабочие пространства" actions={<button className="secondary" onClick={()=>setModal(true)}><Plus size={15}/> Добавить</button>}><div className="panel settings">{spaces.map(s=><div className="setting" key={s}><div className="row"><Folder size={17}/><div><strong>{s}</strong><small>{hiddenSpaces.includes(s)?'Скрыто из навигации':'Отображается в навигации'}</small></div></div><button className="visibility-control" aria-label={'Показывать '+s} aria-pressed={!hiddenSpaces.includes(s)} onClick={()=>toggleSpace(s,hiddenSpaces.includes(s))}><CheckMark active={!hiddenSpaces.includes(s)}/> Показывать</button><button className="text-button" onClick={()=>{chooseSpace(s);go('Overview',s)}}>Открыть <ChevronRight size={14}/></button></div>)}</div><p className="hint">Скрытие не удаляет профиль, переписку и данные; «Все пространства» включает скрытые.</p></Section>
        <Section title="Приложение"><div className="panel settings"><Toggle label="Системные уведомления" description="Только рост индикатора, без текста сообщений." value={notifications} onChange={setNotifications} disabled={!desktop}/><Toggle label="Закрывать в трей" description={metrics?.trayAvailable?'Полный выход доступен в меню трея.':'Трей недоступен в текущей среде.'} value={closeToTray} onChange={setCloseToTray} disabled={!metrics?.trayAvailable}/><div className="setting"><div><strong>Демо-данные Inbox</strong><small>Не затрагивает сторонние аккаунты и реальные сессии.</small></div><button className="secondary" onClick={()=>{setMessages(seed);notify('Демо-данные восстановлены')}}>Сбросить</button></div></div></Section>
      </>}
      </div>
    </main>
    {modal&&<div className="modal-backdrop" onClick={()=>setModal(false)}><form className="modal" role="dialog" aria-modal="true" aria-label="Новое пространство" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();const n=newSpace.trim();if(!n||spaces.includes(n)||n===ALL)return;setSpaces(old=>[...old,n]);setNewSpace('');setModal(false);go('Overview',n);notify('Пространство создано')}}><h2>Новое пространство</h2><label htmlFor="space-name">Название</label><input id="space-name" placeholder="Например, Учёба" maxLength={120} value={newSpace} onChange={e=>setNewSpace(e.target.value)} autoFocus/><div className="row"><div className="spacer"/><button className="secondary" type="button" onClick={()=>setModal(false)}>Отмена</button><button className="primary" disabled={!newSpace.trim()||spaces.includes(newSpace.trim())||newSpace.trim()===ALL} type="submit">Создать</button></div></form></div>}
    {toast&&<div className="toast" role="status"><Check size={16}/>{toast}</div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>);
