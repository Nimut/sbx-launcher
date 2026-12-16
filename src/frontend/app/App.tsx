/// <reference types="vite/client" />
import {Fragment,useEffect,useMemo,useRef,useState,type DragEvent,type FormEvent} from 'react';
import {Box,Layers,Star,Folder,FolderPlus,Search,RefreshCw,Terminal,Copy,ChevronDown,ChevronRight,ArrowUpRight,Check,PanelLeft,Pencil,Trash2,Sun,Moon,AlertCircle,CheckCircle2} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import appConfig from '../../app-config.json' with {type:'json'};
import logo from '../assets/sbx-launcher-logo.svg';
import * as api from '../services/sbxApi';
import {command,createGroup,deleteGroup,emptySettings,filterRows,groupHierarchy,groupNameExists,groupSections,moveSandbox,rowsFrom,settingsFromSnapshot,type Entry,type Filter,type GroupSection,type Row,type Sandbox,type Settings} from '../models/sandbox';

import SandboxEditor from '../components/SandboxEditor';
import useResizableColumns from '../components/useResizableColumns';
import useTheme from '../components/useTheme';
import useStartupWindow from '../components/useStartupWindow';
import Feedback,{type FeedbackAction} from '../components/Feedback';
import {failure,keepFailureOrder,nextFailureSequence,isSbxUnavailable,isSbxVersionUnsupported,isSbxVersionUnknown,isDockerUnavailable,isInventoryTimeout,isInvalidInventoryResponse,isInvalidPreferences,isPreferencesReadError,type FailureKind,type FeedbackError} from '../models/feedback';
import {appError,errorCode,type AppError} from '../models/errors';
import type {Theme,ViewSettings} from '../models/view';

const sandboxDragType='application/x-sbx-sandbox';
const groupDeleteFeedbackId=(id:string)=>`group-delete-feedback-${encodeURIComponent(id)}`;
const titleFor=(r:Row)=>r.label||r.name;
const statusFor=(status:string)=>{const s=status.toLowerCase();return s==='running'?['Läuft','running']:s==='stopped'?['Gestoppt','stopped']:s?[status,'other']:['Unbekannt','other'];};

const buildNumber=import.meta.env.VITE_BUILD_NUMBER;

type AppProps = {settings:Settings|null;initialView:ViewSettings;initialTheme:Theme;preferencesError?:AppError;initialThemeError?:FeedbackError};
type ActionFailure = {error:FeedbackError;retry?:()=>void;sandbox?:string;commandKind?:'start'|'shell'};
type OrganizationDraft = {entry:Entry;group:string};

export default function App({settings:initialSettings,initialView,initialTheme,preferencesError:initialPreferencesError,initialThemeError}:AppProps){
  const [preferencesLoaded,setPreferencesLoaded]=useState(initialSettings!==null);
  const [preferencesError,setPreferencesErrorValue]=useState<AppError|null>(initialPreferencesError??null);
  const [preferencesErrorSequence,setPreferencesErrorSequence]=useState(()=>initialPreferencesError?nextFailureSequence():0);
  const [recreateError,setRecreateError]=useState<FeedbackError|null>(null);
  const ready = preferencesLoaded&&!preferencesError;
  const themeState=useTheme(initialTheme,ready,initialThemeError);
  const {theme,toggleTheme,errors:themeErrors}=themeState;
  const [items,setItems]=useState<Sandbox[]>([]),[settings,setSettings]=useState(initialSettings ?? emptySettings);
  const [filter,setFilter]=useState<Filter>({kind:'all'}),[search,setSearch]=useState(''),[selected,setSelected]=useState('');
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({}),[error,setErrorValue]=useState<unknown>(''),[message,setMessage]=useState('');
  const [inventoryErrorSequence,setInventoryErrorSequence]=useState(0);
  const [actionError,setActionError]=useState<ActionFailure|null>(null);
  const [missingSandboxErrors,setMissingSandboxErrors]=useState(()=>new Map<string,FeedbackError>());
  const missingSandboxErrorsRef=useRef(missingSandboxErrors);
  const [selectFirstAfterRefresh,setSelectFirstAfterRefresh]=useState(false);
  const [groupCreateError,setGroupCreateError]=useState<FeedbackError|null>(null);
  const [groupDeleteErrors,setGroupDeleteErrors]=useState(()=>new Map<string,FeedbackError>());
  const groupDeleteFocus=useRef<string|null>(null);
  const [organizationErrors,setOrganizationErrors]=useState(()=>new Map<string,FeedbackError>());
  const [organizationDrafts,setOrganizationDrafts]=useState(()=>new Map<string,OrganizationDraft>());
  const [searchCollapsed,setSearchCollapsed]=useState<Record<string,boolean>>({});
  const addGroupButton=useRef<HTMLButtonElement>(null);
  const groupNameInput=useRef<HTMLInputElement>(null);
  const startCommandInput=useRef<HTMLInputElement>(null),shellCommandInput=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(true);
  const [newGroup,setNewGroup]=useState(''),[parentGroup,setParentGroup]=useState<string|null>(null);
  const [editingGroups,setEditingGroups]=useState(false);
  const [groupToDelete,setGroupToDelete]=useState<string|null>(null);
  const [draggedSandbox,setDraggedSandbox]=useState<Row|null>(null);
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  const [updatedAt,setUpdatedAt]=useState<number|null>(null),[sidebar,setSidebar]=useState(true);
  function setPreferencesError(value:AppError|null){
    const sequence=value?nextFailureSequence():0;
    setPreferencesErrorValue(value);setPreferencesErrorSequence(previous=>value?previous||sequence:0);
  }
  function setError(value:unknown){
    const sequence=value?nextFailureSequence():0;
    setErrorValue(value);setInventoryErrorSequence(previous=>value?previous||sequence:0);
  }
  const inventoryUnusable=isInventoryTimeout(error)||isInvalidInventoryResponse(error)||errorCode(error)==='COMMAND_FAILED'||errorCode(error)==='INTERNAL'||errorCode(error)==='DATA_DIRECTORY_UNAVAILABLE';
  const preferencesUnreadable=isPreferencesReadError(preferencesError);
  const sbxUnavailable=isSbxUnavailable(error)||isSbxVersionUnsupported(error)||isSbxVersionUnknown(error)||isDockerUnavailable(error)||(inventoryUnusable&&updatedAt===null)||(preferencesUnreadable&&!preferencesLoaded);
  const inventorySuspended=((inventoryUnusable&&updatedAt!==null)||(preferencesUnreadable&&preferencesLoaded))&&!sbxUnavailable;
  const inventoryBlocked=sbxUnavailable||inventorySuspended;
  const columns=useResizableColumns(sidebar,initialView.columns,ready);
  const groupCreateInSidebar=sidebar&&!inventoryBlocked;
  useEffect(()=>{
    if(groupCreateError&&groupCreateInSidebar){
      columns.appRef.current?.querySelector('#group-create-feedback')?.scrollIntoView({block:'nearest',inline:'nearest'});
      if(groupCreateError.id==='group-name')groupNameInput.current?.focus();
    }
  },[groupCreateError,groupCreateInSidebar]);
  useEffect(()=>{
    if(groupDeleteFocus.current&&sidebar){
      columns.appRef.current?.querySelector(`[id="${groupDeleteFeedbackId(groupDeleteFocus.current)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  },[groupDeleteErrors,sidebar]);
  const reportedReadErrors=useRef(new WeakSet<FeedbackError>());
  useEffect(()=>{
    for(const entry of [columns.error,...themeErrors]){
      if(!entry||(!isPreferencesReadError(entry)&&!isInvalidPreferences(entry))||reportedReadErrors.current.has(entry))continue;
      reportedReadErrors.current.add(entry);
      setPreferencesError({code:entry.code,message:entry.details});
    }
  },[columns.error,themeErrors]);
  useEffect(()=>{
    let active=true; let inFlight=false; let failed=false;
    async function refresh(){
      if(inFlight)return;
      inFlight=true;setRefreshing(true);
      const missingAtStart=missingSandboxErrorsRef.current;
      try{
        const data=await api.inventory();
        if(active){
          failed=false;setItems(data);setUpdatedAt(Date.now());setError('');setMessage('');
          if(missingAtStart.size){
            const remaining=new Map(missingSandboxErrorsRef.current);
            for(const [name,issue] of missingAtStart)if(remaining.get(name)===issue)remaining.delete(name);
            missingSandboxErrorsRef.current=remaining;setMissingSandboxErrors(remaining);
            setSelectFirstAfterRefresh(true);
          }
        }
      }catch(e){if(active){failed=true;setError(e||'Unbekannter Fehler bei der Sandbox-Abfrage.');}}
      finally{inFlight=false;if(active){setLoading(false);setRefreshing(false);}}
    }
    void refresh();const timer=window.setInterval(()=>{if(!failed)void refresh();},appConfig.sbx.refreshIntervalMs);const listener=()=>void refresh();window.addEventListener('sbx-refresh',listener);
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
  const sections=useMemo(()=>groupSections(groups,visible,filter,search),[groups,visible,filter,search]);
  const row=rows.find(r=>r.name===selected);
  useEffect(()=>{
    if(inventoryBlocked||actionError?.error.id!=='clipboard'||actionError.sandbox!==selected)return;
    const input=actionError.commandKind==='shell'?shellCommandInput.current:startCommandInput.current;
    input?.focus();input?.select();
  },[actionError,selected,inventoryBlocked]);
  useEffect(()=>{
    if(selectFirstAfterRefresh||!visible.some(r=>r.name===selected)){
      setSelected(columns.appRef.current?.querySelector<HTMLElement>('.list .sandbox')?.dataset.sandboxName??'');
      setSelectFirstAfterRefresh(false);
    }
  },[visible,selected,selectFirstAfterRefresh,sections,collapsed,searchCollapsed]);
  const filterTitle=filter.kind==='group'?groupLabel(filter.group):filter.kind==='all'?'Alle Sandboxes':filter.kind==='favorites'?'Favoriten':'Ohne Gruppe';
  function groupLabel(name:string){return groups.get(name)?.path ?? name;}
  const groupCount=(g:string)=>counts.get(g) ?? 0;
  const running=rows.filter(r=>r.status.toLowerCase()==='running').length;
  async function perform(task:()=>Promise<void>,kind:FailureKind='save',sandbox?:string,commandKind?:'start'|'shell',previousError?:FeedbackError){
    if(busy||(kind==='save'&&!ready))return;
    if(sandbox&&(kind==='terminal'||kind==='shell')&&missingSandboxErrorsRef.current.has(sandbox))return;
    const previous=previousError??(actionError?.sandbox===sandbox&&actionError?.commandKind===commandKind?actionError?.error:undefined);
    setBusy(true);setMessage('');setActionError(null);
    try{await task();}
    catch(e){
      if(isSbxVersionUnsupported(e)||isSbxVersionUnknown(e))setError(appError(e));
      else if(kind==='save'&&(isInvalidPreferences(e)||isPreferencesReadError(e)))setPreferencesError(appError(e));
      else{
        const issue=keepFailureOrder(failure(kind,e),previous);
        if(issue.id==='sandbox-missing'&&sandbox){
          const next=new Map(missingSandboxErrorsRef.current).set(sandbox,issue);
          missingSandboxErrorsRef.current=next;setMissingSandboxErrors(next);
        }else setActionError({error:issue,retry:()=>void perform(task,kind,sandbox,commandKind,issue),sandbox,commandKind});
      }
    }
    finally{setBusy(false);}
  }
  async function persist(next:Settings){await api.savePreferences(next);setSettings(next);setMessage('Gespeichert.');}
  function organizationDraft(name:string):Entry|undefined{
    const draft=organizationDrafts.get(name);
    if(!draft)return;
    const group=settings.entries[name]?.group??'';
    const followSavedGroup=draft.entry.group===draft.group||(draft.entry.group!==''&&!groups.has(draft.entry.group));
    return {...draft.entry,group:followSavedGroup?group:draft.entry.group};
  }
  async function saveOrganization(name:string,entry:Entry){
    if(busy||!ready||inventoryBlocked)return;
    setBusy(true);setMessage('');
    setOrganizationDrafts(current=>new Map(current).set(name,{entry,group:settings.entries[name]?.group??''}));
    try{
      await persist({...settings,entries:{...settings.entries,[name]:entry}});
      setOrganizationErrors(current=>{const next=new Map(current);next.delete(name);return next;});
      setOrganizationDrafts(current=>{
        if(current.get(name)?.entry!==entry)return current;
        const next=new Map(current);next.delete(name);return next;
      });
    }catch(e){
      if(isInvalidPreferences(e)||isPreferencesReadError(e))setPreferencesError(appError(e));
      else{
        const issue=failure('organization',e);
        setOrganizationErrors(current=>new Map(current).set(name,keepFailureOrder(issue,current.get(name))));
      }
    }
    finally{setBusy(false);}
  }
  async function retryPreferences(){
    if(busy)return;
    setBusy(true);setRecreateError(null);
    try{
      const {view,...loaded}=await api.loadPreferences();
      themeState.restoreTheme(view.theme);
      columns.restoreSizes(view.columns);
      setSettings(loaded);setPreferencesLoaded(true);setPreferencesError(null);setMessage('Einstellungen geladen.');
    }catch(e){setPreferencesError(appError(e,'PREFERENCES_READ'));}
    finally{setBusy(false);}
  }
  async function recreatePreferences(){
    if(busy)return;
    const previous=recreateError;
    setBusy(true);setRecreateError(null);
    const snapshot=settingsFromSnapshot(items,settings);
    try{
      await api.recreatePreferences(snapshot,{theme,columns:columns.sizes});
      setSettings(snapshot);setPreferencesLoaded(true);setPreferencesError(null);setMessage('Einstellungen neu erstellt.');
    }catch(e){setRecreateError(keepFailureOrder(failure('recreate',e),previous));}
    finally{setBusy(false);}
  }
  function cancelGroupForm(){
    setNewGroup('');
    setParentGroup(null);
    setGroupCreateError(null);
  }
  function toggleGroupForm(){
    if(parentGroup!==null){
      cancelGroupForm();
      return;
    }
    setGroupToDelete(null);
    setParentGroup(filter.kind==='group' ? filter.group : '');
  }
  function addGroup(e:FormEvent){
    e.preventDefault();
    void saveNewGroup();
  }
  async function saveNewGroup(){
    if(busy||!ready||inventoryBlocked)return;
    const name=newGroup.trim();
    if(!name||parentGroup===null)return;
    if(groupNameExists(settings,name,parentGroup)){
      const issue=failure('group-name');
      setGroupCreateError(previous=>keepFailureOrder(issue,previous));
      return;
    }
    setBusy(true);setMessage('');
    try{
      await persist(createGroup(settings,name,parentGroup));
      cancelGroupForm();
    }catch(e){
      if(isInvalidPreferences(e)||isPreferencesReadError(e))setPreferencesError(appError(e));
      else{
        const issue=failure('group-create',e);
        setGroupCreateError(previous=>keepFailureOrder(issue,previous));
      }
    }
    finally{setBusy(false);}
  }
  async function removeGroup(name:string){
    if(busy||!ready||inventoryBlocked)return;
    setGroupToDelete(null);
    if(!groups.has(name)){
      setGroupDeleteErrors(current=>new Map([...current].filter(([id])=>groups.has(id))));
      return;
    }
    const parent=groups.get(name)?.ancestors.at(-1);
    const next=deleteGroup(settings,name);
    const remaining=new Set(next.groups);
    function keepRemaining(current:Record<string,boolean>){
      return Object.fromEntries(Object.entries(current).filter(([group])=>group===''||remaining.has(group)));
    }
    setBusy(true);setMessage('');
    try{
      await persist(next);
      setGroupDeleteErrors(current=>new Map([...current].filter(([id])=>remaining.has(id))));
      setFilter(current=>current.kind==='group'&&!remaining.has(current.group)
        ? parent&&remaining.has(parent) ? {kind:'group',group:parent} : {kind:'all'}
        : current);
      setCollapsed(keepRemaining);
      setSearchCollapsed(keepRemaining);
    }catch(e){
      if(isInvalidPreferences(e)||isPreferencesReadError(e))setPreferencesError(appError(e));
      else{
        const issue=failure('group-delete',e);
        groupDeleteFocus.current=name;
        setGroupDeleteErrors(current=>new Map(current).set(name,keepFailureOrder({...issue,title:`${issue.title}: ${groupLabel(name)}`},current.get(name))));
      }
    }
    finally{setBusy(false);}
  }
  function startSandboxDrag(event:DragEvent<HTMLButtonElement>, sandbox:Row){
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData(sandboxDragType,sandbox.name);
    setDraggedSandbox(sandbox);
  }
  function endSandboxDrag(){
    setDraggedSandbox(null);
    setDropTarget(null);
  }
  function sandboxDropProps(group:string){
    const acceptsDrop=ready&&!inventoryBlocked&&!busy&&draggedSandbox!==null&&draggedSandbox.group!==group;
    return {
      'data-drop-ready':acceptsDrop || undefined,
      'data-drop-active':(acceptsDrop&&dropTarget===group) || undefined,
      onDragOver(event:DragEvent<HTMLButtonElement>){
        if(!acceptsDrop||!event.dataTransfer.types.includes(sandboxDragType))return;
        event.preventDefault();
        event.dataTransfer.dropEffect='move';
        setDropTarget(group);
      },
      onDragLeave(event:DragEvent<HTMLButtonElement>){
        if(event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget))return;
        setDropTarget(current=>current===group?null:current);
      },
      onDrop(event:DragEvent<HTMLButtonElement>){
        if(!acceptsDrop||event.dataTransfer.getData(sandboxDragType)!==draggedSandbox?.name)return;
        event.preventDefault();
        endSandboxDrag();
        const next=moveSandbox(settings,draggedSandbox.name,group);
        if(next!==settings)void perform(()=>persist(next));
      },
    };
  }
  function start(r:Row,kind:'start'|'shell'){void perform(async()=>{await api.launch(r.name,kind);setMessage(kind==='shell'?'Shellstart angefordert.':'Terminalstart angefordert.');},kind==='shell'?'shell':'terminal',r.name);}
  function copy(r:Row,kind:'start'|'shell'){void perform(async()=>{await api.copy(command(r.name,kind));setMessage('Kopiert.');},'clipboard',r.name,kind);}
  function updateSearch(value:string){
    setSearch(value);
    setSearchCollapsed({});
  }
  function nav(f:Filter){setFilter(f);updateSearch('');if(!groupCreateError&&!busy)cancelGroupForm();setGroupToDelete(null);}
  function renderGroupForm(depth:number){
    return <form className="group-form" style={{marginInlineStart:Math.min(depth,6)*12}} onSubmit={addGroup}
      onKeyDown={event=>{
        if(event.key!=='Escape'||busy)return;
        event.preventDefault();
        cancelGroupForm();
        addGroupButton.current?.focus();
      }}>
      <input ref={groupNameInput} autoFocus value={newGroup} disabled={busy} maxLength={80}
        aria-invalid={groupCreateError?.id==='group-name'||undefined}
        aria-describedby={groupCreateError?.id==='group-name'?'group-create-feedback':undefined}
        onChange={event=>{
          const value=event.target.value;setNewGroup(value);
          if(groupCreateError?.id==='group-name'&&!groupNameExists(settings,value.trim(),parentGroup??''))setGroupCreateError(null);
        }} placeholder="Gruppenname" aria-label="Gruppenname"/>
      <button aria-label="Gruppe speichern" disabled={!ready||busy||!newGroup.trim()}><Check size={16}/></button>
    </form>;
  }
  function renderSection(section:GroupSection,depth:number){
    const {id,name,rows:entries,children,count}=section;
    const collapseState=search.trim()?searchCollapsed:collapsed;
    const setCollapseState=search.trim()?setSearchCollapsed:setCollapsed;
    const expanded=!(Object.hasOwn(collapseState,id)&&collapseState[id]);
    return <section key={id} className="group-section">
      <button className="section-title" aria-expanded={expanded}
        onClick={()=>setCollapseState(current=>({...current,[id]:expanded}))}>
        {expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
        <Folder size={16}/><span className="section-label">{name||'Ohne Gruppe'}</span><span className="count">{count}</span>
      </button>
      {expanded&&<div className="section-content" data-deep={depth>=5 || undefined}>
        {children.map(child=>renderSection(child,depth+1))}
        {entries.map(r=><button key={r.name} data-sandbox-name={r.name} className={'sandbox '+(selected===r.name?'selected':'')}
          draggable={ready&&!busy} onDragStart={event=>startSandboxDrag(event,r)} onDragEnd={endSandboxDrag}
          onClick={()=>setSelected(r.name)} onDoubleClick={()=>{if(!busy)start(r,'start');}}>
          <span className="sandbox-icon"><Box size={20}/></span>
          <span className="sandbox-name"><strong>{titleFor(r)}</strong><small>{r.label?r.name:r.agent||'Agent unbekannt'}</small></span>
          {r.favorite&&<Star size={15} className="star" fill="currentColor"/>}{status(r,true)}<ChevronRight size={16} className="muted"/>
        </button>)}
      </div>}
    </section>;
  }
  const status=(r:Row,compact=false)=>{const [label,cls]=statusFor(r.status);return <span className={'status '+cls+(compact?' compact':'')} title={compact?label:undefined} role={compact?'img':undefined} aria-label={compact?`Status: ${label}`:undefined}><i aria-hidden="true"/>{!compact&&label}</span>;};
  const notices:{id:string;error:FeedbackError;onRetry?:()=>void;retryLabel?:string;action?:FeedbackAction;compact?:boolean}[]=[];
  if(!ready)notices.push({id:'preferences-feedback',error:failure('preferences',preferencesError,{sequence:preferencesErrorSequence}),onRetry:()=>void retryPreferences(),retryLabel:'Erneut prüfen',
    action:isInvalidPreferences(preferencesError)?{
      label:'Einstellungen neu erstellen',onClick:()=>void recreatePreferences(),
      description:'Bereits geladene Gruppen, Favoriten, Anzeigenamen und Hinweise sowie die aktuelle Darstellung werden übernommen.',
    }:undefined});
  if(recreateError)notices.push({id:'preferences-create-feedback',error:recreateError});
  if(error)notices.push({id:'inventory-feedback',error:failure('inventory',error,{hasData:updatedAt!==null,sequence:inventoryErrorSequence}),onRetry:()=>window.dispatchEvent(new Event('sbx-refresh')),retryLabel:inventoryBlocked?'Erneut prüfen':undefined});
  if(columns.error&&!(preferencesError&&errorCode(columns.error)===preferencesError.code))notices.push({id:'columns-feedback',error:columns.error,onRetry:columns.retry});
  for(const entry of themeErrors)if(!(preferencesError&&entry.code===preferencesError.code))notices.push({id:`${entry.id}-feedback`,error:entry,onRetry:entry.id==='theme'?themeState.retryStorage:themeState.retryWindow});
  const actionInDetails=Boolean(!sbxUnavailable&&actionError?.sandbox&&actionError.sandbox===row?.name);
  const terminalFeedbackAboveButtons=actionInDetails&&(actionError?.error.id==='terminal'||actionError?.error.id==='shell');
  const compactClipboardFeedback=actionError?.error.id==='clipboard';
  if(actionError)notices.push({id:'action-feedback',
    error:compactClipboardFeedback&&!actionInDetails?{...actionError.error,title:`${actionError.error.title}: ${actionError.sandbox} (${actionError.commandKind==='shell'?'Shell-Befehl':'Startbefehl'})`}:actionError.error,
    onRetry:compactClipboardFeedback?undefined:actionError.retry,compact:compactClipboardFeedback});
  const missingInDetails=!sbxUnavailable&&row?missingSandboxErrors.get(row.name):undefined;
  const missingFeedbackId=(name:string)=>`sandbox-missing-feedback-${name}`;
  for(const [name,issue] of missingSandboxErrors)notices.push({id:missingFeedbackId(name),
    error:missingInDetails&&row?.name===name?issue:{...issue,title:`${issue.title}: ${name}`},
    onRetry:()=>window.dispatchEvent(new Event('sbx-refresh')),retryLabel:'Liste aktualisieren'});
  if(groupCreateError)notices.push({id:'group-create-feedback',error:groupCreateError,onRetry:groupCreateError.id==='group-name'?undefined:()=>void saveNewGroup()});
  for(const [name,issue] of groupDeleteErrors)notices.push({id:groupDeleteFeedbackId(name),error:issue,onRetry:()=>void removeGroup(name)});
  const organizationInDetails=Boolean(!sbxUnavailable&&row&&preferencesLoaded);
  for(const [name,error] of organizationErrors){
    notices.push({id:`organization-feedback-${name}`,
      error:organizationInDetails&&row?.name===name?error:{...error,title:`${error.title}: ${name}`},
      onRetry:()=>{
        const entry=organizationDraft(name);
        if(entry)void saveOrganization(name,entry);
      }});
  }
  notices.sort((a,b)=>b.error.sequence-a.error.sequence);
  useStartupWindow(themeState.windowReady&&(!loading||notices.length>0));
  const feedbackError=notices.length>0;
  const feedbackSuccess=!feedbackError&&!refreshing&&!busy&&(Boolean(message)||updatedAt!==null);
  const feedbackMessage=feedbackError ? notices.map(notice=>notice.error.title).join(' · ')
    : refreshing ? 'Sandboxes werden aktualisiert …'
    : busy ? 'Vorgang wird ausgeführt …'
    : message || (updatedAt ? `Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}` : 'Bereit');
  return <div ref={columns.appRef} style={columns.style} data-resizing={columns.resizing||undefined} data-sbx-unavailable={sbxUnavailable||undefined} data-inventory-suspended={inventorySuspended||undefined} className={'app'+(!sidebar?' sidebar-hidden':'')+(columns.detailsBelow?' details-below':'')}>
    <header className="topbar"><div className="brand"><img className="brand-icon" src={logo} alt="" width={36} height={36}/><div><strong>SBX Launcher</strong></div></div><div className="top-actions"><button className="icon-btn" title={theme==='dark'?'Helle Ansicht aktivieren':'Dunkle Ansicht aktivieren'} aria-label="Dunkle Ansicht" aria-pressed={theme==='dark'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button><button className="icon-btn" title="Seitenleiste umschalten" aria-label="Seitenleiste umschalten" onClick={()=>setSidebar(x=>!x)}><PanelLeft size={18}/></button><button onClick={()=>window.dispatchEvent(new Event('sbx-refresh'))}><RefreshCw size={15}/> Aktualisieren</button></div></header>
    <aside id="sidebar" className="sidebar" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>
      <button className={'nav '+(filter.kind==='all'?'active':'')} disabled={inventoryBlocked} onClick={()=>nav({kind:'all'})}><Layers size={17}/> Alle Sandboxes <span>{rows.length}</span></button>
      <button className={'nav '+(filter.kind==='favorites'?'active':'')} disabled={inventoryBlocked} onClick={()=>nav({kind:'favorites'})}><Star size={17}/> Favoriten <span>{rows.filter(x=>x.favorite).length}</span></button>
      <button className={'nav '+(filter.kind==='ungrouped'?'active':'')} disabled={inventoryBlocked} onClick={()=>nav({kind:'ungrouped'})} {...sandboxDropProps('')}><Box size={17}/> Ohne Gruppe <span>{groupCount('')}</span></button>
      <div className="side-section groups-heading">GRUPPEN
        <div className="group-actions">
          <button className="icon-btn" title={editingGroups?'Bearbeitung beenden':'Gruppen bearbeiten'}
            aria-label="Gruppen bearbeiten" aria-pressed={editingGroups}
            disabled={!ready||busy||(!editingGroups&&!groups.size)}
            onClick={()=>{setEditingGroups(!editingGroups);setGroupToDelete(null);}}><Pencil size={16}/></button>
          <button ref={addGroupButton} className="icon-btn" title="Neue Gruppe" aria-label="Neue Gruppe" aria-expanded={parentGroup!==null}
            disabled={!ready||busy} onClick={toggleGroupForm}><FolderPlus size={17}/></button>
        </div>
      </div>
      {notices.filter(notice=>(groupCreateInSidebar&&notice.id==='group-create-feedback')||notice.id.startsWith('group-delete-feedback-')).map(notice=><Feedback key={notice.id} {...notice}
        disabled={busy||!ready||inventoryBlocked||(notice.id==='group-create-feedback'&&(parentGroup===null||!newGroup.trim()))}/>)}
      {parentGroup===''&&renderGroupForm(0)}
      {[...groups.values()].map(g=><Fragment key={g.id}>
        <div className="sidebar-group">
          <button title={g.path} aria-label={g.path} style={{paddingInlineStart:10+Math.min(g.ancestors.length,6)*12}}
            className={'nav '+(filter.kind==='group'&&filter.group===g.id?'active':'')}
            onClick={()=>nav({kind:'group',group:g.id})} {...sandboxDropProps(g.id)}>
            <Folder size={17}/><span className="group-label">{g.name}</span><span>{groupCount(g.id)}</span>
          </button>
          {editingGroups&&<button className="icon-btn group-delete"
            title={groupToDelete===g.id?'Erneut klicken, um Gruppe und Untergruppen zu löschen':'Gruppe löschen'}
            aria-label={groupToDelete===g.id?`Löschen von ${g.path} und allen Untergruppen bestätigen`:`Gruppe ${g.path} löschen`}
            data-confirm-delete={groupToDelete===g.id||undefined}
            disabled={!ready||busy}
            onBlur={()=>setGroupToDelete(current=>current===g.id?null:current)}
            onKeyDown={event=>{if(event.key==='Escape')setGroupToDelete(null);}}
            onClick={()=>{
              if(groupToDelete===g.id)removeGroup(g.id);
              else {
                cancelGroupForm();
                setGroupToDelete(g.id);
              }
            }}><Trash2 size={15}/></button>}
        </div>
        {parentGroup===g.id&&renderGroupForm(g.ancestors.length+1)}
      </Fragment>)}
      {!settings.groups.length&&parentGroup===null&&<p className="side-empty">Noch keine Gruppen.</p>}
      <div className="sidebar-foot"><span className="live-dot"/> {running} laufend <span>·</span> {rows.length} gesamt</div>
    </aside>
    {sidebar&&<div className="column-resizer sidebar-resizer" {...columns.handleProps('sidebar')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>}
    <main ref={columns.mainRef} className="main"><div className="heading"><div><h1>{sbxUnavailable?'Alle Sandboxes':filterTitle}</h1><p>{visible.length} / {rows.length}</p></div></div>
      {(!(error&&!rows.length)||inventorySuspended)&&<div className="search" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}><Search size={18}/><input aria-label="Sandboxes suchen" placeholder="Suchen …" value={search} onChange={e=>updateSearch(e.target.value)}/>{search&&<button onClick={()=>updateSearch('')} className="icon-btn" title="Suche löschen" aria-label="Suche löschen">×</button>}</div>}
      {notices.filter(notice=>!notice.id.startsWith('group-delete-feedback-')&&(notice.id!=='action-feedback'||!actionInDetails)&&!(organizationInDetails&&notice.id===`organization-feedback-${row?.name}`)&&!(missingInDetails&&notice.id===missingFeedbackId(row!.name))&&!(groupCreateInSidebar&&notice.id==='group-create-feedback')).map(notice=><Feedback key={notice.id} {...notice} disabled={notice.id==='inventory-feedback'||notice.id.startsWith('sandbox-missing-feedback-')?refreshing:busy||(notice.id.startsWith('organization-feedback-')&&(!ready||inventoryBlocked))||(notice.id==='group-create-feedback'&&(!ready||inventoryBlocked||parentGroup===null||!newGroup.trim()))}/>)}
      {loading&&<p className="empty">Sandboxes werden geladen …</p>}
      {!loading&&!sections.length&&!error&&<div className="empty"><Box size={30}/><h3>{search?'Keine Treffer':'Keine Sandboxes'}</h3></div>}
      <div className="list" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>{sections.map(section=>renderSection(section,0))}</div>
    </main>
    <div className="column-resizer details-resizer" {...columns.handleProps('details')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>
    <aside id="details" className="details" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>{row?<><div className="detail-top">
      <div className="detail-icon"><Box size={28} aria-hidden="true"/></div>
      <div className="detail-name"><h2>{titleFor(row)}</h2>{row.label&&row.label!==row.name&&<p>{row.name}</p>}</div>
      <div className="detail-status">{status(row)}</div>
    </div><div className="detail-body"><div className="meta"><span>Agent</span><strong>{row.agent||'Unbekannt'}</strong></div><div className="meta"><span>Gruppe</span><strong>{groupLabel(row.group)||'Ohne Gruppe'}</strong></div>
      {terminalFeedbackAboveButtons&&actionError&&<Feedback id="action-feedback" error={actionError.error} onRetry={actionError.retry} disabled={busy}/>}
      {missingInDetails&&<Feedback id={missingFeedbackId(row.name)} error={missingInDetails} onRetry={()=>window.dispatchEvent(new Event('sbx-refresh'))} retryLabel="Liste aktualisieren" disabled={refreshing}/>}
      {<div className="launch-buttons"><button disabled={busy||Boolean(missingInDetails)} className="primary" onClick={()=>start(row,'start')}><Terminal size={17}/> Öffnen <ArrowUpRight size={15}/></button><button disabled={busy||Boolean(missingInDetails)} onClick={()=>start(row,'shell')}>Linux-Shell</button></div>}
      {!terminalFeedbackAboveButtons&&actionInDetails&&actionError&&<Feedback id="action-feedback" error={actionError.error} compact={compactClipboardFeedback} onRetry={compactClipboardFeedback?undefined:actionError.retry} disabled={busy}/>}
      <label className="command-label">Startbefehl</label><div className="command"><input ref={startCommandInput} readOnly aria-label="Startbefehl" aria-describedby={actionInDetails&&compactClipboardFeedback&&actionError?.commandKind==='start'?'action-feedback':undefined} value={command(row.name)} onFocus={e=>e.target.select()}/><button title="Startbefehl kopieren" aria-label="Startbefehl kopieren" disabled={busy} onClick={()=>copy(row,'start')}><Copy size={16}/></button></div>
      <label className="command-label">Shell-Befehl</label><div className="command"><input ref={shellCommandInput} readOnly aria-label="Shell-Befehl" aria-describedby={actionInDetails&&compactClipboardFeedback&&actionError?.commandKind==='shell'?'action-feedback':undefined} value={command(row.name,'shell')} onFocus={e=>e.target.select()}/><button title="Shell-Befehl kopieren" aria-label="Shell-Befehl kopieren" disabled={busy} onClick={()=>copy(row,'shell')}><Copy size={16}/></button></div>
      {preferencesLoaded?<SandboxEditor key={row.name} row={row} groups={[...groups.values()]} disabled={busy||!ready||inventoryBlocked}
        draft={organizationDraft(row.name)} error={organizationErrors.get(row.name)}
        onDraftChange={entry=>setOrganizationDrafts(current=>new Map(current).set(row.name,{entry,group:row.group}))}
        onSave={entry=>void saveOrganization(row.name,entry)}/>:null}
    </div></>:null}{(!row||sbxUnavailable)&&<div className="empty"><Box size={32}/><p>Sandbox auswählen</p></div>}</aside>
    <footer><span role="status" className="footer-feedback">{feedbackError?<AlertCircle className="feedback-error-icon" size={17} aria-hidden="true"/>:feedbackSuccess?<CheckCircle2 className="feedback-success-icon" size={17} aria-hidden="true"/>:null}<span className="footer-message" title={feedbackMessage}>{feedbackMessage}</span></span><span>v{version}{buildNumber&&` · Build ${buildNumber}`}</span></footer>
  </div>;
}
