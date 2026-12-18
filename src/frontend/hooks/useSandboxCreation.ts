import {useEffect,useState} from 'react';
import {failure,isSbxDaemonError,type FeedbackError} from '../models/feedback';
import type {Sandbox} from '../models/sandbox';
import {createdSandbox,type SandboxCreationForm} from '../models/sandboxCreation';
import {createSandbox} from '../services/sbxApi';

type CreationState=
  | {phase:'idle'}
  | {phase:'editing';draft?:SandboxCreationForm}
  | {phase:'creating';label:string}
  | {phase:'created';before:Sandbox[];agent:string;label:string}
  | {phase:'failed';draft:SandboxCreationForm;error:FeedbackError|null};

type CreationOptions={
  disabled:boolean;
  items:Sandbox[];
  refreshAfterChange:()=>Promise<Sandbox[]|undefined>;
  reportInventoryError:(cause:unknown)=>void;
  editingDisabled:boolean;
  saveInitialLabel:(name:string,label:string)=>Promise<void>;
  setMessage:(message:string)=>void;
};

export default function useSandboxCreation({
  disabled,items,refreshAfterChange,reportInventoryError,editingDisabled,saveInitialLabel,setMessage,
}:CreationOptions){
  const [state,setState]=useState<CreationState>({phase:'idle'});

  function open(){
    if(disabled||state.phase==='creating'||state.phase==='created')return;
    setState({phase:'editing',draft:state.phase==='failed'?state.draft:undefined});
  }

  async function submit(draft:SandboxCreationForm){
    if(disabled||state.phase!=='editing')return;
    const {label,...request}=draft;
    setMessage('');
    setState({phase:'creating',label});
    try {
      await createSandbox(request);
    } catch(cause) {
      if(isSbxDaemonError(cause)){
        setState({phase:'failed',draft,error:null});
        return reportInventoryError(cause);
      }
      setState({phase:'failed',draft,error:failure('sandbox-create',cause)});
      return;
    }
    await refreshAfterChange();
    setState({phase:'created',before:items,agent:request.agent,label});
  }

  // A failed refresh can be retried without repeating the creation. Wait for
  // a verified inventory and any other settings write before saving the label.
  useEffect(()=>{
    if(state.phase!=='created'||disabled||editingDisabled)return;
    const sandbox=createdSandbox(state.before,items,state.agent);
    setState({phase:'idle'});
    if(!sandbox){
      setMessage(state.label?'Sandbox angelegt. Bitte den Anzeigenamen in der Detailansicht eintragen.':'Sandbox angelegt.');
      return;
    }
    const {label}=state;
    const message=`Sandbox „${label||sandbox.name}“ wurde angelegt.`;
    void saveInitialLabel(sandbox.name,label).then(()=>setMessage(message));
  },[state,disabled,editingDisabled,items,saveInitialLabel,setMessage]);

  return {
    open,submit,close:()=>setState({phase:'idle'}),disabled:disabled||state.phase==='created',
    editing:state.phase==='editing',
    draft:state.phase==='editing'?state.draft:undefined,
    creating:state.phase==='creating'?state.label:undefined,
    failed:state.phase==='failed',
    error:state.phase==='failed'?state.error:null,
  };
}
