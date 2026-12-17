/// <reference types="vite/client" />
import {AlertCircle,CheckCircle2} from 'lucide-react';
import {version} from '../../backend/tauri.conf.json';
import type {Notice} from '../models/notices';

const buildNumber=import.meta.env.VITE_BUILD_NUMBER;

type FooterProps = {
  notices:readonly Notice[];
  refreshing:boolean;
  busy:boolean;
  message:string;
  updatedAt:number|null;
};

function footerStatus({notices,refreshing,busy,message,updatedAt}:FooterProps) {
  if(notices.length)return {kind:'error',text:notices.map(notice=>notice.error.title).join(' · ')};
  if(refreshing)return {kind:'pending',text:'Sandboxes werden aktualisiert …'};
  if(busy)return {kind:'pending',text:'Vorgang wird ausgeführt …'};
  if(message)return {kind:'success',text:message};
  if(updatedAt!==null)return {kind:'success',text:`Aktualisiert ${new Date(updatedAt).toLocaleTimeString('de-DE')}`};
  return {kind:'idle',text:'Bereit'};
}

export default function Footer(props:FooterProps) {
  const {kind,text}=footerStatus(props);
  return <footer>
    <span role="status" className="footer-feedback">
      {kind==='error'&&<AlertCircle className="feedback-error-icon" size={17} aria-hidden="true"/>}
      {kind==='success'&&<CheckCircle2 className="feedback-success-icon" size={17} aria-hidden="true"/>}
      <span className="footer-message" title={text}>{text}</span>
    </span>
    <span>v{version}{buildNumber&&` · Build ${buildNumber}`}</span>
  </footer>;
}
