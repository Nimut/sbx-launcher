import {useState} from 'react';
import {failure,keepFailureOrder,type CommandFailure} from '../models/feedback';
import type {CommandKind} from '../models/sandbox';
import {copy as copyText} from '../services/sbxApi';

type Options = {
  disabled:boolean;
  setMessage:(message:string)=>void;
};

export default function useSandboxClipboard({disabled,setMessage}:Options) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<CommandFailure|null>(null);

  async function copy(sandbox:string,kind:CommandKind,text:string) {
    if(busy||disabled)return;
    setBusy(true);
    setMessage('');
    setError(null);
    try {
      await copyText(text);
      setMessage('Kopiert.');
    } catch(cause) {
      const previous = error?.sandbox===sandbox&&error.commandKind===kind ? error : undefined;
      const issue = keepFailureOrder(failure('clipboard',cause),previous);
      setError({...issue,sandbox,commandKind:kind});
    } finally {
      setBusy(false);
    }
  }

  return {copy,error,busy};
}
