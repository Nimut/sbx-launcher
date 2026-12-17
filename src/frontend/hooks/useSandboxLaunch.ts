import {useState} from 'react';
import {failure,keepFailureOrder,type CommandFailure,type FeedbackError} from '../models/feedback';
import type {CommandKind} from '../models/sandbox';
import {launch} from '../services/sbxApi';

type Options = {
  disabled:boolean;
  setBusy:(busy:boolean)=>void;
  setMessage:(message:string)=>void;
  isMissing:(sandbox:string)=>boolean;
  rememberMissing:(sandbox:string,issue:FeedbackError)=>void;
};

export default function useSandboxLaunch({disabled,setBusy,setMessage,isMissing,rememberMissing}:Options) {
  const [error,setError] = useState<CommandFailure|null>(null);

  async function start(sandbox:string,kind:CommandKind) {
    if(disabled||isMissing(sandbox))return;
    setBusy(true);
    setMessage('');
    setError(null);
    try {
      await launch(sandbox,kind);
      setMessage(kind==='shell'?'Shellstart angefordert.':'Terminalstart angefordert.');
    } catch(cause) {
      const previous = error?.sandbox===sandbox ? error : undefined;
      const issue = keepFailureOrder(failure(kind==='shell'?'shell':'terminal',cause),previous);
      if(issue.id==='sandbox-missing')rememberMissing(sandbox,issue);
      else setError({...issue,sandbox,commandKind:kind});
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    if(error)void start(error.sandbox,error.commandKind);
  }

  return {start,error,retry};
}
