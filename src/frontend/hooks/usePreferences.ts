import {useCallback,useState} from 'react';
import type {AppError} from '../models/errors';
import {failure,isInvalidPreferences,isPreferencesReadError,keepFailureOrder,type FeedbackError} from '../models/feedback';
import {emptySettings,settingsFromSnapshot,type Entry,type Sandbox,type Settings} from '../models/sandbox';
import type {ViewSettings} from '../models/view';
import {createGroup,deleteGroup,loadPreferences,recreatePreferences,updateSandboxEntry} from '../services/sbxApi';

export type PreferenceActivity = 'load'|'recreate'|'createGroup'|'deleteGroup'|'moveSandbox'|'saveOrganization';

export type PreferenceEditOptions = {
  settings:Settings;
  disabled:boolean;
  setActivity:(activity:PreferenceActivity|null)=>void;
  setMessage:(message:string)=>void;
};

export type SandboxEditOptions = PreferenceEditOptions & {
  updateEntry:(name:string,changes:Partial<Entry>)=>Promise<Settings|null>;
};

type Options = {
  initialSettings:Settings|null;
  initialError?:AppError;
  setMessage:(message:string)=>void;
};

export default function usePreferences({initialSettings,initialError,setMessage}:Options) {
  const [activity,setActivity] = useState<PreferenceActivity|null>(null);
  const busy = activity!==null;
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
  async function saveChange(write:()=>Promise<Settings>):Promise<Settings|null> {
    try {
      const next = await write();
      setSaved(next);
      setMessage('Gespeichert.');
      return next;
    } catch(cause) {
      if(reportReadError(cause))return null;
      throw cause;
    }
  }

  function addGroup(name:string,parent:string) {
    return saveChange(()=>createGroup(name,parent));
  }

  function removeGroup(groupId:string) {
    return saveChange(()=>deleteGroup(groupId));
  }

  function updateEntry(name:string,changes:Partial<Entry>) {
    return saveChange(()=>updateSandboxEntry(name,changes));
  }

  async function retry(restoreView:(view:ViewSettings)=>void) {
    if(busy)return;
    setActivity('load');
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
      setActivity(null);
    }
  }

  async function recreate(items:Sandbox[],view:ViewSettings) {
    if(busy)return;
    setActivity('recreate');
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
      setActivity(null);
    }
  }

  return {settings,loaded,ready,activity,setActivity,busy,error,recreateError,addGroup,removeGroup,updateEntry,retry,recreate,reportReadError};
}
