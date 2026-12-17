import {useEffect,useRef,useState} from 'react';
import appConfig from '../../app-config.json' with {type:'json'};
import {appError,type AppError} from '../models/errors';
import {nextFailureSequence,type FeedbackError} from '../models/feedback';
import type {Sandbox} from '../models/sandbox';
import {inventory} from '../services/sbxApi';

export type RefreshSource = 'manual'|'automatic';

export default function useInventory(onRefreshed:(hadMissingSandboxes:boolean)=>void) {
  const [items,setItems] = useState<Sandbox[]>([]);
  const [updatedAt,setUpdatedAt] = useState<number|null>(null);
  const [refreshSource,setRefreshSource] = useState<RefreshSource|null>('automatic');
  const [error,setError] = useState<(AppError & {sequence:number})|null>(null);
  const [missingSandboxErrors,setMissingSandboxErrors] = useState<ReadonlyMap<string,FeedbackError>>(()=>new Map());
  const missingRef = useRef(missingSandboxErrors);
  const refreshRef = useRef<(()=>Promise<void>)|null>(null);

  function updateMissing(next:Map<string,FeedbackError>) {
    missingRef.current = next;
    setMissingSandboxErrors(next);
  }

  function rememberMissing(name:string,issue:FeedbackError) {
    updateMissing(new Map(missingRef.current).set(name,issue));
  }

  useEffect(()=>{
    let active = true;
    let inFlight = false;
    let failed = false;

    async function refresh(source:RefreshSource) {
      if(!active)return;
      if(inFlight){
        if(source==='manual')setRefreshSource('manual');
        return;
      }
      inFlight = true;
      setRefreshSource(source);
      const missingAtStart = missingRef.current;
      try {
        const data = await inventory();
        if(!active)return;
        failed = false;
        setItems(data);
        setUpdatedAt(Date.now());
        setError(null);
        if(missingAtStart.size){
          // Keep failures reported while this request was running, even for the same name.
          const remaining = new Map(missingRef.current);
          for(const [name,issue] of missingAtStart){
            if(remaining.get(name)===issue)remaining.delete(name);
          }
          updateMissing(remaining);
        }
        onRefreshed(missingAtStart.size>0);
      } catch(cause) {
        if(!active)return;
        failed = true;
        const issue = appError(cause||'Unbekannter Fehler bei der Sandbox-Abfrage.','COMMAND_FAILED');
        const sequence = nextFailureSequence();
        setError(previous=>({...issue,sequence:previous?.sequence??sequence}));
      } finally {
        inFlight = false;
        if(active)setRefreshSource(null);
      }
    }

    refreshRef.current = ()=>refresh('manual');
    void refresh('automatic');
    const timer = window.setInterval(()=>{
      if(!failed)void refresh('automatic');
    },appConfig.sbx.refreshIntervalMs);
    return ()=>{
      active = false;
      refreshRef.current = null;
      window.clearInterval(timer);
    };
  },[onRefreshed]);

  return {
    items,updatedAt,refreshSource,error,
    loading:updatedAt===null&&error===null,
    refresh:()=>void refreshRef.current?.(),
    missingSandboxErrors,rememberMissing,
    isMissing:(name:string)=>missingRef.current.has(name),
  };
}
