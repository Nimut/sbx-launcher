import {useState} from 'react';
import {Check} from 'lucide-react';
import type {Entry, Group, Row} from '../models/sandbox';

export default function Editor({row,groups,disabled,onSave}:{row:Row;groups:Group[];disabled:boolean;onSave:(entry:Entry)=>void}) {
  const [entry,setEntry]=useState<Entry>({label:row.label,group:row.group,favorite:row.favorite,note:row.note});
  const [savedGroup,setSavedGroup]=useState(row.group);
  if(savedGroup!==row.group||(entry.group&&!groups.some(group=>group.name===entry.group))){
    setSavedGroup(row.group);
    setEntry({...entry,group:row.group});
  }
  const dirty=entry.label!==row.label||entry.group!==row.group||entry.favorite!==row.favorite||entry.note!==row.note;
  return <form className="editor" onSubmit={e=>{e.preventDefault();onSave(entry);}}>
    <h3>Organisation</h3>
    <label>Anzeigename<input value={entry.label} maxLength={100} placeholder={row.name} onChange={e=>setEntry({...entry,label:e.target.value})}/></label>
    <label>Gruppe<select value={entry.group} onChange={e=>setEntry({...entry,group:e.target.value})}><option value="">Ohne Gruppe</option>{groups.map(g=><option key={g.name} value={g.name}>{g.path}</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={entry.favorite} onChange={e=>setEntry({...entry,favorite:e.target.checked})}/> Favorit</label>
    <label>Notizen<textarea rows={4} maxLength={4000} value={entry.note} onChange={e=>setEntry({...entry,note:e.target.value})}/></label>
    <button className="primary" disabled={!dirty||disabled}><Check size={16}/> Speichern</button>
    {dirty&&<span className="muted tiny">Ungespeicherte Änderungen</span>}
  </form>;
}
