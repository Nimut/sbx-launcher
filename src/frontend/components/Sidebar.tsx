import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {Box,Folder,FolderPlus,Layers,PanelLeftClose,PanelLeftOpen,Pencil,Star,Trash2} from 'lucide-react';
import type useGroupCreation from '../hooks/useGroupCreation';
import type useGroupDeletion from '../hooks/useGroupDeletion';
import type useSandboxDragAndDrop from '../hooks/useSandboxDragAndDrop';
import type {InventoryAvailability} from '../models/inventoryAvailability';
import {groupDeleteFeedbackId,type Notice} from '../models/notices';
import type {Filter,Group,Row} from '../models/sandbox';
import Feedback from './Feedback';
import GroupCreationForm from './GroupCreationForm';

type SidebarContentProps = {
  rows:readonly Row[];
  groups:ReadonlyMap<string,Group>;
  filter:Filter;
  onNavigate:(filter:Filter)=>void;
  dropProps:ReturnType<typeof useSandboxDragAndDrop>['dropProps'];
  groupCreation:ReturnType<typeof useGroupCreation>;
  groupDeletion:ReturnType<typeof useGroupDeletion>;
  notices:readonly Notice[];
  visible:boolean;
  availability:InventoryAvailability;
  ready:boolean;
  busy:boolean;
};

export default function Sidebar({onToggle,...props}:SidebarContentProps & {onToggle:()=>void}) {
  const {visible}=props;
  return <aside className="sidebar-panel" aria-label="Sandboxes">
    <div className="sidebar-heading">
      {visible&&<h2>Sandboxes</h2>}
      <button className="icon-btn" title={visible?'Seitenleiste einklappen':'Seitenleiste ausklappen'}
        aria-label="Seitenleiste umschalten" aria-controls="sidebar" aria-expanded={visible} onClick={onToggle}>
        {visible?<PanelLeftClose size={18}/>:<PanelLeftOpen size={18}/>}
      </button>
    </div>
    <SidebarContent {...props}/>
  </aside>;
}

function SidebarContent({
  rows,groups,filter,onNavigate,dropProps,groupCreation,groupDeletion,notices,
  visible,availability,ready,busy,
}:SidebarContentProps) {
  const sidebarRef=useRef<HTMLElement>(null);
  const addGroupButton=useRef<HTMLButtonElement>(null);
  const groupNameInput=useRef<HTMLInputElement>(null);
  const [editingGroups,setEditingGroups]=useState(false);
  const {parent:parentGroup,error:groupCreateError,nameConflict}=groupCreation;
  const {pendingId:groupToDelete,errors:groupDeleteErrors,lastFailedId}=groupDeletion;
  const inventoryBlocked=availability!=='available';
  const inventorySuspended=availability==='suspended';
  const groupActionsDisabled=!ready||busy;

  useEffect(()=>{
    if(groupCreateError&&visible&&!inventoryBlocked){
      sidebarRef.current?.querySelector('#group-create-feedback')?.scrollIntoView({block:'nearest',inline:'nearest'});
      if(nameConflict)groupNameInput.current?.focus();
    }
  },[groupCreateError,visible,inventoryBlocked,nameConflict]);

  useEffect(()=>{
    if(lastFailedId&&visible){
      sidebarRef.current?.querySelector(`[id="${groupDeleteFeedbackId(lastFailedId)}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  },[groupDeleteErrors,lastFailedId,visible]);

  const {counts,favorites,running}=useMemo(()=>{
    const counts=new Map<string,number>();
    let favorites=0,running=0;
    for(const row of rows){
      if(row.favorite)favorites++;
      if(row.status.toLowerCase()==='running')running++;
      for(const id of [row.group,...(groups.get(row.group)?.ancestors ?? [])]){
        counts.set(id,(counts.get(id) ?? 0)+1);
      }
    }
    return {counts,favorites,running};
  },[rows,groups]);

  function navigate(next:Filter) {
    onNavigate(next);
    if(!groupCreateError&&!busy)groupCreation.cancel();
    groupDeletion.cancel();
  }

  function toggleGroupForm() {
    if(parentGroup===null)groupDeletion.cancel();
    groupCreation.toggle(filter);
  }

  const groupFormProps={
    inputRef:groupNameInput,name:groupCreation.name,busy,canSave:groupCreation.canSave,nameConflict,
    onNameChange:groupCreation.changeName,onSave:groupCreation.save,
    onCancel:()=>{
      groupCreation.cancel();
      addGroupButton.current?.focus();
    },
  };

  return <nav ref={sidebarRef} id="sidebar" className="sidebar" inert={inventorySuspended||undefined} aria-disabled={inventorySuspended||undefined}>
    <button className={'nav '+(filter.kind==='all'?'active':'')} disabled={inventoryBlocked}
      onClick={()=>navigate({kind:'all'})}>
      <Layers size={17}/> Alle <span>{rows.length}</span>
    </button>
    <button className={'nav '+(filter.kind==='favorites'?'active':'')} disabled={inventoryBlocked}
      onClick={()=>navigate({kind:'favorites'})}>
      <Star size={17}/> Favoriten <span>{favorites}</span>
    </button>
    <button className={'nav '+(filter.kind==='ungrouped'?'active':'')} disabled={inventoryBlocked}
      onClick={()=>navigate({kind:'ungrouped'})} {...dropProps('')}>
      <Box size={17}/> Ohne Gruppe <span>{counts.get('') ?? 0}</span>
    </button>
    <div className="side-section groups-heading">GRUPPEN
      <div className="group-actions">
        <button className="icon-btn" title={editingGroups?'Bearbeitung beenden':'Gruppen bearbeiten'}
          aria-label="Gruppen bearbeiten" aria-pressed={editingGroups}
          disabled={groupActionsDisabled||(!editingGroups&&!groups.size)}
          onClick={()=>{setEditingGroups(!editingGroups);groupDeletion.cancel();}}><Pencil size={18}/></button>
        <button ref={addGroupButton} className="icon-btn" title="Neue Gruppe" aria-label="Neue Gruppe" aria-expanded={parentGroup!==null}
          disabled={groupActionsDisabled} onClick={toggleGroupForm}><FolderPlus size={18}/></button>
      </div>
    </div>
    {notices.map(notice=><Feedback key={notice.id} {...notice}/>)}
    {parentGroup===''&&<GroupCreationForm {...groupFormProps} depth={0}/>}
    {[...groups.values()].map(g=><Fragment key={g.id}>
      <div className="sidebar-group">
        <button title={g.path} aria-label={g.path} style={{paddingInlineStart:10+Math.min(g.ancestors.length,6)*12}}
          className={'nav '+(filter.kind==='group'&&filter.group===g.id?'active':'')}
          onClick={()=>navigate({kind:'group',group:g.id})} {...dropProps(g.id)}>
          <Folder size={17}/><span className="group-label">{g.name}</span><span>{counts.get(g.id) ?? 0}</span>
        </button>
        {editingGroups&&<button className="icon-btn group-delete"
          title={groupToDelete===g.id?'Erneut klicken, um Gruppe und Untergruppen zu löschen':'Gruppe löschen'}
          aria-label={groupToDelete===g.id?`Löschen von ${g.path} und allen Untergruppen bestätigen`:`Gruppe ${g.path} löschen`}
          data-confirm-delete={groupToDelete===g.id||undefined}
          disabled={groupActionsDisabled}
          onBlur={()=>groupDeletion.cancel(g.id)}
          onKeyDown={event=>{if(event.key==='Escape')groupDeletion.cancel();}}
          onClick={()=>{groupCreation.cancel();groupDeletion.request(g.id);}}><Trash2 size={18}/></button>}
      </div>
      {parentGroup===g.id&&<GroupCreationForm {...groupFormProps} depth={g.ancestors.length+1}/>}
    </Fragment>)}
    {!groups.size&&parentGroup===null&&<p className="side-empty">Noch keine Gruppen.</p>}
    <div className="sidebar-foot"><span className="live-dot"/> {running} laufend <span>·</span> {rows.length} gesamt</div>
  </nav>;
}
