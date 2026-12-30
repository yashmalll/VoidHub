import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {ArrowUpRight,Inbox,Search,X} from 'lucide-react';
import {PageTitle,Segmented,ServiceIcon} from './ui';
import type {ServiceName,ServiceState,SessionRef} from './desktop';
import {communication} from './data';
export type InboxRow=SessionRef&{state?:ServiceState};
const statusLabel=(state?:ServiceState)=>{
  if(!state)return 'Не открыт';
  if(state.error)return 'Ошибка';
  switch(state.indicatorStatus){
    case 'known':return state.indicatorSource==='dom'?'Метка Inbox':'Заголовок';
    case 'loading':return 'Загрузка';
    case 'unavailable':return 'Вход / недоступно';
    case 'error':return 'Ошибка';
    default:return 'Не распознано';
  }
};
export function ActivityInbox({rows,onOpen,searchFocus,headerAction,spaceLabel}:{rows:InboxRow[];spaceLabel:(id:string)=>string;onOpen:(r:SessionRef)=>void;searchFocus:number;headerAction?:ReactNode}){
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('Все');
  useEffect(()=>{if(searchFocus)document.getElementById('search')?.focus()},[searchFocus]);
  const shown=useMemo(()=>rows.filter(r=>communication.includes(r.service)&&(filter==='Все'||filter==='Известные'&&r.state?.unread!=null||filter==='С активностью'&&(r.state?.unread??0)>0)&&[r.service,spaceLabel(r.space)].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>(b.state?.unread??-1)-(a.state?.unread??-1)||a.service.localeCompare(b.service)||spaceLabel(a.space).localeCompare(spaceLabel(b.space))),[rows,filter,query,spaceLabel]);
  return <>
    <PageTitle title="Unified Inbox" description="Активность сервисов без текста переписок." actions={headerAction}/>
    <div className="inbox-tools"><div className="search-main"><Search size={16}/><input id="search" aria-label="Поиск по сервисам" placeholder="Поиск сервиса или пространства" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="icon-button" title="Очистить поиск" onClick={()=>setQuery('')}><X size={15}/></button>}</div><Segmented label="Фильтр индикаторов" options={['Все','Известные','С активностью']} value={filter} onChange={setFilter}/></div>
    <div className="panel activity-inbox"><div className="activity-inbox-head"><span>Сервис / пространство</span><span>Индикатор</span><span>Источник / состояние</span><span/></div>
      {shown.map(row=><button key={JSON.stringify([row.service,row.space])} className="activity-inbox-row" onClick={()=>onOpen(row)}><span className="service-name"><ServiceIcon service={row.service}/><span>{row.service}<small>{spaceLabel(row.space)}</small></span></span><strong className={'numeric '+(row.state?.unread==null?'unknown-indicator':'')}>{row.state?.unread??'—'}</strong><span className="indicator-meta">{statusLabel(row.state)}{row.state?.indicatorChecked&&row.state.indicatorStatus==='known'?<small>Проверено {new Date(row.state.indicatorChecked).toLocaleTimeString('ru-RU', {hour:'2-digit',minute:'2-digit',hour12:false})}</small>:null}</span><ArrowUpRight size={16}/></button>)}
      {!shown.length&&<div className="empty"><Inbox size={24}/><strong>Нет подходящих сессий</strong><small>Откройте веб-сервис или измените фильтр.</small></div>}
    </div>
    <p className="hint">Числа могут означать письма, диалоги или упоминания; неизвестный индикатор обозначен «—». Неоткрытые страницы не получают события.</p>
  </>
}
