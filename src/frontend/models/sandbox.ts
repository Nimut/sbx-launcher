export type Sandbox = {name:string; agent:string; status:string};
export type Entry = {group:string; favorite:boolean; label:string; note:string};
export type Settings = {groups:string[]; entries:Record<string,Entry>; groupParents?:Record<string,string>};
export type Group = {name:string; ancestors:string[]; path:string};
export type Row = Sandbox & Entry;
export type Filter = {kind:'all'|'favorites'|'ungrouped'} | {kind:'group'; group:string};
export const emptyEntry:Entry = {group:'',favorite:false,label:'',note:''};
export const emptySettings:Settings = {groups:[],entries:{}};
export const validName = (name:string) => name.length>=2 && name.length<=63 && name.toLowerCase()!=='default' && name.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(p));
export function command(name:string, kind:'start'|'shell'='start'):string {
  if(!validName(name)) throw Error('Ungültiger Sandbox-Name');
  return kind==='start'?`sbx run --name ${name}`:`sbx exec -it ${name} bash`;
}
export function rowsFrom(items:Sandbox[],settings:Settings):Row[] {
  return items.map(x=>({...emptyEntry,...(Object.hasOwn(settings.entries,x.name)?settings.entries[x.name]:{}),...x}));
}
export function groupHierarchy(settings:Settings):Map<string,Group> {
  const children = new Map<string,string[]>();
  const parents = settings.groupParents ?? {};
  for (const name of [...settings.groups].sort((a,b)=>a.localeCompare(b,'de'))) {
    const parent = Object.hasOwn(parents,name) ? parents[name] : '';
    const siblings = children.get(parent) ?? [];
    siblings.push(name);
    children.set(parent,siblings);
  }
  const groups = new Map<string,Group>();
  function visit(parent:string, ancestors:string[]) {
    for (const name of children.get(parent) ?? []) {
      const path = [...ancestors,name];
      groups.set(name,{name,ancestors,path:path.join(' › ')});
      visit(name,path);
    }
  }
  visit('',[]);
  return groups;
}

export function filterRows(rows:Row[],filter:Filter,search:string,groups?:Map<string,Group>):Row[] {
  const q=search.trim().toLowerCase();
  return rows.filter(r=>{
    const group = groups?.get(r.group);
    if (filter.kind==='group' && r.group!==filter.group && !group?.ancestors.includes(filter.group)) return false;
    if (filter.kind==='favorites' && !r.favorite) return false;
    if (filter.kind==='ungrouped' && r.group) return false;
    return [r.name,r.label,group?.path ?? r.group,r.agent,r.note].some(v=>v.toLowerCase().includes(q));
  }).sort((a,b)=>a.group.localeCompare(b.group,'de')||Number(b.favorite)-Number(a.favorite)||(a.label||a.name).localeCompare(b.label||b.name,'de'));
}
