import {useEffect,useLayoutEffect,useState} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {applyTheme,loadTheme,saveTheme} from '../services/theme';

export default function useTheme() {
  const [theme,setTheme] = useState(loadTheme);
  const [storageError,setStorageError] = useState('');
  const [windowError,setWindowError] = useState('');

  useLayoutEffect(()=>applyTheme(theme),[theme]);
  useEffect(()=>{
    try {
      saveTheme(theme);
      setStorageError('');
    } catch {
      setStorageError('Darstellung konnte nicht gespeichert werden.');
    }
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

  return {theme,toggleTheme:()=>setTheme(current=>current==='dark' ? 'light' : 'dark'),error:[storageError,windowError].filter(Boolean).join(' ')};
}
