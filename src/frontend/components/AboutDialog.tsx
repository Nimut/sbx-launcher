import {useEffect,useRef,useState} from 'react';
import {Check,ChevronRight,Copy,X} from 'lucide-react';
import logo from '../assets/sbx-launcher-logo.svg';
import type {SystemInfo} from '../models/about';
import {copy,systemInfo} from '../services/sbxApi';
import ThirdPartyLicenses from './ThirdPartyLicenses';
import '../styles/about.css';

type AboutProps = {
  version:string;
  updatedAt:number|null;
  errorCode?:string;
  onClose:()=>void;
};

function Diagnostics({version,updatedAt,errorCode}:Omit<AboutProps,'onClose'>) {
  const [info,setInfo]=useState<SystemInfo|null>();
  const [clipboard,setClipboard]=useState<'idle'|'pending'|'copied'|'failed'>('idle');
  useEffect(()=>{systemInfo().then(setInfo,()=>setInfo(null));},[]);

  // Only these fields go into the clipboard. Keep local paths and error details separate.
  const rows=info?[
    ['Betriebssystem',info.os],
    ['SBX CLI',info.sbxVersion??'Nicht ermittelt'],
    ['Architektur',info.arch],
    ['Tauri',info.tauri],
    ['Verfügbare CPUs',info.cpus?.toString()??'Unbekannt'],
    ['WebView',info.webview??'Nicht ermittelt'],
    ['Fenster',`${window.innerWidth} × ${window.innerHeight} · ${Math.round(window.devicePixelRatio*100)} %`],
    ['Letzte Aktualisierung',updatedAt===null?'Keine':new Date(updatedAt).toLocaleString('de-DE')],
  ]:[];
  if(errorCode)rows.push(['Fehlercode',errorCode]);

  async function copyInfo(){
    setClipboard('pending');
    try {
      await copy([`SBX Launcher ${version}`,...rows.map(([key,value])=>`${key}: ${value}`)].join('\n'));
      setClipboard('copied');
    } catch {
      setClipboard('failed');
    }
  }

  return <section aria-labelledby="system-title">
    <div className="about-heading">
      <h3 id="system-title">Systeminformationen</h3>
      {info&&<button onClick={copyInfo} disabled={clipboard==='pending'} aria-live="polite">
        {clipboard==='copied'?<Check size={15}/>:<Copy size={15}/>}
        {clipboard==='copied'?'Kopiert':clipboard==='failed'?'Erneut kopieren':'Kopieren'}
      </button>}
    </div>
    {clipboard==='failed'&&<p role="alert">Kopieren fehlgeschlagen.</p>}
    {info?<><dl className="system-data">
      {rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {(info.sbxPath||info.settingsPath)&&<details className="system-paths">
      <summary><ChevronRight size={15}/>Lokale Pfade</summary>
      <p>Diese Pfade werden beim Kopieren ausgelassen.</p>
      <dl>
        {info.sbxPath&&<div><dt>SBX CLI</dt><dd>{info.sbxPath}</dd></div>}
        {info.settingsPath&&<div><dt>Einstellungen</dt><dd>{info.settingsPath}</dd></div>}
      </dl>
    </details>}</>:<p>{info===null?'Systeminformationen konnten nicht geladen werden.':'Systeminformationen werden geladen …'}</p>}
  </section>;
}

export default function AboutDialog({onClose,...props}:AboutProps) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className="about-dialog" aria-labelledby="about-title" onClose={onClose}>
    <div className="about-header">
      <img src={logo} alt="" width={38} height={38}/>
      <div><h2 id="about-title">Über SBX Launcher</h2><p>{props.version}</p></div>
      <button className="icon-btn" aria-label="Schließen" onClick={()=>dialog.current?.close()}><X size={18}/></button>
    </div>
    <div className="about-body">
      <Diagnostics {...props}/>
      <ThirdPartyLicenses/>
    </div>
  </dialog>;
}
