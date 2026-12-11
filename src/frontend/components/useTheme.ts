import {useEffect,useLayoutEffect,useState} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import type {Theme} from '../models/view';
import {saveViewPreferences} from '../services/sbxApi';
import {applyTheme} from '../services/theme';

export default function useTheme(initialTheme:Theme, persist:boolean) {
  const [theme,setTheme] = useState(initialTheme);
  const [storageError,setStorageError] = useState('');
  const [windowError,setWindowError] = useState('');

  useLayoutEffect(()=>applyTheme(theme),[theme]);
  useEffect(()=>{
    let active = true;
    if (isTauri()) {
      void getCurrentWindow().setTheme(theme).then(()=>{
        if (active) setWindowError('');
      }).catch(()=>{
        if (active) setWindowError('Darstellung des Fensterrahmens konnte nicht angepasst werden.');
      });
    }
    return ()=>{active=false;};
  },[theme]);

  function toggleTheme() {
    const next = theme==='dark' ? 'light' : 'dark';
    setTheme(next);
    if (persist) {
      void saveViewPreferences({theme:next}).then(()=>setStorageError(''))
        .catch(()=>setStorageError('Darstellung konnte nicht gespeichert werden.'));
    }
  }

  return {theme,toggleTheme,error:[storageError,windowError].filter(Boolean).join(' ')};
}
