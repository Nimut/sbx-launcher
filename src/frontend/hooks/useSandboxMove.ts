import {useState} from 'react';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {canMoveSandbox} from '../models/sandbox';
import type {SandboxEditOptions} from './usePreferences';

type FailedMove = {name:string;group:string;error:FeedbackError};

export default function useSandboxMove({settings,updateEntry,disabled,setActivity,setMessage}:SandboxEditOptions) {
  const [failed,setFailed] = useState<FailedMove|null>(null);

  async function moveToGroup(name:string,group:string) {
    if(disabled||!canMoveSandbox(settings,name,group))return;
    setActivity('moveSandbox');
    setMessage('');
    try {
      if(await updateEntry(name,{group})&&failed?.name===name)setFailed(null);
    } catch(cause) {
      const previous = failed?.name===name ? failed.error : undefined;
      const error = keepFailureOrder(failure('save',cause),previous);
      setFailed({name,group,error:{...error,title:`${error.title}: ${name}`}});
    } finally {
      setActivity(null);
    }
  }

  const pending = failed&&canMoveSandbox(settings,failed.name,failed.group) ? failed : null;
  return {moveToGroup,error:pending?.error,retry:()=>{if(pending)void moveToGroup(pending.name,pending.group);}};
}
