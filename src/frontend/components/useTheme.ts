import {useEffect,useLayoutEffect,useState} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import type {Theme} from '../models/view';
import {saveViewPreferences} from '../services/sbxApi';
import {applyTheme} from '../services/theme';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';

export default function useTheme(initialTheme:Theme, persist:boolean, initialStorageError:FeedbackError|null=null) {
  const [theme,setTheme] = useState(initialTheme);
  const [storageError,setStorageError] = useState<FeedbackError|null>(initialStorageError);
  const [windowError,setWindowError] = useState<FeedbackError|null>(null);
  const [retryAttempt,setRetryAttempt] = useState(0);

  useLayoutEffect(()=>applyTheme(theme),[theme]);
  useEffect(()=>{
    let active = true;
    if (isTauri()) {
      void getCurrentWindow().setTheme(theme).then(()=>{
        if (active) setWindowError(null);
      }).catch(error=>{
        if (active) {
          const issue=failure('window',error);
          setWindowError(previous=>keepFailureOrder(issue,previous));
        }
      });
    }
    return ()=>{active=false;};
  },[theme,retryAttempt]);

  function persistTheme(next:Theme) {
    if (persist) {
      void saveViewPreferences({theme:next}).then(()=>setStorageError(null))
        .catch(error=>{
          const issue=failure('theme',error);
          setStorageError(previous=>keepFailureOrder(issue,previous));
        });
    }
  }

  function toggleTheme() {
    const next = theme==='dark' ? 'light' : 'dark';
    setTheme(next);
    persistTheme(next);
  }

  function retryStorage() {
    if (storageError) persistTheme(theme);
  }

  function retryWindow() {
    if (windowError) setRetryAttempt(attempt=>attempt+1);
  }

  return {theme,toggleTheme,retryStorage,retryWindow,errors:[storageError,windowError].filter((error):error is FeedbackError=>error!==null)};
}
