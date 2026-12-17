import {useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import appConfig from '../../app-config.json' with {type:'json'};
import type {Entry, Group, Row} from '../models/sandbox';
import type {FeedbackError} from '../models/feedback';
import Feedback from './Feedback';

export default function SandboxOrganizationEditor({row,groups,disabled,draft,error,onDraftChange,onSave}:{row:Row;groups:Group[];disabled:boolean;draft?:Entry;error?:FeedbackError;onDraftChange:(entry:Entry)=>void;onSave:(entry:Entry)=>void}) {
  const formRef=useRef<HTMLFormElement>(null);
  const [entry,setEntry]=useState<Entry>(draft??{label:row.label,group:row.group,favorite:row.favorite,note:row.note});
  const [savedGroup,setSavedGroup]=useState(row.group);
  const missingGroup=entry.group!==''&&!groups.some(group=>group.id===entry.group);
  if(savedGroup!==row.group||missingGroup){
    setSavedGroup(row.group);
    if(entry.group===savedGroup||missingGroup)setEntry({...entry,group:row.group});
  }
  useEffect(()=>{
    if(error)formRef.current?.querySelector('button[type="submit"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[error]);
  function update(next:Entry){setEntry(next);onDraftChange(next);}
  const dirty=entry.label!==row.label||entry.group!==row.group||entry.favorite!==row.favorite||entry.note!==row.note;
  return <form ref={formRef} className="editor" onSubmit={e=>{e.preventDefault();onSave(entry);}}>
    <h3>Organisation</h3>
    <label>Anzeigename<input value={entry.label} maxLength={appConfig.inputLimits.displayName} placeholder={row.name} onChange={e=>update({...entry,label:e.target.value})}/></label>
    <label>Gruppe<select value={entry.group} onChange={e=>update({...entry,group:e.target.value})}><option value="">Ohne Gruppe</option>{groups.map(g=><option key={g.id} value={g.id}>{g.path}</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={entry.favorite} onChange={e=>update({...entry,favorite:e.target.checked})}/> Favorit</label>
    <label>Notizen<textarea rows={4} maxLength={appConfig.inputLimits.note} value={entry.note} onChange={e=>update({...entry,note:e.target.value})}/></label>
    {error&&<Feedback id={`organization-feedback-${row.name}`} error={error} onRetry={()=>onSave(entry)} disabled={disabled}/>}
    <button type="submit" className="primary" disabled={!dirty||disabled}><Check size={16}/> Speichern</button>
    {dirty&&<span className="muted tiny">Ungespeicherte Änderungen</span>}
  </form>;
}
