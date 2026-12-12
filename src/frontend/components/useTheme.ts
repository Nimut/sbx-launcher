import {useEffect,useLayoutEffect,useState} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import type {Theme} from '../models/view';
import {saveViewPreferences} from '../services/sbxApi';
import {applyTheme} from '../services/theme';
import {failure,type FeedbackError} from '../models/feedback';

export default function useTheme(initialTheme:Theme, persist:boolean) {
  const [theme,setTheme] = useState(initialTheme);
  const [storageError,setStorageError] = useState<FeedbackError|null>(null);
  const [windowError,setWindowError] = useState<FeedbackError|null>(null);
  const [retryAttempt,setRetryAttempt] = useState(0);

  useLayoutEffect(()=>applyTheme(theme),[theme]);
  useEffect(()=>{
    let active = true;
    if (isTauri()) {
      void getCurrentWindow().setTheme(theme).then(()=>{
        if (active) setWindowError(null);
      }).catch(error=>{
        if (active) setWindowError(failure('window',error));
      });
    }
    return ()=>{active=false;};
  },[theme,retryAttempt]);

  function persistTheme(next:Theme) {
    if (persist) {
      void saveViewPreferences({theme:next}).then(()=>setStorageError(null))
        .catch(error=>setStorageError(failure('theme',error)));
    }
  }

  function toggleTheme() {
    const next = theme==='dark' ? 'light' : 'dark';
    setTheme(next);
    persistTheme(next);
  }

  function retry() {
    if (storageError) persistTheme(theme);
    if (windowError) setRetryAttempt(attempt=>attempt+1);
  }

  return {theme,toggleTheme,retry,errors:[storageError,windowError].filter((error):error is FeedbackError=>error!==null)};
}
