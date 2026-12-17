import {useState} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {errorCode} from '../models/errors';
import {groupNameExists,type Filter,type Settings} from '../models/sandbox';
import type {PreferenceEditOptions} from './usePreferences';

type Options = PreferenceEditOptions & {
  addGroup:(name:string,parent:string)=>Promise<Settings|null>;
};

export default function useGroupCreation({settings,addGroup,disabled,setActivity,setMessage}:Options) {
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
    if(nameConflict&&value.trim()!==trimmedName&&parent!==null&&!groupNameExists(settings,value.trim(),parent))setError(null);
  }

  async function save() {
    if(!canSave)return;
    if(groupNameExists(settings,trimmedName,parent)){
      const issue = failure('group-name');
      setError(previous=>keepFailureOrder(issue,previous));
      return;
    }
    setActivity('createGroup');
    setMessage('');
    try {
      if(await addGroup(trimmedName,parent))cancel();
    } catch(cause) {
      const issue = errorCode(cause)==='GROUP_NAME_CONFLICT' ? failure('group-name') : failure('group-create',cause);
      setError(previous=>keepFailureOrder(issue,previous));
    } finally {
      setActivity(null);
    }
  }

  return {parent,name,error,nameConflict,canSave,toggle,cancel,changeName,save};
}
