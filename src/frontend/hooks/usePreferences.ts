import {useCallback,useState} from 'react';
import type {AppError} from '../models/errors';
import {failure,isInvalidPreferences,isPreferencesReadError,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {emptySettings,settingsFromSnapshot,type Entry,type Sandbox,type Settings} from '../models/sandbox';
import type {ViewSettings} from '../models/view';
import {createGroup,loadPreferences,recreatePreferences,savePreferences,updateSandboxEntry} from '../services/sbxApi';

export type PreferenceEditOptions = {
  settings:Settings;
  savePreferences:(next:Settings)=>Promise<boolean>;
  disabled:boolean;
  setBusy:(busy:boolean)=>void;
  setMessage:(message:string)=>void;
};

export type SandboxEditOptions = Omit<PreferenceEditOptions,'savePreferences'> & {
  updateEntry:(name:string,changes:Partial<Entry>)=>Promise<boolean>;
};

type Options = {
  initialSettings:Settings|null;
  initialError?:AppError;
  busy:boolean;
  setBusy:(busy:boolean)=>void;
  setMessage:(message:string)=>void;
};

export default function usePreferences({initialSettings,initialError,busy,setBusy,setMessage}:Options) {
  const [saved,setSaved] = useState(initialSettings);
  const [error,setError] = useState<FeedbackError|null>(()=>
    initialError||initialSettings===null ? failure('preferences',initialError) : null);
  const [recreateError,setRecreateError] = useState<FeedbackError|null>(null);
  const settings = saved ?? emptySettings;
  const loaded = saved!==null;
  const ready = loaded&&!error;

  const reportReadError = useCallback((cause:unknown)=>{
    if(!isInvalidPreferences(cause)&&!isPreferencesReadError(cause))return false;
    const issue = failure('preferences',cause);
    setError(previous=>keepFailureOrder(issue,previous));
    return true;
  },[]);

  // Read failures block all edits. The calling action handles its own write failures.
  async function saveChange(write:()=>Promise<Settings>):Promise<boolean> {
    try {
      setSaved(await write());
    } catch(cause) {
      if(reportReadError(cause))return false;
      throw cause;
    }
    setMessage('Gespeichert.');
    return true;
  }

  function save(next:Settings) {
    return saveChange(async()=>{
      await savePreferences(next);
      return next;
    });
  }

  function addGroup(name:string,parent:string) {
    return saveChange(()=>createGroup(name,parent));
  }

  function updateEntry(name:string,changes:Partial<Entry>) {
    return saveChange(()=>updateSandboxEntry(name,changes));
  }

  async function retry(restoreView:(view:ViewSettings)=>void) {
    if(busy)return;
    setBusy(true);
    setRecreateError(null);
    try {
      const {view,...next} = await loadPreferences();
      restoreView(view);
      setSaved(next);
      setError(null);
      setMessage('Einstellungen geladen.');
    } catch(cause) {
      const issue = failure('preferences',cause);
      setError(previous=>keepFailureOrder(issue,previous));
    } finally {
      setBusy(false);
    }
  }

  async function recreate(items:Sandbox[],view:ViewSettings) {
    if(busy)return;
    setBusy(true);
    setRecreateError(null);
    try {
      const snapshot = settingsFromSnapshot(items,settings);
      await recreatePreferences(snapshot,view);
      setSaved(snapshot);
      setError(null);
      setMessage('Einstellungen neu erstellt.');
    } catch(cause) {
      setRecreateError(keepFailureOrder(failure('recreate',cause),recreateError));
    } finally {
      setBusy(false);
    }
  }

  return {settings,loaded,ready,error,recreateError,save,addGroup,updateEntry,retry,recreate,reportReadError};
}
