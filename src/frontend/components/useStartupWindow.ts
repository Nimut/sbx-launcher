import {useEffect,useRef} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {showMainWindow} from '../services/window';

export default function useStartupWindow(ready:boolean) {
  const attempted=useRef(false);
  useEffect(()=>{
    if(!ready||attempted.current||!isTauri())return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    void document.fonts.ready.then(()=>{
      // Let React finish selection and layout updates before revealing the native window.
      // A hidden webview can pause animation frames, so use the next event-loop turn.
      if(active)timer=setTimeout(()=>{
        if(!active||attempted.current)return;
        attempted.current=true;
        // The native startup controller reports failures in its system dialog.
        void showMainWindow().catch(()=>{});
      },0);
    });
    return ()=>{active=false;clearTimeout(timer);};
  },[ready]);
}
