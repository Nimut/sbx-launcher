export type Sandbox = {name:string; agent:string; status:string};
export type Entry = {group:string; favorite:boolean; label:string; note:string};
export type Settings = {groups:string[]; entries:Record<string,Entry>; groupParents?:Record<string,string>; groupNames:Record<string,string>};
export type Group = {id:string; name:string; ancestors:string[]; path:string};
export type Row = Sandbox & Entry;
export type Filter = {kind:'all'|'favorites'|'ungrouped'} | {kind:'group'; group:string};
export type GroupSection = {id:string; name:string; rows:Row[]; children:GroupSection[]; count:number};
export const emptyEntry:Entry = {group:'',favorite:false,label:'',note:''};
export const emptySettings:Settings = {groups:[],groupNames:{},entries:{}};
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
export const sandboxTitle = (row:Row) => row.label||row.name;
export function rowsFrom(items:Sandbox[],settings:Settings):Row[] {
  return items.map(x=>({...emptyEntry,...(Object.hasOwn(settings.entries,x.name)?settings.entries[x.name]:{}),...x}));
}
export function groupNameExists(settings:Settings,name:string,parent=''):boolean {
  return settings.groups.some(id=>settings.groupNames[id]===name&&(settings.groupParents?.[id]??'')===parent);
}
export function createGroup(settings:Settings,name:string,parent=''):Settings {
  name=name.trim();
  if(!name)throw Error('Gruppenname fehlt');
  if(parent&&!settings.groups.includes(parent))throw Error('Übergeordnete Gruppe existiert nicht');
  if(groupNameExists(settings,name,parent))throw Error('Dieser Gruppenname ist bereits vergeben. Wähle einen anderen Namen.');
  let id=`group-${crypto.randomUUID()}`;
  while(settings.groups.includes(id))id=`group-${crypto.randomUUID()}`;
  return {...settings,groups:[...settings.groups,id],
    groupNames:{...settings.groupNames,[id]:name},
    ...(parent?{groupParents:{...settings.groupParents,[id]:parent}}:{})};
}
export function groupHierarchy(settings:Settings):Map<string,Group> {
  const children = new Map<string,string[]>();
  const parents = settings.groupParents ?? {};
  for (const id of [...settings.groups].sort((a,b)=>settings.groupNames[a].localeCompare(settings.groupNames[b],'de'))) {
    const parent = parents[id] ?? '';
    const siblings = children.get(parent) ?? [];
    siblings.push(id);
    children.set(parent,siblings);
  }
  const groups = new Map<string,Group>();
  function visit(parent:string, ancestors:string[]) {
    for (const id of children.get(parent) ?? []) {
      const path = [...ancestors,id];
      groups.set(id,{id,name:settings.groupNames[id],ancestors,path:path.map(key=>settings.groupNames[key]).join(' › ')});
      visit(id,path);
    }
  }
  visit('',[]);
  return groups;
}

export function entryChanges(saved:Entry,edited:Entry):Partial<Entry> {
  const fields = Object.keys(emptyEntry) as (keyof Entry)[];
  return Object.fromEntries(fields.filter(key=>edited[key]!==saved[key]).map(key=>[key,edited[key]]));
}

export function canMoveSandbox(settings:Settings, name:string, group:string):boolean {
  const entry = Object.hasOwn(settings.entries,name) ? settings.entries[name] : emptyEntry;
  return entry.group!==group && (group==='' || settings.groups.includes(group));
}

export function deleteGroup(settings:Settings, groupId:string):Settings {
  if (!settings.groups.includes(groupId)) return settings;
  const hierarchy = groupHierarchy(settings);
  const parent = hierarchy.get(groupId)?.ancestors.at(-1) ?? '';
  const deleted = new Set([groupId]);
  for (const group of hierarchy.values()) {
    if (group.ancestors.includes(groupId)) deleted.add(group.id);
  }
  const groupParents = Object.fromEntries(Object.entries(settings.groupParents ?? {}).filter(([group])=>!deleted.has(group)));
  const entries = Object.fromEntries(Object.entries(settings.entries).map(([sandbox,entry])=>
    [sandbox,deleted.has(entry.group) ? {...entry,group:parent} : entry]));
  const groupNames = Object.fromEntries(Object.entries(settings.groupNames).filter(([id])=>!deleted.has(id)));
  return {...settings,groups:settings.groups.filter(group=>!deleted.has(group)),groupNames,groupParents,entries};
}

export function groupSections(groups:Map<string,Group>, rows:Row[], filter:Filter, search:string):GroupSection[] {
  const sections = new Map<string,GroupSection>();
  const roots:GroupSection[] = [];
  const ungrouped:GroupSection = {id:'',name:'',rows:[],children:[],count:0};
  for (const group of groups.values()) {
    if (filter.kind==='ungrouped') break;
    if (filter.kind==='group' && group.id!==filter.group && !group.ancestors.includes(filter.group)) continue;
    const section:GroupSection = {id:group.id,name:group.name,rows:[],children:[],count:0};
    sections.set(group.id,section);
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

export function isSectionExpanded(id:string,collapsed:Record<string,boolean>):boolean {
  return !(Object.hasOwn(collapsed,id)&&collapsed[id]);
}

export function firstVisibleSandbox(sections:GroupSection[],collapsed:Record<string,boolean>):Row|undefined {
  for(const section of sections){
    if(!isSectionExpanded(section.id,collapsed))continue;
    const first=firstVisibleSandbox(section.children,collapsed)??section.rows[0];
    if(first)return first;
  }
}

export function filterRows(rows:Row[],filter:Filter,search:string,groups:Map<string,Group>):Row[] {
  const q=search.trim().toLowerCase();
  return rows.filter(r=>{
    const group = groups.get(r.group);
    if (filter.kind==='group' && r.group!==filter.group && !group?.ancestors.includes(filter.group)) return false;
    if (filter.kind==='favorites' && !r.favorite) return false;
    if (filter.kind==='ungrouped' && r.group) return false;
    return [r.name,r.label,group?.path ?? '',r.agent,r.note].some(v=>v.toLowerCase().includes(q));
  }).sort((a,b)=>(groups.get(a.group)?.path??'').localeCompare(groups.get(b.group)?.path??'','de')||Number(b.favorite)-Number(a.favorite)||(a.label||a.name).localeCompare(b.label||b.name,'de'));
}
