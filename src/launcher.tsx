import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Search,ArrowRight,X,Command,Pin} from 'lucide-react';

export type LaunchEntry={id:string;title:string;subtitle:string;keywords?:string;icon:ReactNode;detail?:string;pinned?:boolean;run:()=>void};
const normalize=(text:string)=>text.toLocaleLowerCase('ru').replace(/ё/g,'е');
export function filterEntries(entries:LaunchEntry[],query:string){
  const words=normalize(query.trim()).split(/\s+/).filter(Boolean);
  return entries.filter(entry=>{
    const text=normalize(entry.title+' '+entry.subtitle+' '+(entry.keywords??''));
    return words.every(word=>text.includes(word));
  }).slice(0,100);
}
export function QuickLauncher({entries,onClose}:{entries:LaunchEntry[];onClose:()=>void}){
  const [query,setQuery]=useState(''),[selected,setSelected]=useState<string|null>(null);
  const selectedRef=useRef<string|null>(null);
  const select=(id:string|null)=>{selectedRef.current=id;setSelected(id);};
  const input=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null),close=useRef<HTMLButtonElement>(null);
  const previous=useRef<HTMLElement|null>(null);
  const results=useMemo(()=>filterEntries(entries,query),[entries,query]);
  const active=Math.max(0,results.findIndex(entry=>entry.id===selected));
  const chosen=results[active];
  useEffect(()=>{
    previous.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    input.current?.focus();
    return()=>{const el=previous.current;if(el?.isConnected&&el!==document.body)el.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const el=list.current?.querySelector('[aria-selected=true]') as HTMLElement|null;
    el?.scrollIntoView({block:'nearest'});
  },[active,query]);
  const move=(delta:number)=>{
    if(!results.length)return;
    const current=Math.max(0,results.findIndex(entry=>entry.id===selectedRef.current));
    const next=(current+delta+results.length)%results.length;select(results[next].id);
  };
  const pick=(entry:LaunchEntry)=>{onClose();entry.run();};
  return <div className="modal-backdrop launcher-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className="modal launcher" role="dialog" aria-modal="true" aria-label="Быстрый переход" onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}
      else if(e.key==='ArrowDown'){e.preventDefault();move(1);input.current?.focus();}
      else if(e.key==='ArrowUp'){e.preventDefault();move(-1);input.current?.focus();}
      else if(e.key==='Enter'&&e.target===input.current&&chosen&&!e.nativeEvent.isComposing){e.preventDefault();pick(results.find(entry=>entry.id===selectedRef.current)??chosen);}
      else if(e.key==='Tab'){e.preventDefault();if(document.activeElement===input.current)close.current?.focus();else input.current?.focus();}
    }}>
      <div className="launcher-search"><Search size={20}/><input ref={input} role="combobox" aria-label="Поиск сервисов и пространств" aria-controls="launcher-results" aria-expanded="true" aria-activedescendant={chosen?'launch-option-'+active:undefined} autoComplete="off" placeholder="Сервис, пространство, раздел…" value={query} onChange={e=>{setQuery(e.target.value);select(null);}}/><button ref={close} className="icon-button" aria-label="Закрыть быстрый переход" onClick={onClose}><X size={18}/></button></div>
      <div className="launcher-list" id="launcher-results" role="listbox" aria-label="Результаты поиска" ref={list}>
        {results.map((entry,i)=><button type="button" className={'launcher-result '+(i===active?'selected':'')} id={'launch-option-'+i} key={entry.id} tabIndex={-1} role="option" aria-selected={i===active} onMouseMove={()=>select(entry.id)} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(entry)}>
          <span className="launch-icon">{entry.icon}</span><span className="launch-text"><strong>{entry.title}</strong><small>{entry.subtitle}</small></span>{entry.pinned&&<Pin className="launch-pin" size={14}/>}<span className="launch-detail">{entry.detail??''}</span><ArrowRight size={15}/></button>)}
        {!results.length&&<div className="empty small-empty">Ничего не найдено. Проверьте название или видимость ярлыка.</div>}
      </div>
      <div className="launcher-footer"><span><Command size={13}/> Быстрый переход · {results.length}{results.length===100?'+':''}</span><span><kbd>↑ ↓</kbd> выбор <kbd>Enter</kbd> открыть <kbd>Esc</kbd> закрыть</span></div>
    </section>
  </div>
}
