/// <reference types="vite/client" />
import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {Box,Layers,Star,Folder,FolderPlus,Search,RefreshCw,Terminal,Copy,ChevronDown,ChevronRight,ArrowUpRight,Check,PanelLeft} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import * as api from '../services/sbxApi';
import {command,emptySettings,filterRows,groupHierarchy,rowsFrom,type Filter,type Row,type Sandbox,type Settings} from '../models/sandbox';

import SandboxEditor from '../components/SandboxEditor';

const errText=(e:unknown)=>e instanceof Error?e.message:String(e);
const titleFor=(r:Row)=>r.label||r.name;
const statusFor=(status:string)=>{const s=status.toLowerCase();return s==='running'?['Läuft','running']:s==='stopped'?['Gestoppt','stopped']:s?[status,'other']:['Unbekannt','other'];};
const buildNumber=import.meta.env.VITE_BUILD_NUMBER;

export default function App(){
  const [items,setItems]=useState<Sandbox[]>([]),[settings,setSettings]=useState<Settings>(emptySettings);
  const [filter,setFilter]=useState<Filter>({kind:'all'}),[search,setSearch]=useState(''),[selected,setSelected]=useState('');
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({}),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[ready,setReady]=useState(false);
  const [newGroup,setNewGroup]=useState(''),[groupForm,setGroupForm]=useState(false);
  const [parentGroup,setParentGroup]=useState('');
  const [updatedAt,setUpdatedAt]=useState<number|null>(null),[sidebar,setSidebar]=useState(true);
  useEffect(()=>{
    let active=true; let inFlight=false;
    async function refresh(){if(inFlight)return;inFlight=true;try{const data=await api.inventory();if(active)setItems(data);if(active){setUpdatedAt(Date.now());setError('');}}catch(e){if(active)setError(errText(e));}finally{inFlight=false;if(active)setLoading(false);}}
    api.loadPreferences().then(s=>{if(active){setSettings(s);setReady(true);}}).catch(e=>{if(active)setError(`Einstellungen: ${errText(e)}`);});
    void refresh();const timer=window.setInterval(refresh,30000);const listener=()=>void refresh();window.addEventListener('sbx-refresh',listener);
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('sbx-refresh',listener);};
  },[]);
  const rows=useMemo(()=>rowsFrom(items,settings),[items,settings]);
  const groups=useMemo(()=>groupHierarchy(settings),[settings]);
  const visible=useMemo(()=>filterRows(rows,filter,search,groups),[rows,filter,search,groups]);
  const counts=useMemo(()=>{
    const totals=new Map<string,number>();
    for (const row of rows) {
      for (const name of [row.group,...(groups.get(row.group)?.ancestors ?? [])]) {
        totals.set(name,(totals.get(name) ?? 0)+1);
      }
    }
    return totals;
  },[rows,groups]);
  const sections=useMemo(()=>{const m=new Map<string,Row[]>();for(const r of visible){const a=m.get(r.group)||[];a.push(r);m.set(r.group,a);}return [...m];},[visible]);
  const row=rows.find(r=>r.name===selected);
  useEffect(()=>{if(!visible.some(r=>r.name===selected))setSelected(visible[0]?.name||'');},[visible,selected]);
  const filterTitle=filter.kind==='group'?groupLabel(filter.group):filter.kind==='all'?'Alle Sandboxes':filter.kind==='favorites'?'Favoriten':'Ohne Gruppe';
  function groupLabel(name:string){return groups.get(name)?.path ?? name;}
  const groupCount=(g:string)=>counts.get(g) ?? 0;
  const running=rows.filter(r=>r.status.toLowerCase()==='running').length;
  async function perform(task:()=>Promise<void>){if(busy)return;setBusy(true);setMessage('');try{await task();}catch(e){setMessage(`Fehler: ${errText(e)}`);}finally{setBusy(false);}}
  async function persist(next:Settings){await api.savePreferences(next);setSettings(next);setMessage('Gespeichert.');}
  function addGroup(e:FormEvent){
    e.preventDefault();
    const name=newGroup.trim();
    if(!name)return;
    if(settings.groups.includes(name)){
      setMessage('Fehler: Dieser Gruppenname ist bereits vergeben.');
      return;
    }
    void perform(async()=>{
      await persist({
        ...settings,
        groups:[...settings.groups,name],
        groupParents:parentGroup ? {...settings.groupParents,[name]:parentGroup} : settings.groupParents,
      });
      setNewGroup('');
      setParentGroup('');
      setGroupForm(false);
    });
  }
  function start(r:Row,kind:'start'|'shell'){void perform(async()=>{await api.launch(r.name,kind);setMessage('Terminalstart angefordert.');});}
  function copy(r:Row,kind:'start'|'shell'){void perform(async()=>{await api.copy(command(r.name,kind));setMessage('Kopiert.');});}
  function nav(f:Filter){setFilter(f);setSearch('');}
  const status=(r:Row)=>{const [label,cls]=statusFor(r.status);return <span className={'status '+cls}><i/>{label}</span>;};
  return <div className={'app '+(!sidebar?'sidebar-hidden':'')}>
    <header className="topbar"><div className="brand"><div className="brand-icon"><Layers size={21}/></div><div><strong>SBX Launcher</strong></div></div><div className="top-actions"><button className="icon-btn" title="Seitenleiste umschalten" aria-label="Seitenleiste umschalten" onClick={()=>setSidebar(x=>!x)}><PanelLeft size={18}/></button><button onClick={()=>window.dispatchEvent(new Event('sbx-refresh'))}><RefreshCw size={15}/> Aktualisieren</button></div></header>
    <aside className="sidebar">
      <button className={'nav '+(filter.kind==='all'?'active':'')} onClick={()=>nav({kind:'all'})}><Layers size={17}/> Alle Sandboxes <span>{rows.length}</span></button>
      <button className={'nav '+(filter.kind==='favorites'?'active':'')} onClick={()=>nav({kind:'favorites'})}><Star size={17}/> Favoriten <span>{rows.filter(x=>x.favorite).length}</span></button>
      <button className={'nav '+(filter.kind==='ungrouped'?'active':'')} onClick={()=>nav({kind:'ungrouped'})}><Box size={17}/> Ohne Gruppe <span>{groupCount('')}</span></button>
      <div className="side-section groups-heading">GRUPPEN {<button className="icon-btn" title="Neue Gruppe" aria-label="Neue Gruppe" disabled={!ready||busy} onClick={()=>setGroupForm(x=>!x)}><FolderPlus size={17}/></button>}</div>
      {groupForm&&<form className="group-form" onSubmit={addGroup}>
        {groups.size>0&&<select value={parentGroup} onChange={e=>setParentGroup(e.target.value)} aria-label="Übergeordnete Gruppe">
          <option value="">Oberste Ebene</option>
          {[...groups.values()].map(g=><option key={g.name} value={g.name}>{g.path}</option>)}
        </select>}
        <div><input autoFocus value={newGroup} maxLength={80} onChange={e=>setNewGroup(e.target.value)} placeholder="Gruppenname" aria-label="Gruppenname"/><button aria-label="Gruppe speichern" disabled={busy||!newGroup.trim()}><Check size={16}/></button></div>
      </form>}
      {[...groups.values()].map(g=><button key={g.name} title={g.path} aria-label={g.path}
        style={{paddingInlineStart:10+Math.min(g.ancestors.length,6)*12}}
        className={'nav '+(filter.kind==='group'&&filter.group===g.name?'active':'')}
        onClick={()=>nav({kind:'group',group:g.name})}>
        <Folder size={17}/><span className="group-label">{g.name}</span><span>{groupCount(g.name)}</span>
      </button>)}
      <div className="sidebar-foot"><span className="live-dot"/> {running} laufend <span>·</span> {rows.length} gesamt</div>
    </aside>
    <main className="main"><div className="heading"><div><h1>{filterTitle}</h1><p>{visible.length} / {rows.length}</p></div></div>
      <div className="search"><Search size={18}/><input aria-label="Sandboxes suchen" placeholder="Suchen …" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button onClick={()=>setSearch('')} className="icon-btn" title="Suche löschen">×</button>}</div>
      {error&&<div role="alert" className="alert">{error}</div>}
      {!ready&&<div className="alert">Einstellungen nicht geladen.</div>}
      {loading&&<p className="empty">Sandboxes werden geladen …</p>}
      {!loading&&!visible.length&&<div className="empty"><Box size={30}/><h3>{search?'Keine Treffer':'Keine Sandboxes'}</h3></div>}
      <div className="list">{sections.map(([g,entries])=><section key={g}><button className="section-title" onClick={()=>setCollapsed(v=>({...v,[g]:!(Object.hasOwn(v,g)&&v[g])}))}>{Object.hasOwn(collapsed,g)&&collapsed[g]&&!search?<ChevronRight size={16}/>:<ChevronDown size={16}/>} <Folder size={16}/><span>{groupLabel(g)||'Ohne Gruppe'}</span><span className="count">{entries.length}</span></button>{(!(Object.hasOwn(collapsed,g)&&collapsed[g])||search)&&entries.map(r=><button key={r.name} className={'sandbox '+(selected===r.name?'selected':'')} onClick={()=>setSelected(r.name)} onDoubleClick={()=>{if(!busy)start(r,'start');}}><span className="sandbox-icon"><Box size={20}/></span><span className="sandbox-name"><strong>{titleFor(r)}</strong><small>{r.label?r.name:r.agent||'Agent unbekannt'}</small></span>{r.favorite&&<Star size={15} className="star" fill="currentColor"/>}{status(r)}<ChevronRight size={16} className="muted"/></button>)}</section>)}</div>
    </main>
    <aside className="details">{row?<><div className="detail-top"><div className="detail-icon"><Box size={28}/></div><h2>{titleFor(row)}</h2>{row.label&&row.label!==row.name&&<p>{row.name}</p>}{status(row)}</div><div className="detail-body"><div className="meta"><span>Agent</span><strong>{row.agent||'Unbekannt'}</strong></div><div className="meta"><span>Gruppe</span><strong>{groupLabel(row.group)||'Ohne Gruppe'}</strong></div>
      {<div className="launch-buttons"><button disabled={busy} className="primary" onClick={()=>start(row,'start')}><Terminal size={17}/> Öffnen <ArrowUpRight size={15}/></button><button disabled={busy} onClick={()=>start(row,'shell')}>Linux-Shell</button></div>}
      <label className="command-label">Startbefehl</label><div className="command"><input readOnly aria-label="Startbefehl" value={command(row.name)} onFocus={e=>e.target.select()}/><button title="Startbefehl kopieren" aria-label="Startbefehl kopieren" disabled={busy} onClick={()=>copy(row,'start')}><Copy size={16}/></button></div>
      <label className="command-label">Shell-Befehl</label><div className="command"><input readOnly aria-label="Shell-Befehl" value={command(row.name,'shell')} onFocus={e=>e.target.select()}/><button title="Shell-Befehl kopieren" aria-label="Shell-Befehl kopieren" disabled={busy} onClick={()=>copy(row,'shell')}><Copy size={16}/></button></div>
      {ready?<SandboxEditor key={row.name} row={row} groups={[...groups.values()]} disabled={busy} onSave={entry=>void perform(()=>persist({...settings,entries:{...settings.entries,[row.name]:entry}}))}/>:null}
    </div></>:<div className="empty"><Box size={32}/><p>Sandbox auswählen</p></div>}</aside>
    <footer><span role="status" className={message.startsWith('Fehler:')?'error-text':''}>{message|| (updatedAt?`Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}`:'Bereit')}</span><span>v{version}{buildNumber&&` · Build ${buildNumber}`}</span></footer>
  </div>;
}
