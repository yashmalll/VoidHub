import type {ReactNode} from 'react';
import {AtSign,Check,Gamepad2,Mail,MessageCircle,Send,Users,Music2,Search,Headphones} from 'lucide-react';
import type {ServiceName} from './desktop';

const icons={Telegram:Send,Gmail:Mail,Discord:Gamepad2,WhatsApp:MessageCircle,VK:Users,'Яндекс Почта':AtSign,'Яндекс':Search,Spotify:Headphones,'Яндекс Музыка':Music2};
const colors:Record<ServiceName,string>={Telegram:'#77b7eb',Gmail:'#e99b9e',Discord:'#ada6f6',WhatsApp:'#7dc5a3',VK:'#82a7ea','Яндекс Почта':'#dbc07d','Яндекс':'#e99b9e',Spotify:'#64cc93','Яндекс Музыка':'#e0bd68'};
export function ServiceIcon({service,size=18}:{service:ServiceName;size?:number}){
  const Icon=icons[service];
  return <span className="service-icon" style={{color:colors[service]}}><Icon size={size} strokeWidth={1.8}/></span>;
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
