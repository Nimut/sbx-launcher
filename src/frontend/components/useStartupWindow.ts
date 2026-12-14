import {useEffect,useRef} from 'react';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';

export default function useStartupWindow(ready:boolean) {
  const shown=useRef(false);
  useEffect(()=>{
    if(!ready||shown.current||!isTauri())return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    void document.fonts.ready.then(()=>{
      // Let React finish selection and layout updates before revealing the native window.
      // A hidden webview can pause animation frames, so use the next event-loop turn.
      if(active)timer=setTimeout(()=>{
        if(!active||shown.current)return;
        shown.current=true;
        void getCurrentWindow().show().catch(error=>console.error('Fenster konnte nicht angezeigt werden:',error));
      },0);
    });
    return ()=>{active=false;clearTimeout(timer);};
  },[ready]);
}
