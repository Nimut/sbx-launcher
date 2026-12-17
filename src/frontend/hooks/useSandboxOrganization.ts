import {useState} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {emptyEntry,type Entry,type Settings} from '../models/sandbox';

type Draft = {entry:Entry;savedGroup:string};
type Options = {
  settings:Settings;
  savePreferences:(next:Settings)=>Promise<boolean>;
  disabled:boolean;
  setBusy:(busy:boolean)=>void;
  setMessage:(message:string)=>void;
};

export default function useSandboxOrganization({settings,savePreferences,disabled,setBusy,setMessage}:Options) {
  const [drafts,setDrafts] = useState(()=>new Map<string,Draft>());
  const [errors,setErrors] = useState(()=>new Map<string,FeedbackError>());

  function savedEntry(name:string):Entry {
    return Object.hasOwn(settings.entries,name) ? settings.entries[name] : emptyEntry;
  }

  function entryFor(name:string):Entry {
    const saved = savedEntry(name);
    const draft = drafts.get(name);
    if(!draft)return saved;

    // Follow moves unless the user chose a different group that still exists.
    const {entry,savedGroup} = draft;
    if(entry.group!==savedGroup&&(entry.group===''||settings.groups.includes(entry.group)))return entry;
    return {...entry,group:saved.group};
  }

  function update(name:string,entry:Entry) {
    const savedGroup = savedEntry(name).group;
    setDrafts(current=>new Map(current).set(name,{entry,savedGroup}));
  }

  async function save(name:string) {
    const submitted = drafts.get(name);
    if(disabled||!submitted)return;
    const entry = entryFor(name);
    setBusy(true);
    setMessage('');
    try {
      if(!await savePreferences({...settings,entries:{...settings.entries,[name]:entry}}))return;
      setErrors(current=>{
        const next = new Map(current);
        next.delete(name);
        return next;
      });
      setDrafts(current=>{
        const latest = current.get(name);
        const next = new Map(current);
        if(latest&&latest!==submitted){
          // Compare newer edits with the group that was just saved.
          next.set(name,{...latest,savedGroup:entry.group});
        }else next.delete(name);
        return next;
      });
    } catch(cause) {
      const issue = failure('organization',cause);
      setErrors(current=>new Map(current).set(name,keepFailureOrder(issue,current.get(name))));
    } finally {
      setBusy(false);
    }
  }

  return {entryFor,update,save,errors};
}
