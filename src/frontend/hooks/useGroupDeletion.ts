import {useState,type Dispatch,type SetStateAction} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import type {Filter,Group,Settings} from '../models/sandbox';
import type {PreferenceEditOptions} from './usePreferences';

type Collapsed = Record<string,boolean>;
type Options = PreferenceEditOptions & {
  removeGroup:(groupId:string)=>Promise<Settings|null>;
  groups:ReadonlyMap<string,Group>;
  setFilter:Dispatch<SetStateAction<Filter>>;
  setCollapsed:Dispatch<SetStateAction<Collapsed>>;
  setSearchCollapsed:Dispatch<SetStateAction<Collapsed>>;
};

export default function useGroupDeletion({
  removeGroup,disabled,setActivity,setMessage,groups,setFilter,setCollapsed,setSearchCollapsed,
}:Options) {
  const [pendingId,setPendingId] = useState<string|null>(null);
  const [errors,setErrors] = useState(()=>new Map<string,FeedbackError>());
  const [lastFailedId,setLastFailedId] = useState<string|null>(null);

  function cancel(groupId?:string) {
    setPendingId(current=>groupId===undefined||current===groupId ? null : current);
  }

  function request(groupId:string) {
    if(disabled)return;
    if(pendingId===groupId)void remove(groupId);
    else setPendingId(groupId);
  }

  async function remove(groupId:string) {
    if(disabled)return;
    cancel();
    const group = groups.get(groupId);
    if(!group){
      setErrors(current=>new Map([...current].filter(([id])=>groups.has(id))));
      return;
    }

    setActivity('deleteGroup');
    setMessage('');
    try {
      const next = await removeGroup(groupId);
      if(!next)return;

      const remaining = new Set(next.groups);
      const parent = group.ancestors.at(-1);
      function keepRemaining(current:Collapsed) {
        return Object.fromEntries(Object.entries(current).filter(([id])=>id===''||remaining.has(id)));
      }
      setErrors(current=>new Map([...current].filter(([id])=>remaining.has(id))));
      setFilter(current=>{
        if(current.kind!=='group'||remaining.has(current.group))return current;
        return parent&&remaining.has(parent) ? {kind:'group',group:parent} : {kind:'all'};
      });
      setCollapsed(keepRemaining);
      setSearchCollapsed(keepRemaining);
    } catch(cause) {
      const issue = failure('group-delete',cause);
      const error = {...issue,title:`${issue.title}: ${group.path}`};
      setLastFailedId(groupId);
      setErrors(current=>new Map(current).set(groupId,keepFailureOrder(error,current.get(groupId))));
    } finally {
      setActivity(null);
    }
  }

  return {pendingId,errors,lastFailedId,request,cancel,retry:remove};
}
