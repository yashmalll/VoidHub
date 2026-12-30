import type {ReactNode,CSSProperties} from 'react';
import {Check,Gamepad2,Mail,Send,Music2} from 'lucide-react';
import type {ServiceName} from './desktop';

const colors:Record<ServiceName,string>={Telegram:'#73b9eb',Gmail:'#e69b9c',Discord:'#afa6f0',WhatsApp:'#83cba3',VK:'#82aef0','Яндекс Почта':'#e5bf83','Яндекс':'#e69b9c',Spotify:'#76d096','Яндекс Музыка':'#e4be6e'};
export function VoidMark({size=24}:{size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.8 5.2h4.5l4.3 10.1 3.9-10.1H21l-6.7 14.1h-3.5L3.8 5.2Z" fill="currentColor"/><circle cx="20" cy="18.8" r="1.7" fill="currentColor"/></svg>;
}
function ServiceGlyph({service,size}:{service:ServiceName;size:number}){
  const stroke={size,strokeWidth:1.75};
  switch(service){
    case 'Telegram':return <Send {...stroke}/>;
    case 'Gmail':return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 19V6l9 7 9-7v13M3 6l9 7 9-7"/></svg>;
    case 'Discord':return <Gamepad2 {...stroke}/>;
    case 'WhatsApp':return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 11.6a8.6 8.6 0 0 1-12 7.9L4 21l1.5-4.4a8.6 8.6 0 1 1 15-5Z"/><path d="m8.3 8 .8-.9 1.8 2.4-.9 1.1c.6 1.4 1.8 2.5 3.2 3.1l1-.9 2.5 1.7-.8.9c-.8.9-2.8.6-5.3-1.6C8.4 11.8 7.4 9 8.3 8Z"/></svg>;
    case 'VK':return <span className="service-monogram" style={{fontSize:size*.68}}>VK</span>;
    case 'Яндекс Почта':return <Mail {...stroke}/>;
    case 'Яндекс':return <span className="service-monogram yandex-mark" style={{fontSize:size*.96}}>Я</span>;
    case 'Spotify':return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M6.4 9.2c4.2-1.2 8.1-.6 11.1 1.3M7.3 12.6c3.3-.9 6.7-.4 9.3 1M8.2 15.7c2.6-.6 4.9-.3 7 1"/></svg>;
    case 'Яндекс Музыка':return <Music2 {...stroke}/>;
  }
}
export function ServiceIcon({service,size=18}:{service:ServiceName;size?:number}){
  return <span className="service-icon" aria-hidden="true" style={{'--service-color':colors[service],color:colors[service]} as CSSProperties}><ServiceGlyph service={service} size={size}/></span>;
}
export function ThemePicker({value,onChange}:{value:string;onChange:(value:string)=>void}){
  return <div className="theme-picker" role="group" aria-label="Палитра">{(['Frost','Nebula','Monolith'] as const).map(theme=><button type="button" className={'theme-option '+(value===theme?'selected':'')} key={theme} aria-pressed={value===theme} onClick={()=>onChange(theme)}><div className={'theme-sample '+theme.toLowerCase()} aria-hidden="true"><div className="sample-nav"><i/><i/><i/></div><div className="sample-content"><b/><span/><span/><span/></div>{theme==='Frost'&&<><div className="sample-top"/><div className="sample-dock"><i/><i/><i/><i/></div></>}</div><div className="theme-label"><span><strong>{theme}</strong><small>{theme==='Frost'?'Стекло, пространства сверху и док снизу':theme==='Nebula'?'Графитовая боковая панель':'Нейтральная боковая панель'}</small></span>{value===theme&&<Check size={17}/>}</div></button>)}</div>
}
export function PageTitle({title,description,actions}:{title:string;description?:string;actions?:ReactNode}){
  return <header className="page-title"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="page-actions">{actions}</div>}</header>;
}
export function Section({title,actions,children}:{title:string;actions?:ReactNode;children:ReactNode}){
  return <section className="section"><div className="section-title"><h2>{title}</h2>{actions}</div>{children}</section>;
}
export function Toggle({label,description,value,onChange,disabled=false}:{label:string;description?:string;value:boolean;onChange:(v:boolean)=>void;disabled?:boolean}){
  return <div className="setting"><div><strong>{label}</strong>{description&&<small>{description}</small>}</div><button type="button" className={'switch '+(value?'on':'')} role="switch" aria-label={label} aria-checked={value} disabled={disabled} onClick={()=>onChange(!value)}><i/></button></div>;
}
export function Segmented({options,value,onChange,label}:{options:readonly string[];value:string;onChange:(v:string)=>void;label:string}){
  return <div className="segmented" role="group" aria-label={label}>{options.map(option=><button type="button" key={option} className={value===option?'active':''} aria-pressed={value===option} onClick={()=>onChange(option)}>{option}</button>)}</div>;
}
export function CheckMark({active}:{active:boolean}){return <span className={'checkmark '+(active?'checked':'')}>{active&&<Check size={13}/>}</span>}
