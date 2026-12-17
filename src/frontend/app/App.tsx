/// <reference types="vite/client" />
import {useCallback,useEffect,useMemo,useState} from 'react';
import {Box,Search,Terminal,ArrowUpRight,AlertCircle,CheckCircle2} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import * as api from '../services/sbxApi';
import {filterRows,firstVisibleSandbox,groupHierarchy,groupSections,rowsFrom,sandboxTitle,type Filter,type Row,type Settings} from '../models/sandbox';

import CommandField from '../components/CommandField';
import SandboxOrganizationEditor from '../components/SandboxOrganizationEditor';
import SandboxList from '../components/SandboxList';
import SandboxStatus from '../components/SandboxStatus';
import Sidebar,{groupDeleteFeedbackId} from '../components/Sidebar';
import Toolbar from '../components/Toolbar';
import useGroupCreation from '../hooks/useGroupCreation';
import useGroupDeletion from '../hooks/useGroupDeletion';
import useInventory from '../hooks/useInventory';
import usePreferences from '../hooks/usePreferences';
import useResizableColumns from '../hooks/useResizableColumns';
import useSandboxDragAndDrop from '../hooks/useSandboxDragAndDrop';
import useSandboxMove from '../hooks/useSandboxMove';
import useSandboxOrganization from '../hooks/useSandboxOrganization';
import useTheme from '../hooks/useTheme';
import useStartupWindow from '../hooks/useStartupWindow';
import Feedback,{type FeedbackAction} from '../components/Feedback';
import {failure,keepFailureOrder,isInvalidPreferences,type FeedbackError} from '../models/feedback';
import {errorCode,type AppError} from '../models/errors';
import {inventoryAvailability} from '../models/inventoryAvailability';
import type {Theme,ViewSettings} from '../models/view';

const buildNumber=import.meta.env.VITE_BUILD_NUMBER;

type AppProps = {settings:Settings|null;initialView:ViewSettings;initialTheme:Theme;preferencesError?:AppError;initialThemeSave?:Promise<void>};
type ActionFailure = {error:FeedbackError;retry?:()=>void;sandbox?:string;commandKind?:'start'|'shell'};

export default function App({settings:initialSettings,initialView,initialTheme,preferencesError:initialPreferencesError,initialThemeSave}:AppProps){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const preferences=usePreferences({initialSettings,initialError:initialPreferencesError,busy,setBusy,setMessage});
  const {settings,loaded:preferencesLoaded,ready,error:preferencesError,recreateError,reportReadError}=preferences;
  const themeState=useTheme(initialTheme,ready,reportReadError,initialThemeSave);
  const {theme,toggleTheme,errors:themeErrors}=themeState;
  const [filter,setFilter]=useState<Filter>({kind:'all'}),[search,setSearch]=useState(''),[selected,setSelected]=useState('');
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({});
  const [actionError,setActionError]=useState<ActionFailure|null>(null);
  const [selectFirstAfterRefresh,setSelectFirstAfterRefresh]=useState(false);
  const [searchCollapsed,setSearchCollapsed]=useState<Record<string,boolean>>({});
  const [sidebar,setSidebar]=useState(true);
  const onInventoryRefreshed=useCallback((hadMissingSandboxes:boolean)=>{
    setMessage('');
    if(hadMissingSandboxes)setSelectFirstAfterRefresh(true);
  },[]);
  const {
    items,loading,refreshing,updatedAt,error,refresh,
    missingSandboxErrors,rememberMissing,isMissing,
  }=useInventory(onInventoryRefreshed);
  const availability=inventoryAvailability({
    inventoryError:error,inventoryLoaded:updatedAt!==null,preferencesError,preferencesLoaded,
  });
  const inventoryBlocked=availability!=='available';
  const inventoryHidden=availability==='unavailable';
  const inventorySuspended=availability==='suspended';
  const editing={settings,disabled:busy||!ready||inventoryBlocked,setBusy,setMessage};
  const sandboxEditing={...editing,updateEntry:preferences.updateEntry};
  const organization=useSandboxOrganization(sandboxEditing);
  const move=useSandboxMove(sandboxEditing);
  const dragAndDrop=useSandboxDragAndDrop(editing.disabled,move.moveToGroup);
  const groupCreation=useGroupCreation({...editing,addGroup:preferences.addGroup});
  const {error:groupCreateError,nameConflict}=groupCreation;
  const groups=useMemo(()=>groupHierarchy(settings),[settings]);
  const groupDeletion=useGroupDeletion({...editing,removeGroup:preferences.removeGroup,groups,setFilter,setCollapsed,setSearchCollapsed});
  const columns=useResizableColumns(sidebar,initialView.columns,ready,reportReadError);
  const rows=useMemo(()=>rowsFrom(items,settings),[items,settings]);
  const visible=useMemo(()=>filterRows(rows,filter,search,groups),[rows,filter,search,groups]);
  const sections=useMemo(()=>groupSections(groups,visible,filter,search),[groups,visible,filter,search]);
  const collapseState=search.trim()?searchCollapsed:collapsed;
  const setCollapseState=search.trim()?setSearchCollapsed:setCollapsed;
  const row=rows.find(r=>r.name===selected);
  useEffect(()=>{
    if(selectFirstAfterRefresh||!visible.some(r=>r.name===selected)){
      setSelected(firstVisibleSandbox(sections,collapseState)?.name??'');
      setSelectFirstAfterRefresh(false);
    }
  },[visible,selected,selectFirstAfterRefresh,sections,collapseState]);
  const filterTitle=filter.kind==='group'?groupLabel(filter.group):filter.kind==='all'?'Alle Sandboxes':filter.kind==='favorites'?'Favoriten':'Ohne Gruppe';
  function groupLabel(id:string){return groups.get(id)?.path ?? '';}
  async function perform(task:()=>Promise<void>,kind:'terminal'|'shell'|'clipboard',sandbox:string,commandKind?:'start'|'shell',previousError?:FeedbackError){
    if(busy)return;
    if(sandbox&&(kind==='terminal'||kind==='shell')&&isMissing(sandbox))return;
    const previous=previousError??(actionError?.sandbox===sandbox&&actionError?.commandKind===commandKind?actionError?.error:undefined);
    setBusy(true);setMessage('');setActionError(null);
    try{await task();}
    catch(e){
      const issue=keepFailureOrder(failure(kind,e),previous);
      if(issue.id==='sandbox-missing'&&sandbox){
        rememberMissing(sandbox,issue);
      }else setActionError({error:issue,retry:()=>void perform(task,kind,sandbox,commandKind,issue),sandbox,commandKind});
    }
    finally{setBusy(false);}
  }
  function restoreView(view:ViewSettings){
    themeState.restoreTheme(view.theme);
    columns.restoreSizes(view.columns);
  }
  function start(r:Row,kind:'start'|'shell'){void perform(async()=>{await api.launch(r.name,kind);setMessage(kind==='shell'?'Shellstart angefordert.':'Terminalstart angefordert.');},kind==='shell'?'shell':'terminal',r.name);}
  function copy(sandbox:string,kind:'start'|'shell',text:string){
    void perform(async()=>{await api.copy(text);setMessage('Kopiert.');},'clipboard',sandbox,kind);
  }
  function updateSearch(value:string){
    setSearch(value);
    setSearchCollapsed({});
  }
  function navigate(next:Filter){
    setFilter(next);
    updateSearch('');
  }
  const notices:{id:string;error:FeedbackError;onRetry?:()=>void;retryLabel?:string;action?:FeedbackAction;compact?:boolean}[]=[];
  if(preferencesError)notices.push({id:'preferences-feedback',error:preferencesError,onRetry:()=>void preferences.retry(restoreView),retryLabel:'Erneut prüfen',
    action:isInvalidPreferences(preferencesError)?{
      label:'Einstellungen neu erstellen',onClick:()=>void preferences.recreate(items,{theme,columns:columns.sizes}),
      description:'Bereits geladene Gruppen, Favoriten, Anzeigenamen und Hinweise sowie die aktuelle Darstellung werden übernommen.',
    }:undefined});
  if(recreateError)notices.push({id:'preferences-create-feedback',error:recreateError});
  if(error)notices.push({id:'inventory-feedback',error:failure('inventory',error,{hasData:updatedAt!==null,sequence:error.sequence}),onRetry:refresh,retryLabel:'Erneut prüfen'});
  if(columns.error&&!(preferencesError&&errorCode(columns.error)===preferencesError.code))notices.push({id:'columns-feedback',error:columns.error,onRetry:columns.retry});
  for(const entry of themeErrors)if(!(preferencesError&&entry.code===preferencesError.code))notices.push({id:`${entry.id}-feedback`,error:entry,onRetry:entry.id==='theme'?themeState.retryStorage:themeState.retryWindow});
  if(move.error)notices.push({id:'move-feedback',error:move.error,onRetry:move.retry});
  const actionInDetails=Boolean(!inventoryHidden&&actionError?.sandbox&&actionError.sandbox===row?.name);
  const terminalFeedbackAboveButtons=actionInDetails&&(actionError?.error.id==='terminal'||actionError?.error.id==='shell');
  const compactClipboardFeedback=actionError?.error.id==='clipboard';
  const copyFailure=actionInDetails&&compactClipboardFeedback?actionError:null;
  if(actionError)notices.push({id:'action-feedback',
    error:compactClipboardFeedback&&!actionInDetails?{...actionError.error,title:`${actionError.error.title}: ${actionError.sandbox} (${actionError.commandKind==='shell'?'Shell-Befehl':'Startbefehl'})`}:actionError.error,
    onRetry:compactClipboardFeedback?undefined:actionError.retry,compact:compactClipboardFeedback});
  const missingInDetails=!inventoryHidden&&row?missingSandboxErrors.get(row.name):undefined;
  const missingFeedbackId=(name:string)=>`sandbox-missing-feedback-${name}`;
  for(const [name,issue] of missingSandboxErrors)notices.push({id:missingFeedbackId(name),
    error:missingInDetails&&row?.name===name?issue:{...issue,title:`${issue.title}: ${name}`},
    onRetry:refresh,retryLabel:'Liste aktualisieren'});
  if(groupCreateError)notices.push({id:'group-create-feedback',error:groupCreateError,onRetry:nameConflict?undefined:groupCreation.save});
  for(const [groupId,issue] of groupDeletion.errors)notices.push({id:groupDeleteFeedbackId(groupId),error:issue,onRetry:()=>void groupDeletion.retry(groupId)});
  const organizationInDetails=Boolean(!inventoryHidden&&row&&preferencesLoaded);
  for(const [name,error] of organization.errors){
    notices.push({id:`organization-feedback-${name}`,
      error:organizationInDetails&&row?.name===name?error:{...error,title:`${error.title}: ${name}`},
      onRetry:()=>void organization.save(name)});
  }
  notices.sort((a,b)=>b.error.sequence-a.error.sequence);
  function isSidebarNotice({id}:{id:string}){
    return id.startsWith('group-delete-feedback-')||(id==='group-create-feedback'&&sidebar&&!inventoryBlocked);
  }
  useStartupWindow(themeState.windowReady&&(!loading||notices.length>0));
  const feedbackError=notices.length>0;
  const feedbackSuccess=!feedbackError&&!refreshing&&!busy&&(Boolean(message)||updatedAt!==null);
  const feedbackMessage=feedbackError ? notices.map(notice=>notice.error.title).join(' · ')
    : refreshing ? 'Sandboxes werden aktualisiert …'
    : busy ? 'Vorgang wird ausgeführt …'
    : message || (updatedAt ? `Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}` : 'Bereit');
  return <div ref={columns.appRef} style={columns.style} data-resizing={columns.resizing||undefined} data-sbx-unavailable={inventoryHidden||undefined} data-inventory-suspended={inventorySuspended||undefined} className={'app'+(!sidebar?' sidebar-hidden':'')+(columns.detailsBelow?' details-below':'')}>
    <Toolbar theme={theme} onToggleTheme={toggleTheme}
      onToggleSidebar={()=>setSidebar(current=>!current)} onRefresh={refresh}/>
    <Sidebar rows={rows} groups={groups} filter={filter} onNavigate={navigate}
      dropProps={dragAndDrop.dropProps} groupCreation={groupCreation} groupDeletion={groupDeletion}
      notices={notices.filter(isSidebarNotice)} visible={sidebar} availability={availability} ready={ready} busy={busy}/>
    {sidebar&&<div className="column-resizer sidebar-resizer" {...columns.handleProps('sidebar')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>}
    <main ref={columns.mainRef} className="main"><div className="heading"><div><h1>{inventoryHidden?'Alle Sandboxes':filterTitle}</h1><p>{visible.length} / {rows.length}</p></div></div>
      {!inventoryHidden&&<div className="search" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}><Search size={18}/><input aria-label="Sandboxes suchen" placeholder="Suchen …" value={search} onChange={e=>updateSearch(e.target.value)}/>{search&&<button onClick={()=>updateSearch('')} className="icon-btn" title="Suche löschen" aria-label="Suche löschen">×</button>}</div>}
      {notices.filter(notice=>!isSidebarNotice(notice)&&(notice.id!=='action-feedback'||!actionInDetails)&&!(organizationInDetails&&notice.id===`organization-feedback-${row?.name}`)&&!(missingInDetails&&notice.id===missingFeedbackId(row!.name))).map(notice=><Feedback key={notice.id} {...notice} disabled={notice.id==='inventory-feedback'||notice.id.startsWith('sandbox-missing-feedback-')?refreshing:busy||(notice.id==='action-feedback'&&inventoryBlocked)||((notice.id==='move-feedback'||notice.id.startsWith('organization-feedback-'))&&editing.disabled)||(notice.id==='group-create-feedback'&&!groupCreation.canSave)}/>)}
      {loading&&<p className="empty">Sandboxes werden geladen …</p>}
      {!loading&&!sections.length&&!error&&<div className="empty"><Box size={30}/><h3>{search?'Keine Treffer':'Keine Sandboxes'}</h3></div>}
      <SandboxList sections={sections} selected={selected} collapsed={collapseState}
        suspended={inventorySuspended} draggable={ready&&!busy}
        onCollapseChange={(id,value)=>setCollapseState(current=>({...current,[id]:value}))}
        onSelect={setSelected} onOpen={row=>start(row,'start')}
        onDragStart={dragAndDrop.onDragStart} onDragEnd={dragAndDrop.onDragEnd}/>
    </main>
    <div className="column-resizer details-resizer" {...columns.handleProps('details')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>
    <aside id="details" className="details" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>{row?<><div className="detail-top">
      <div className="detail-icon"><Box size={28} aria-hidden="true"/></div>
      <div className="detail-name"><h2>{sandboxTitle(row)}</h2>{row.label&&row.label!==row.name&&<p>{row.name}</p>}</div>
      <div className="detail-status"><SandboxStatus status={row.status}/></div>
    </div><div className="detail-body"><div className="meta"><span>Agent</span><strong>{row.agent||'Unbekannt'}</strong></div><div className="meta"><span>Gruppe</span><strong>{groupLabel(row.group)||'Ohne Gruppe'}</strong></div>
      {terminalFeedbackAboveButtons&&actionError&&<Feedback id="action-feedback" error={actionError.error} onRetry={actionError.retry} disabled={busy}/>}
      {missingInDetails&&<Feedback id={missingFeedbackId(row.name)} error={missingInDetails} onRetry={refresh} retryLabel="Liste aktualisieren" disabled={refreshing}/>}
      {<div className="launch-buttons"><button disabled={busy||Boolean(missingInDetails)} className="primary" onClick={()=>start(row,'start')}><Terminal size={17}/> Öffnen <ArrowUpRight size={15}/></button><button disabled={busy||Boolean(missingInDetails)} onClick={()=>start(row,'shell')}>Linux-Shell</button></div>}
      {!terminalFeedbackAboveButtons&&actionInDetails&&actionError&&<Feedback id="action-feedback" error={actionError.error} compact={compactClipboardFeedback} onRetry={compactClipboardFeedback?undefined:actionError.retry} disabled={busy}/>}
      {(['start','shell'] as const).map(kind=><CommandField key={kind} sandbox={row.name} kind={kind}
        disabled={busy} suspended={inventorySuspended}
        copyError={copyFailure?.commandKind===kind?copyFailure.error:undefined}
        onCopy={text=>copy(row.name,kind,text)}/>)}
      {preferencesLoaded?<SandboxOrganizationEditor key={row.name} row={row} groups={[...groups.values()]} disabled={editing.disabled}
        entry={organization.entryFor(row.name)} error={organization.errors.get(row.name)}
        onChange={entry=>organization.update(row.name,entry)}
        onSave={()=>void organization.save(row.name)}/>:null}
    </div></>:null}{(!row||inventoryHidden)&&<div className="empty"><Box size={32}/><p>Sandbox auswählen</p></div>}</aside>
    <footer><span role="status" className="footer-feedback">{feedbackError?<AlertCircle className="feedback-error-icon" size={17} aria-hidden="true"/>:feedbackSuccess?<CheckCircle2 className="feedback-success-icon" size={17} aria-hidden="true"/>:null}<span className="footer-message" title={feedbackMessage}>{feedbackMessage}</span></span><span>v{version}{buildNumber&&` · Build ${buildNumber}`}</span></footer>
  </div>;
}
