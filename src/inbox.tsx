import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {ArrowLeft,Check,Inbox,Search,Send,Star,X} from 'lucide-react';
import {PageTitle,Segmented,ServiceIcon} from './ui';
import type {Message} from './data';
import type {ServiceName} from './desktop';

export function InboxView({messages,service,unreadOnly=false,onUpdate,onNotify,desktopMode=false,searchFocus=0,openWeb,headerAction,spaceLabel}:{spaceLabel:(id:string)=>string;messages:Message[];service?:ServiceName;unreadOnly?:boolean;onUpdate:(fn:(old:Message[])=>Message[])=>void;onNotify:(text:string)=>void;desktopMode?:boolean;searchFocus?:number;openWeb?:()=>void;headerAction?:ReactNode}){
  const [filter,setFilter]=useState(unreadOnly?'Непрочитанные':'Все');
  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('По времени');
  const [selected,setSelected]=useState<number|null>(null);
  const [reply,setReply]=useState('');
  useEffect(()=>{if(searchFocus)document.getElementById('search')?.focus()},[searchFocus]);
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if(e.key==='Escape')setSelected(null)};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[]);
  const scoped=useMemo(()=>messages.filter(m=>!service||m.service===service),[messages,service]);
  const list=useMemo(()=>scoped.filter(m=>(filter==='Все'||filter==='Непрочитанные'&&m.unread||filter==='Избранные'&&m.star)&&[m.sender,m.subject,m.body,m.service,spaceLabel(m.space)].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='Непрочитанные первыми'?Number(b.unread)-Number(a.unread)||a.id-b.id:a.id-b.id),[scoped,filter,query,sort,spaceLabel]);
  const current=scoped.find(m=>m.id===selected);
  const toggle=(id:number,field:'star'|'unread')=>onUpdate(old=>old.map(m=>m.id===id?{...m,[field]:!m[field]}:m));
  const open=(m:Message)=>{setSelected(m.id);setReply('');onUpdate(old=>old.map(x=>x.id===m.id?{...x,unread:false}:x))};
  return <>
    <PageTitle title={service||'Unified Inbox'} description={desktopMode?'Демонстрационные сообщения. Реальная переписка открывается в сервисах.':'Демонстрационная лента входящих.'} actions={<>{headerAction}{openWeb&&<button className="primary" onClick={openWeb}>Открыть веб-версию</button>}<button className="secondary" onClick={()=>{onUpdate(old=>old.map(m=>scoped.some(x=>x.id===m.id)?{...m,unread:false}:m));onNotify('Демо-сообщения отмечены прочитанными')}}><Check size={16}/> Прочитать все</button></>}/>
    <div className="inbox-tools"><div className="search-main"><Search size={16}/><input id="search" aria-label="Поиск по сообщениям" placeholder="Поиск по сообщениям" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="icon-button" title="Очистить поиск" onClick={()=>setQuery('')}><X size={15}/></button>}</div><Segmented label="Фильтр сообщений" options={['Все','Непрочитанные','Избранные']} value={filter} onChange={setFilter}/><select aria-label="Сортировка" value={sort} onChange={e=>setSort(e.target.value)}><option>По времени</option><option>Непрочитанные первыми</option></select></div>
    <div className={'inbox-split panel '+(current?'reading':'')}>
      <div className="message-list" aria-label="Сообщения"><div className="list-heading"><span>{list.length} из {scoped.length}</span><span>{scoped.filter(m=>m.unread).length} непрочитанных</span></div>
        {list.map(m=><div key={m.id} className={'message-row '+(m.unread?'unread ':'')+(current?.id===m.id?'selected':'')}>
          <button className="message-open" onClick={()=>open(m)} aria-label={m.sender+': '+m.subject} aria-current={current?.id===m.id?'true':undefined}><ServiceIcon service={m.service}/><span className="message-text"><span className="sender">{m.sender}</span><span className="subject">{m.subject}</span><span className="preview">{m.body}</span></span><time>{m.time}</time></button>
          <div className="message-actions"><button className={'icon-button '+(m.star?'starred':'')} title={m.star?'Убрать из избранного':'В избранное'} onClick={()=>toggle(m.id,'star')}><Star size={15} fill={m.star?'currentColor':'none'}/></button><button className="icon-button" title={m.unread?'Отметить прочитанным':'Отметить непрочитанным'} onClick={()=>toggle(m.id,'unread')}>{m.unread?<i className="dot"/>:<Check size={15}/>}</button></div>
        </div>)}
        {!list.length&&<div className="empty"><Inbox size={24}/><strong>Нет сообщений</strong><small>Измените фильтр или запрос.</small></div>}
      </div>
      <article className="reading-pane">
        {current?<><div className="reading-toolbar"><button className="icon-button" title="Назад к списку" onClick={()=>setSelected(null)}><ArrowLeft size={17}/></button><span>{current.service}</span><div className="spacer"/><button className={'icon-button '+(current.star?'starred':'')} title="Избранное" onClick={()=>toggle(current.id,'star')}><Star size={17} fill={current.star?'currentColor':'none'}/></button><button className="icon-button" title="Изменить статус прочтения" onClick={()=>toggle(current.id,'unread')}><Check size={17}/></button></div><div className="reading-content"><h2>{current.subject}</h2><div className="sender-line"><ServiceIcon service={current.service}/><div><strong>{current.sender}</strong><small>{spaceLabel(current.space)} · {current.time}</small></div></div><p>{current.body}</p></div><form className="reply" onSubmit={e=>{e.preventDefault();if(!reply.trim())return;setReply('');onNotify('Демо-ответ: ничего не отправлено')}}><textarea aria-label="Демонстрационный ответ" placeholder="Написать демо-ответ…" value={reply} onChange={e=>setReply(e.target.value)}/><div className="row"><small>Ничего не отправляется в реальный сервис.</small><button className="primary" disabled={!reply.trim()} type="submit">Ответить <Send size={14}/></button></div></form></>:<div className="empty"><Inbox size={24}/><strong>Выберите сообщение</strong><small>Текст появится здесь.</small></div>}
      </article>
    </div>
  </>
}
