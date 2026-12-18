import {useState} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {emptyEntry,entryChanges,type Entry} from '../models/sandbox';
import type {SandboxEditOptions} from './usePreferences';

type Draft = {entry:Entry;base:Entry};

export default function useSandboxOrganization({settings,updateEntry,disabled,setActivity,setMessage}:SandboxEditOptions) {
  const [drafts,setDrafts] = useState(()=>new Map<string,Draft>());
  const [errors,setErrors] = useState(()=>new Map<string,FeedbackError>());

  function savedEntry(name:string):Entry {
    return Object.hasOwn(settings.entries,name) ? settings.entries[name] : emptyEntry;
  }

  function entryFor(name:string):Entry {
    const saved = savedEntry(name);
    const draft = drafts.get(name);
    if(!draft)return saved;

    // Keep local edits while following backend changes to untouched fields.
    const changes = entryChanges(draft.base,draft.entry);
    if(changes.group&&!settings.groups.includes(changes.group))delete changes.group;
    return {...saved,...changes};
  }

  function update(name:string,entry:Entry) {
    const base = savedEntry(name);
    setDrafts(current=>new Map(current).set(name,{entry,base}));
  }

  function clearError(name:string) {
    setErrors(current=>{
      const next = new Map(current);
      next.delete(name);
      return next;
    });
  }

  async function save(name:string) {
    const submitted = drafts.get(name);
    if(disabled||!submitted)return;
    await persist(name,submitted,entryFor(name));
  }

  async function saveInitialLabel(name:string,label:string) {
    const base=savedEntry(name);
    if(base.label===label)return;
    const entry={...base,label};
    const draft={base,entry};
    // An automatic refresh may already have exposed the sandbox for editing.
    setDrafts(current=>{
      const existing=current.get(name);
      const next=new Map(current);
      if(existing){
        const edits=entryChanges(existing.base,existing.entry);
        next.set(name,{base,entry:{...entry,...edits}});
      }else next.set(name,draft);
      return next;
    });
    await persist(name,draft,entry);
  }

  async function persist(name:string,submitted:Draft,entry:Entry) {
    const changes = entryChanges(savedEntry(name),entry);
    if(!Object.keys(changes).length){
      clearError(name);
      return;
    }
    setActivity('saveOrganization');
    setMessage('');
    try {
      if(!await updateEntry(name,changes))return;
      clearError(name);
      setDrafts(current=>{
        const latest = current.get(name);
        const next = new Map(current);
        if(latest&&latest!==submitted){
          // Keep only edits made after this save started.
          next.set(name,{...latest,base:entry});
        }else next.delete(name);
        return next;
      });
    } catch(cause) {
      const issue = failure('organization',cause);
      setErrors(current=>new Map(current).set(name,keepFailureOrder(issue,current.get(name))));
    } finally {
      setActivity(null);
    }
  }

  return {entryFor,update,save,saveInitialLabel,errors};
}
