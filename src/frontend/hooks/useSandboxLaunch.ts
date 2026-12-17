import {useState} from 'react';
import {failure,isSbxDaemonError,keepFailureOrder,type CommandFailure,type FeedbackError} from '../models/feedback';
import type {CommandKind} from '../models/sandbox';
import {launch} from '../services/sbxApi';

type Options = {
  disabled:boolean;
  setMessage:(message:string)=>void;
  isMissing:(sandbox:string)=>boolean;
  reportInventoryError:(cause:unknown)=>void;
  rememberMissing:(sandbox:string,issue:FeedbackError)=>void;
};

export default function useSandboxLaunch(kind:CommandKind,{disabled,setMessage,isMissing,rememberMissing,reportInventoryError}:Options) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<CommandFailure|null>(null);

  async function start(sandbox:string) {
    if(busy||disabled||isMissing(sandbox))return;
    setBusy(true);
    setMessage('');
    setError(null);
    try {
      await launch(sandbox,kind);
      setMessage(kind==='shell'?'Shellstart angefordert.':'Terminalstart angefordert.');
    } catch(cause) {
      if(isSbxDaemonError(cause))return reportInventoryError(cause);
      const previous = error?.sandbox===sandbox ? error : undefined;
      const issue = keepFailureOrder(failure(kind==='shell'?'shell':'terminal',cause),previous);
      if(issue.id==='sandbox-missing')rememberMissing(sandbox,issue);
      else setError({...issue,sandbox,commandKind:kind});
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    if(error)void start(error.sandbox);
  }

  return {start,error,retry,busy};
}
