/// <reference types="vite/client" />
import {useState} from 'react';
import AboutDialog from './AboutDialog';
import {AlertCircle,CheckCircle2,Moon,Sun} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import type {RefreshSource} from '../hooks/useInventory';
import type {PreferenceActivity} from '../hooks/usePreferences';
import type {Notice} from '../models/notices';
import type {Theme} from '../models/view';
import type {CommandKind} from '../models/sandbox';

const buildNumber=import.meta.env.VITE_BUILD_NUMBER;
const versionLabel=`v${version}${buildNumber?` · Build ${buildNumber}`:''}`;

type FooterProps = {
  theme:Theme;
  onToggleTheme:()=>void;
  latestNotice?:Notice;
  refreshSource:RefreshSource|null;
  preferenceActivity:PreferenceActivity|null;
  creating?:string;
  terminalBusy:boolean;
  shellBusy:boolean;
  copying:CommandKind|null;
  savingTheme:boolean;
  applyingWindow:boolean;
  savingColumns:boolean;
  message:string;
  updatedAt:number|null;
};

const preferenceMessages:Record<PreferenceActivity,string>={
  load:'Einstellungen werden geladen …',
  recreate:'Einstellungen werden neu erstellt …',
  createGroup:'Gruppe wird angelegt …',
  deleteGroup:'Gruppe wird gelöscht …',
  moveSandbox:'Sandbox wird verschoben …',
  saveOrganization:'Sandbox-Einstellungen werden gespeichert …',
};

function footerStatus({
  latestNotice,refreshSource,preferenceActivity,terminalBusy,shellBusy,copying,
  savingTheme,applyingWindow,savingColumns,creating,message,updatedAt,
}:FooterProps) {
  const refreshText='Sandboxes werden aktualisiert …';
  if(refreshSource==='manual')return {kind:'pending',text:refreshText};
  if(preferenceActivity)return {kind:'pending',text:preferenceMessages[preferenceActivity]};
  if(terminalBusy)return {kind:'pending',text:'Terminal wird geöffnet …'};
  if(shellBusy)return {kind:'pending',text:'Linux-Shell wird geöffnet …'};
  if(copying)return {kind:'pending',text:copying==='start'?'Startbefehl wird kopiert …':'Shell-Befehl wird kopiert …'};
  if(savingTheme)return {kind:'pending',text:'Darstellung wird gespeichert …'};
  if(applyingWindow)return {kind:'pending',text:'Fensterrahmen wird angepasst …'};
  if(savingColumns)return {kind:'pending',text:'Spaltengrößen werden gespeichert …'};
  if(creating!==undefined)return {kind:'pending',text:creating?`Sandbox „${creating}“ wird angelegt …`:'Sandbox wird angelegt …'};
  if(latestNotice)return {kind:'error',text:latestNotice.error.title};
  if(refreshSource==='automatic')return {kind:'pending',text:refreshText};
  if(message)return {kind:'success',text:message};
  if(updatedAt!==null)return {kind:'success',text:`Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}`};
  return {kind:'idle',text:'Bereit'};
}

export default function Footer(props:FooterProps) {
  const [aboutOpen,setAboutOpen]=useState(false);
  const {kind,text}=footerStatus(props);
  const dark=props.theme==='dark';
  return <>
    <footer>
      <span role="status" className="footer-feedback">
        {kind==='error'&&<AlertCircle className="feedback-error-icon" size={17} aria-hidden="true"/>}
        {kind==='success'&&<CheckCircle2 className="feedback-success-icon" size={17} aria-hidden="true"/>}
        <span className="footer-message" title={text}>{text}</span>
      </span>
      <button className="icon-btn" title={dark?'Helle Ansicht aktivieren':'Dunkle Ansicht aktivieren'}
        aria-label="Dunkle Ansicht" aria-pressed={dark} onClick={props.onToggleTheme}>
        {dark?<Sun size={16}/>:<Moon size={16}/>}
      </button>
      <button className="version-button" title="Über SBX Launcher" aria-haspopup="dialog"
        onClick={()=>setAboutOpen(true)}>{versionLabel}</button>
    </footer>
    {aboutOpen&&<AboutDialog version={versionLabel} updatedAt={props.updatedAt}
      errorCode={props.latestNotice?.error.code} onClose={()=>setAboutOpen(false)}/>}
  </>;
}
