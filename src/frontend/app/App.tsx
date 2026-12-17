/// <reference types="vite/client" />
import {useCallback,useEffect,useMemo,useState} from 'react';
import {Box,Search,Terminal,ArrowUpRight,AlertCircle,CheckCircle2} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import {filterRows,firstVisibleSandbox,groupHierarchy,groupSections,rowsFrom,sandboxTitle,type Filter,type Settings} from '../models/sandbox';

import CommandField from '../components/CommandField';
import SandboxOrganizationEditor from '../components/SandboxOrganizationEditor';
import SandboxList from '../components/SandboxList';
import SandboxStatus from '../components/SandboxStatus';
import Sidebar from '../components/Sidebar';
import Toolbar from '../components/Toolbar';
import useGroupCreation from '../hooks/useGroupCreation';
import useGroupDeletion from '../hooks/useGroupDeletion';
import useInventory from '../hooks/useInventory';
import usePreferences from '../hooks/usePreferences';
import useResizableColumns from '../hooks/useResizableColumns';
import useSandboxClipboard from '../hooks/useSandboxClipboard';
import useSandboxDragAndDrop from '../hooks/useSandboxDragAndDrop';
import useSandboxLaunch from '../hooks/useSandboxLaunch';
import useSandboxMove from '../hooks/useSandboxMove';
import useSandboxOrganization from '../hooks/useSandboxOrganization';
import useTheme from '../hooks/useTheme';
import useStartupWindow from '../hooks/useStartupWindow';
import Feedback from '../components/Feedback';
import type {AppError} from '../models/errors';
import {buildNotices} from '../models/notices';
import {inventoryAvailability} from '../models/inventoryAvailability';
import type {Theme,ViewSettings} from '../models/view';

const buildNumber=import.meta.env.VITE_BUILD_NUMBER;

type AppProps = {settings:Settings|null;initialView:ViewSettings;initialTheme:Theme;preferencesError?:AppError;initialThemeSave?:Promise<void>};

export default function App({settings:initialSettings,initialView,initialTheme,preferencesError:initialPreferencesError,initialThemeSave}:AppProps){
  const [preferencesBusy,setPreferencesBusy]=useState(false);
  const [message,setMessage]=useState('');
  const preferences=usePreferences({initialSettings,initialError:initialPreferencesError,busy:preferencesBusy,setBusy:setPreferencesBusy,setMessage});
  const {settings,loaded:preferencesLoaded,ready,error:preferencesError,recreateError,reportReadError}=preferences;
  const themeState=useTheme(initialTheme,ready,reportReadError,initialThemeSave);
  const {theme,toggleTheme}=themeState;
  const [filter,setFilter]=useState<Filter>({kind:'all'}),[search,setSearch]=useState(''),[selected,setSelected]=useState('');
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({});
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
  const launchOptions={disabled:inventoryBlocked,isMissing,rememberMissing,setMessage};
  const terminal=useSandboxLaunch('start',launchOptions);
  const shell=useSandboxLaunch('shell',launchOptions);
  const clipboard=useSandboxClipboard({disabled:inventoryBlocked,setMessage});
  const editing={settings,disabled:preferencesBusy||!ready||inventoryBlocked,setBusy:setPreferencesBusy,setMessage};
  const sandboxEditing={...editing,updateEntry:preferences.updateEntry};
  const organization=useSandboxOrganization(sandboxEditing);
  const move=useSandboxMove(sandboxEditing);
  const dragAndDrop=useSandboxDragAndDrop(editing.disabled,move.moveToGroup);
  const groupCreation=useGroupCreation({...editing,addGroup:preferences.addGroup});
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
  function restoreView(view:ViewSettings){
    themeState.restoreTheme(view.theme);
    columns.restoreSizes(view.columns);
  }
  function updateSearch(value:string){
    setSearch(value);
    setSearchCollapsed({});
  }
  function navigate(next:Filter){
    setFilter(next);
    updateSearch('');
  }
  const notices=buildNotices({
    availability,sidebarVisible:sidebar,selectedSandbox:row?.name,editingDisabled:editing.disabled,
    preferences:{
      error:preferencesError,recreateError,loaded:preferencesLoaded,busy:preferencesBusy,
      retry:()=>void preferences.retry(restoreView),
      recreate:()=>void preferences.recreate(items,{theme,columns:columns.sizes}),
    },
    inventory:{error,loaded:updatedAt!==null,refreshing,refresh,missingSandboxErrors},
    theme:themeState,columns,move,launches:[terminal,shell],clipboardError:clipboard.error,
    groupCreation,groupDeletion,organization,
  });
  const feedbackError=notices.all.length>0;
  useStartupWindow(themeState.windowReady&&(!loading||feedbackError));
  const busy=preferencesBusy||terminal.busy||shell.busy||clipboard.busy;
  const launchBlocked=inventoryBlocked||missingSandboxErrors.has(selected);
  const feedbackSuccess=!feedbackError&&!refreshing&&!busy&&(Boolean(message)||updatedAt!==null);
  const feedbackMessage=feedbackError ? notices.all.map(notice=>notice.error.title).join(' · ')
    : refreshing ? 'Sandboxes werden aktualisiert …'
    : busy ? 'Vorgang wird ausgeführt …'
    : message || (updatedAt ? `Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}` : 'Bereit');
  return <div ref={columns.appRef} style={columns.style} data-resizing={columns.resizing||undefined} data-sbx-unavailable={inventoryHidden||undefined} data-inventory-suspended={inventorySuspended||undefined} className={'app'+(!sidebar?' sidebar-hidden':'')+(columns.detailsBelow?' details-below':'')}>
    <Toolbar theme={theme} onToggleTheme={toggleTheme}
      onToggleSidebar={()=>setSidebar(current=>!current)} onRefresh={refresh}/>
    <Sidebar rows={rows} groups={groups} filter={filter} onNavigate={navigate}
      dropProps={dragAndDrop.dropProps} groupCreation={groupCreation} groupDeletion={groupDeletion}
      notices={notices.sidebar} visible={sidebar} availability={availability} ready={ready} busy={preferencesBusy}/>
    {sidebar&&<div className="column-resizer sidebar-resizer" {...columns.handleProps('sidebar')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>}
    <main ref={columns.mainRef} className="main"><div className="heading"><div><h1>{inventoryHidden?'Alle Sandboxes':filterTitle}</h1><p>{visible.length} / {rows.length}</p></div></div>
      {!inventoryHidden&&<div className="search" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}><Search size={18}/><input aria-label="Sandboxes suchen" placeholder="Suchen …" value={search} onChange={e=>updateSearch(e.target.value)}/>{search&&<button onClick={()=>updateSearch('')} className="icon-btn" title="Suche löschen" aria-label="Suche löschen">×</button>}</div>}
      {notices.main.map(notice=><Feedback key={notice.id} {...notice}/>)}
      {loading&&<p className="empty">Sandboxes werden geladen …</p>}
      {!loading&&!sections.length&&!error&&<div className="empty"><Box size={30}/><h3>{search?'Keine Treffer':'Keine Sandboxes'}</h3></div>}
      <SandboxList sections={sections} selected={selected} collapsed={collapseState}
        suspended={inventorySuspended} draggable={ready&&!preferencesBusy}
        onCollapseChange={(id,value)=>setCollapseState(current=>({...current,[id]:value}))}
        onSelect={setSelected} onOpen={row=>void terminal.start(row.name)}
        onDragStart={dragAndDrop.onDragStart} onDragEnd={dragAndDrop.onDragEnd}/>
    </main>
    <div className="column-resizer details-resizer" {...columns.handleProps('details')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>
    <aside id="details" className="details" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>{row?<><div className="detail-top">
      <div className="detail-icon"><Box size={28} aria-hidden="true"/></div>
      <div className="detail-name"><h2>{sandboxTitle(row)}</h2>{row.label&&row.label!==row.name&&<p>{row.name}</p>}</div>
      <div className="detail-status"><SandboxStatus status={row.status}/></div>
    </div><div className="detail-body"><div className="meta"><span>Agent</span><strong>{row.agent||'Unbekannt'}</strong></div><div className="meta"><span>Gruppe</span><strong>{groupLabel(row.group)||'Ohne Gruppe'}</strong></div>
      {notices.launch.map(notice=><Feedback key={notice.id} {...notice}/>)}
      <div className="launch-buttons">
        <button disabled={launchBlocked||terminal.busy} className="primary" onClick={()=>void terminal.start(row.name)}><Terminal size={17}/> Öffnen <ArrowUpRight size={15}/></button>
        <button disabled={launchBlocked||shell.busy} onClick={()=>void shell.start(row.name)}>Linux-Shell</button>
      </div>
      {notices.clipboard&&<Feedback {...notices.clipboard}/>}
      {(['start','shell'] as const).map(kind=><CommandField key={kind} sandbox={row.name} kind={kind}
        disabled={clipboard.busy||inventoryBlocked} suspended={inventorySuspended}
        copyError={notices.clipboard?.error.commandKind===kind?notices.clipboard.error:undefined}
        onCopy={text=>void clipboard.copy(row.name,kind,text)}/>)}
      {preferencesLoaded?<SandboxOrganizationEditor key={row.name} row={row} groups={[...groups.values()]} disabled={editing.disabled}
        entry={organization.entryFor(row.name)} notice={notices.organization}
        onChange={entry=>organization.update(row.name,entry)}
        onSave={()=>void organization.save(row.name)}/>:null}
    </div></>:null}{(!row||inventoryHidden)&&<div className="empty"><Box size={32}/><p>Sandbox auswählen</p></div>}</aside>
    <footer><span role="status" className="footer-feedback">{feedbackError?<AlertCircle className="feedback-error-icon" size={17} aria-hidden="true"/>:feedbackSuccess?<CheckCircle2 className="feedback-success-icon" size={17} aria-hidden="true"/>:null}<span className="footer-message" title={feedbackMessage}>{feedbackMessage}</span></span><span>v{version}{buildNumber&&` · Build ${buildNumber}`}</span></footer>
  </div>;
}
