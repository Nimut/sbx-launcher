import {useEffect,useRef} from 'react';
import {Check} from 'lucide-react';
import appConfig from '../../app-config.json' with {type:'json'};
import {entryChanges,type Entry,type Group,type Row} from '../models/sandbox';
import type {Notice} from '../models/notices';
import Feedback from './Feedback';

type Props = {
  row:Row;
  groups:Group[];
  disabled:boolean;
  entry:Entry;
  notice?:Notice;
  onChange:(entry:Entry)=>void;
  onSave:()=>void;
};

export default function SandboxOrganizationEditor({row,groups,disabled,entry,notice,onChange,onSave}:Props) {
  const formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(notice?.error)formRef.current?.querySelector('button[type="submit"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[notice?.error]);
  const dirty=Object.keys(entryChanges(row,entry)).length>0;
  return <form ref={formRef} className="editor" onSubmit={e=>{e.preventDefault();onSave();}}>
    <h3>Organisation</h3>
    <label>Anzeigename<input value={entry.label} maxLength={appConfig.inputLimits.displayName} placeholder={row.name} onChange={e=>onChange({...entry,label:e.target.value})}/></label>
    <label>Gruppe<select value={entry.group} onChange={e=>onChange({...entry,group:e.target.value})}><option value="">Ohne Gruppe</option>{groups.map(g=><option key={g.id} value={g.id}>{g.path}</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={entry.favorite} onChange={e=>onChange({...entry,favorite:e.target.checked})}/> Favorit</label>
    <label>Notizen<textarea rows={4} maxLength={appConfig.inputLimits.note} value={entry.note} onChange={e=>onChange({...entry,note:e.target.value})}/></label>
    {notice&&<Feedback {...notice}/>}
    <button type="submit" className="primary" disabled={!dirty||disabled}><Check size={16}/> Speichern</button>
    {dirty&&<span className="muted tiny">Ungespeicherte Änderungen</span>}
  </form>;
}
