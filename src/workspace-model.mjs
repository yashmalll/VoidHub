// Display names are never used to derive a new Chromium partition.
// Legacy names remain immutable IDs; new workspaces receive an opaque ID.
export const ALL_WORKSPACES='Все пространства';
export const MAX_WORKSPACES=120;
const canonical=value=>value.trim().normalize('NFKC').toLocaleLowerCase('ru');
export function validWorkspaceId(value){
  return typeof value==='string'&&value.length<=120&&value.trim().length>0&&value!==ALL_WORKSPACES;
}
export function normalizeWorkspaceLabel(value){
  return typeof value==='string'?value.trim():'';
}
export function workspaceLabelError(label,directory,excludeId){
  const n=normalizeWorkspaceLabel(label);
  if(!n)return 'Введите название.';
  if(n.length>120||/[\u0000-\u001f\u007f]/u.test(n))return 'Название должно содержать от 1 до 120 обычных символов.';
  if(canonical(n)===canonical(ALL_WORKSPACES))return 'Это системное название.';
  if(directory.some(row=>row.id!==excludeId&&canonical(row.label)===canonical(n)))return 'Пространство с таким названием уже существует.';
  return null;
}
export function migrateLegacyWorkspaces(spaces,hidden=[]){
  const ids=[...new Set((Array.isArray(spaces)?spaces:[]).filter(validWorkspaceId))].slice(0,MAX_WORKSPACES);
  const oldHidden=new Set(Array.isArray(hidden)?hidden:[]);
  return (ids.length?ids:['Личное','Работа']).map(id=>({id,label:id,hidden:oldHidden.has(id)}));
}
export function sanitizeWorkspaceDirectory(value){
  if(!Array.isArray(value))return [];
  const seen=new Set(),out=[];
  for(const row of value){
    if(!row||!validWorkspaceId(row.id)||seen.has(row.id))continue;
    seen.add(row.id);
    // Keep an otherwise valid partition identity even if its display label
    // was damaged. Existing legacy labels, including case variants, survive.
    const normalized=normalizeWorkspaceLabel(row.label);
    const label=normalized&&normalized.length<=120&&!/[\u0000-\u001f\u007f]/u.test(normalized)&&canonical(normalized)!==canonical(ALL_WORKSPACES)
      ?normalized:(row.id.startsWith('ws-')?'Пространство '+row.id.slice(3,11):row.id);
    out.push({id:row.id,label,hidden:row.hidden===true});
    if(out.length>=MAX_WORKSPACES)break;
  }
  return out;
}
export function labelForWorkspace(directory,id){
  return directory.find(row=>row.id===id)?.label??id;
}
export function createWorkspace(directory,id,label){
  if(directory.length>=MAX_WORKSPACES)throw Error('Достигнут лимит пространств');
  if(!validWorkspaceId(id)||directory.some(row=>row.id===id))throw Error('Неверный ID пространства');
  const error=workspaceLabelError(label,directory);
  if(error)throw Error(error);
  return [...directory,{id,label:normalizeWorkspaceLabel(label),hidden:false}];
}
export function renameWorkspace(directory,id,label){
  if(!directory.some(row=>row.id===id))throw Error('Пространство не найдено');
  const error=workspaceLabelError(label,directory,id);
  if(error)throw Error(error);
  return directory.map(row=>row.id===id?{...row,label:normalizeWorkspaceLabel(label)}:row);
}
export function moveWorkspace(directory,id,delta){
  if(delta!==-1&&delta!==1)return directory;
  const from=directory.findIndex(row=>row.id===id),to=from+delta;
  if(from<0||to<0||to>=directory.length)return directory;
  const next=directory.slice();[next[from],next[to]]=[next[to],next[from]];return next;
}
export function duplicateLabel(directory,source){
  const base=normalizeWorkspaceLabel(source).replace(/[\u0000-\u001f\u007f]/gu,' ').trim().slice(0,100)||'Пространство';
  let title=base+' (копия)',n=2;
  while(workspaceLabelError(title,directory)){title=base+' (копия '+n+')';n++;}
  return title;
}
