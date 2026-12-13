export type Sandbox = {name:string; agent:string; status:string};
export type Entry = {group:string; favorite:boolean; label:string; note:string};
export type Settings = {groups:string[]; entries:Record<string,Entry>; groupParents?:Record<string,string>};
export type Group = {name:string; ancestors:string[]; path:string};
export type Row = Sandbox & Entry;
export type Filter = {kind:'all'|'favorites'|'ungrouped'} | {kind:'group'; group:string};
export type GroupSection = {name:string; rows:Row[]; children:GroupSection[]; count:number};
export const emptyEntry:Entry = {group:'',favorite:false,label:'',note:''};
export const emptySettings:Settings = {groups:[],entries:{}};
export function settingsFromSnapshot(items:Sandbox[],settings:Settings):Settings {
  return {...settings,entries:Object.fromEntries([
    ...items.map(item=>[item.name,{...emptyEntry}]),...Object.entries(settings.entries),
  ])};
}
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

export function moveSandbox(settings:Settings, name:string, group:string):Settings {
  const entry = Object.hasOwn(settings.entries,name) ? settings.entries[name] : emptyEntry;
  if (entry.group===group || (group!=='' && !settings.groups.includes(group))) return settings;
  return {...settings,entries:{...settings.entries,[name]:{...entry,group}}};
}

export function deleteGroup(settings:Settings, name:string):Settings {
  if (!settings.groups.includes(name)) return settings;
  const hierarchy = groupHierarchy(settings);
  const parent = hierarchy.get(name)?.ancestors.at(-1) ?? '';
  const deleted = new Set([name]);
  for (const group of hierarchy.values()) {
    if (group.ancestors.includes(name)) deleted.add(group.name);
  }
  const groupParents = Object.fromEntries(Object.entries(settings.groupParents ?? {}).filter(([group])=>!deleted.has(group)));
  const entries = Object.fromEntries(Object.entries(settings.entries).map(([sandbox,entry])=>
    [sandbox,deleted.has(entry.group) ? {...entry,group:parent} : entry]));
  return {...settings,groups:settings.groups.filter(group=>!deleted.has(group)),groupParents,entries};
}

export function groupSections(groups:Map<string,Group>, rows:Row[], filter:Filter, search:string):GroupSection[] {
  const sections = new Map<string,GroupSection>();
  const roots:GroupSection[] = [];
  const ungrouped:GroupSection = {name:'',rows:[],children:[],count:0};
  for (const group of groups.values()) {
    if (filter.kind==='ungrouped') break;
    if (filter.kind==='group' && group.name!==filter.group && !group.ancestors.includes(filter.group)) continue;
    const section:GroupSection = {name:group.name,rows:[],children:[],count:0};
    sections.set(group.name,section);
    const parent = sections.get(group.ancestors.at(-1) ?? '');
    (parent?.children ?? roots).push(section);
  }
  for (const row of rows) {
    const section = row.group ? sections.get(row.group) : ungrouped;
    if (section) section.rows.push(row);
  }
  const showEmpty = !search.trim() && (filter.kind==='all' || filter.kind==='group');
  function hasContent(section:GroupSection):boolean {
    section.children=section.children.filter(hasContent);
    section.count=section.rows.length+section.children.reduce((sum,child)=>sum+child.count,0);
    return showEmpty || section.count>0;
  }
  const visible = roots.filter(hasContent);
  if (ungrouped.rows.length) {
    ungrouped.count=ungrouped.rows.length;
    visible.unshift(ungrouped);
  }
  return visible;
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
