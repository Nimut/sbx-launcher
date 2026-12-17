import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {setWindowTheme} from '../services/window';
import type {Theme} from '../models/view';
import {saveViewPreferences} from '../services/sbxApi';
import {applyTheme} from '../services/theme';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';

export default function useTheme(initialTheme:Theme, persist:boolean, reportReadError:(cause:unknown)=>void, initialThemeSave?:Promise<void>) {
  const [theme,setTheme] = useState(initialTheme);
  const [storageError,setStorageError] = useState<FeedbackError|null>(null);
  const latestSave = useRef(initialThemeSave);
  const [saving,setSaving] = useState(false);
  const [applyingWindow,setApplyingWindow] = useState(false);
  const [windowError,setWindowError] = useState<FeedbackError|null>(null);
  const [retryAttempt,setRetryAttempt] = useState(0);
  const [windowReady,setWindowReady] = useState(!isTauri());

  useLayoutEffect(()=>applyTheme(theme),[theme]);
  useEffect(()=>{
    let active = true;
    if (isTauri()) {
      void setWindowTheme(theme).then(()=>{
        if (active) setWindowError(null);
      }).catch(error=>{
        if (active) {
          const issue=failure('window',error);
          setWindowError(previous=>keepFailureOrder(issue,previous));
        }
      }).finally(()=>{
        if(active){
          setWindowReady(true);
          setApplyingWindow(false);
        }
      });
    }
    return ()=>{active=false;};
  },[theme,retryAttempt]);

  function trackSave(save:Promise<void>) {
    void save.then(()=>{
      if (latestSave.current!==save) return;
      setSaving(false);
      setStorageError(null);
    },error=>{
      if (latestSave.current!==save) return;
      setSaving(false);
      const issue=failure('theme',error);
      setStorageError(previous=>keepFailureOrder(issue,previous));
      reportReadError(error);
    });
  }

  useEffect(()=>{
    if (initialThemeSave) trackSave(initialThemeSave);
  },[initialThemeSave,reportReadError]);

  function persistTheme(next:Theme) {
    if (!persist) return;
    setSaving(true);
    latestSave.current = saveViewPreferences({theme:next});
    trackSave(latestSave.current);
  }

  function restoreTheme(saved:Theme|undefined) {
    if (saved && !storageError) setTheme(saved);
  }

  function toggleTheme() {
    const next = theme==='dark' ? 'light' : 'dark';
    setApplyingWindow(isTauri());
    setTheme(next);
    persistTheme(next);
  }

  function retryStorage() {
    if (storageError) persistTheme(theme);
  }

  function retryWindow() {
    if (!windowError) return;
    setApplyingWindow(true);
    setRetryAttempt(attempt=>attempt+1);
  }

  return {theme,saving,applyingWindow,restoreTheme,toggleTheme,retryStorage,retryWindow,windowReady,errors:[storageError,windowError].filter((error):error is FeedbackError=>error!==null)};
}
