import {useCallback,useEffect,useMemo,useState} from 'react';
import {Box,Search} from 'lucide-react';
import {filterRows,firstVisibleSandbox,groupHierarchy,groupSections,rowsFrom,type Filter,type Settings} from '../models/sandbox';

import Feedback from '../components/Feedback';
import Footer from '../components/Footer';
import SandboxCreationDialog from '../components/SandboxCreationDialog';
import SandboxDetails from '../components/SandboxDetails';
import SandboxList from '../components/SandboxList';
import Sidebar from '../components/Sidebar';
import Toolbar from '../components/Toolbar';
import useGroupCreation from '../hooks/useGroupCreation';
import useGroupDeletion from '../hooks/useGroupDeletion';
import useInventory from '../hooks/useInventory';
import usePreferences from '../hooks/usePreferences';
import useResizableColumns from '../hooks/useResizableColumns';
import useSandboxClipboard from '../hooks/useSandboxClipboard';
import useSandboxCreation from '../hooks/useSandboxCreation';
import useSandboxDragAndDrop from '../hooks/useSandboxDragAndDrop';
import useSandboxLaunch from '../hooks/useSandboxLaunch';
import useSandboxMove from '../hooks/useSandboxMove';
import useSandboxOrganization from '../hooks/useSandboxOrganization';
import useTheme from '../hooks/useTheme';
import useStartupWindow from '../hooks/useStartupWindow';
import type {AppError} from '../models/errors';
import {buildNotices} from '../models/notices';
import {inventoryAvailability} from '../models/inventoryAvailability';
import type {Theme,ViewSettings} from '../models/view';

type AppProps = {settings:Settings|null;initialView:ViewSettings;initialTheme:Theme;preferencesError?:AppError;initialThemeSave?:Promise<void>};

export default function App({settings:initialSettings,initialView,initialTheme,preferencesError:initialPreferencesError,initialThemeSave}:AppProps){
  const [message,setMessage]=useState('');
  const preferences=usePreferences({initialSettings,initialError:initialPreferencesError,setMessage});
  const {settings,loaded:preferencesLoaded,ready,busy:preferencesBusy,error:preferencesError,recreateError,reportReadError}=preferences;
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
    items,loading,refreshSource,updatedAt,error,refresh,refreshAfterChange,
    missingSandboxErrors,rememberMissing,isMissing,reportInventoryError,
  }=useInventory(onInventoryRefreshed);
  const availability=inventoryAvailability({
    inventoryError:error,inventoryLoaded:updatedAt!==null,preferencesError,preferencesLoaded,
  });
  const inventoryBlocked=availability!=='available';
  const inventoryHidden=availability==='unavailable';
  const inventorySuspended=availability==='suspended';
  const launchOptions={disabled:inventoryBlocked,isMissing,rememberMissing,reportInventoryError,setMessage};
  const terminal=useSandboxLaunch('start',launchOptions);
  const shell=useSandboxLaunch('shell',launchOptions);
  const clipboard=useSandboxClipboard({disabled:inventoryBlocked,setMessage});
  const editing={settings,disabled:preferencesBusy||!ready||inventoryBlocked,setActivity:preferences.setActivity,setMessage};
  const sandboxEditing={...editing,updateEntry:preferences.updateEntry};
  const organization=useSandboxOrganization(sandboxEditing);
  const creation=useSandboxCreation({
    disabled:loading||inventoryBlocked,items,refreshAfterChange,reportInventoryError,setMessage,
    editingDisabled:editing.disabled,saveInitialLabel:organization.saveInitialLabel,
  });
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
  const filterTitle=filter.kind==='group'?(groups.get(filter.group)?.path ?? ''):filter.kind==='all'?'Alle Sandboxes':filter.kind==='favorites'?'Favoriten':'Ohne Gruppe';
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
    availability,selectedSandbox:row?.name,editingDisabled:editing.disabled,
    preferences:{
      error:preferencesError,recreateError,loaded:preferencesLoaded,busy:preferencesBusy,
      retry:()=>void preferences.retry(restoreView),
      recreate:()=>void preferences.recreate(items,{theme,columns:columns.sizes}),
    },
    inventory:{error,loaded:updatedAt!==null,refreshing:refreshSource!==null,refresh,missingSandboxErrors},
    theme:themeState,columns,move,launches:[terminal,shell],clipboardError:clipboard.error,
    sandboxCreation:creation,groupCreation,groupDeletion,organization,
  });
  useStartupWindow(themeState.windowReady&&(!loading||notices.all.length>0));
  return <div ref={columns.appRef} style={columns.style} data-resizing={columns.resizing||undefined} data-sbx-unavailable={inventoryHidden||undefined} data-inventory-suspended={inventorySuspended||undefined} className={'app'+(!sidebar?' sidebar-hidden':'')+(columns.detailsBelow?' details-below':'')}>
    <Toolbar onRefresh={refresh} onNewSandbox={creation.open} creationDisabled={creation.disabled}
      creating={creation.creating!==undefined} creationFailed={creation.failed}/>
    {creation.editing&&<SandboxCreationDialog draft={creation.draft} disabled={creation.disabled}
      onClose={creation.close} onSubmit={creation.submit}/>}
    <Sidebar rows={rows} groups={groups} filter={filter} onNavigate={navigate}
      dropProps={dragAndDrop.dropProps} groupCreation={groupCreation} groupDeletion={groupDeletion}
      notices={notices.sidebar} visible={sidebar} onToggle={()=>setSidebar(current=>!current)}
      availability={availability} ready={ready} busy={preferencesBusy}/>
    {sidebar&&<div className="column-resizer sidebar-resizer" {...columns.handleProps('sidebar')} inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}/>}
    <main ref={columns.mainRef} className="main">
      <h1 className="heading">{inventoryHidden?'Alle Sandboxes':filterTitle}</h1>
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
    <SandboxDetails row={row} groups={groups} availability={availability} missing={missingSandboxErrors.has(selected)}
      terminal={terminal} shell={shell} clipboard={clipboard} notices={notices}
      organization={preferencesLoaded?organization:null} editingDisabled={editing.disabled}/>
    <Footer theme={theme} onToggleTheme={toggleTheme} latestNotice={notices.all[0]} message={message} updatedAt={updatedAt}
      creating={creation.creating} refreshSource={refreshSource} preferenceActivity={preferences.activity}
      terminalBusy={terminal.busy} shellBusy={shell.busy} copying={clipboard.copying}
      savingTheme={themeState.saving} applyingWindow={themeState.applyingWindow} savingColumns={columns.saving}/>
  </div>;
}
