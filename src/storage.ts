import {migrateLegacyWorkspaces,sanitizeWorkspaceDirectory,type Workspace} from './workspace-model.mjs';
import {services,type Message} from './data';
import type {ServiceName,SessionRef} from './desktop';
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const space=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=120&&value!=='Все пространства';
const service=(value:unknown):value is ServiceName=>typeof value==='string'&&services.includes(value as ServiceName);
const ref=(v:unknown):v is SessionRef=>object(v)&&space(v.space)&&service(v.service);
const message=(v:unknown):v is Message=>object(v)&&Number.isSafeInteger(v.id)&&service(v.service)&&space(v.space)&&['sender','subject','body','time'].every(k=>typeof v[k]==='string')&&typeof v.unread==='boolean'&&typeof v.star==='boolean';
export function readLocal<T>(key:string,initial:T):T{
  try {
    const value:unknown=JSON.parse(localStorage.getItem('void-'+key)||'null');
    if(value===null)return initial;
    if(Array.isArray(initial)){
      if(!Array.isArray(value))return initial;
      if(key==='spaces'){const list=[...new Set(value.filter(space))].slice(0,120);return (list.length?list:initial) as T;}
      if(key==='hidden-spaces')return [...new Set(value.filter(space))].slice(0,120) as T;
      if(key==='pinned-sessions'||key==='recent-services')return value.filter(ref).slice(0,key==='recent-services'?8:120) as T;
      if(key==='service-visibility')return value.filter(v=>object(v)&&space(v.space)&&Array.isArray(v.hidden)).map(v=>({space:v.space,hidden:Array.isArray(v.hidden)?v.hidden.filter(service):[]})).slice(0,120) as T;
      if(key==='messages')return (value.length&&value.filter(message).length===0?initial:value.filter(message)) as T;
      return value as T;
    }
    if(typeof value!==typeof initial||typeof value==='number'&&!Number.isFinite(value))return initial;
    return value as T;
  }catch{return initial;}
}

export const WORKSPACE_DIRECTORY_KEY='void-workspace-directory-v2';
export function readWorkspaceDirectory():Workspace[]{
  try {
    const saved=sanitizeWorkspaceDirectory(JSON.parse(localStorage.getItem(WORKSPACE_DIRECTORY_KEY)||'null'));
    if(saved.length)return saved;
  }catch{}
  return migrateLegacyWorkspaces(readLocal('spaces',['Личное','Работа']),readLocal<string[]>('hidden-spaces',[]));
}
