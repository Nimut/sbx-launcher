import {useState} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {createGroup,groupNameExists,type Filter} from '../models/sandbox';
import type {PreferenceEditOptions} from './usePreferences';

export default function useGroupCreation({settings,savePreferences,disabled,setBusy,setMessage}:PreferenceEditOptions) {
  const [parent,setParent] = useState<string|null>(null);
  const [name,setName] = useState('');
  const [error,setError] = useState<FeedbackError|null>(null);
  const nameConflict = error?.id==='group-name';
  const trimmedName = name.trim();
  const canSave = !disabled&&parent!==null&&trimmedName!=='';

  function cancel() {
    setParent(null);
    setName('');
    setError(null);
  }

  function toggle(filter:Filter) {
    if(parent!==null)return cancel();
    // Keep the original parent when navigating after a failed save.
    setParent(filter.kind==='group' ? filter.group : '');
  }

  function changeName(value:string) {
    setName(value);
    if(nameConflict&&parent!==null&&!groupNameExists(settings,value.trim(),parent))setError(null);
  }

  async function save() {
    if(!canSave)return;
    if(groupNameExists(settings,trimmedName,parent)){
      const issue = failure('group-name');
      setError(previous=>keepFailureOrder(issue,previous));
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if(await savePreferences(createGroup(settings,trimmedName,parent)))cancel();
    } catch(cause) {
      const issue = failure('group-create',cause);
      setError(previous=>keepFailureOrder(issue,previous));
    } finally {
      setBusy(false);
    }
  }

  return {parent,name,error,nameConflict,canSave,toggle,cancel,changeName,save};
}
