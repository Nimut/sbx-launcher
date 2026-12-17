import {useCallback,useEffect,useRef,useState} from 'react';
import appConfig from '../../app-config.json' with {type:'json'};
import {appError,type AppError} from '../models/errors';
import {nextFailureSequence,type FeedbackError} from '../models/feedback';
import type {Sandbox} from '../models/sandbox';
import {inventory} from '../services/sbxApi';

export type RefreshSource = 'manual'|'automatic';
type RefreshRequest = RefreshSource|'afterChange';

export default function useInventory(onRefreshed:(hadMissingSandboxes:boolean)=>void) {
  const [items,setItems] = useState<Sandbox[]>([]);
  const [updatedAt,setUpdatedAt] = useState<number|null>(null);
  const [refreshSource,setRefreshSource] = useState<RefreshSource|null>('automatic');
  const [error,setError] = useState<(AppError & {sequence:number})|null>(null);
  const [missingSandboxErrors,setMissingSandboxErrors] = useState<ReadonlyMap<string,FeedbackError>>(()=>new Map());
  const missingRef = useRef(missingSandboxErrors);
  const refreshRef = useRef<((request:RefreshRequest)=>Promise<Sandbox[]|undefined>)|null>(null);

  const lastFailure=useRef<AppError|null>(null);
  const reportInventoryError=useCallback((cause:unknown)=>{
    const issue=appError(cause||'Unbekannter Fehler bei der Sandbox-Abfrage.','COMMAND_FAILED');
    lastFailure.current=issue;
    const sequence=nextFailureSequence();
    setError(previous=>({...issue,sequence:previous?.sequence??sequence}));
  },[]);

  function updateMissing(next:Map<string,FeedbackError>) {
    missingRef.current = next;
    setMissingSandboxErrors(next);
  }

  function rememberMissing(name:string,issue:FeedbackError) {
    updateMissing(new Map(missingRef.current).set(name,issue));
  }

  useEffect(()=>{
    let active = true;
    let inFlight:Promise<Sandbox[]|undefined>|null = null;

    async function refresh(request:RefreshRequest) {
      // Only a query started after the change can confirm the new inventory.
      if(request==='afterChange'&&inFlight)await inFlight;
      if(!active)return;
      if(inFlight){
        if(request!=='automatic')setRefreshSource('manual');
        return inFlight;
      }
      setRefreshSource(request==='automatic'?'automatic':'manual');
      inFlight = load();
      return inFlight;
    }

    async function load() {
      const missingAtStart = missingRef.current;
      // A launch may detect a stopped daemon while an older refresh is still pending.
      const failureAtStart = lastFailure.current;
      try {
        const data = await inventory();
        if(!active||lastFailure.current!==failureAtStart)return;
        lastFailure.current=null;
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
        return data;
      } catch(cause) {
        if(active&&lastFailure.current===failureAtStart)reportInventoryError(cause);
      } finally {
        inFlight = null;
        if(active)setRefreshSource(null);
      }
    }

    refreshRef.current = refresh;
    void refresh('automatic');
    const timer = window.setInterval(()=>{
      if(!lastFailure.current)void refresh('automatic');
    },appConfig.sbx.refreshIntervalMs);
    return ()=>{
      active = false;
      refreshRef.current = null;
      window.clearInterval(timer);
    };
  },[onRefreshed,reportInventoryError]);

  return {
    items,updatedAt,refreshSource,error,reportInventoryError,
    loading:updatedAt===null&&error===null,
    refresh:()=>void refreshRef.current?.('manual'),
    refreshAfterChange:async()=>refreshRef.current?.('afterChange'),
    missingSandboxErrors,rememberMissing,
    isMissing:(name:string)=>missingRef.current.has(name),
  };
}
