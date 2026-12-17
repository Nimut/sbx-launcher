import {Moon,PanelLeft,RefreshCw,Sun} from 'lucide-react';
import logo from '../assets/sbx-launcher-logo.svg';
import type {Theme} from '../models/view';

type ToolbarProps = {
  theme:Theme;
  onToggleTheme:()=>void;
  onToggleSidebar:()=>void;
  onRefresh:()=>void;
};

export default function Toolbar({theme,onToggleTheme,onToggleSidebar,onRefresh}:ToolbarProps) {
  const dark=theme==='dark';
  return <header className="topbar">
    <div className="brand">
      <img className="brand-icon" src={logo} alt="" width={36} height={36}/>
      <div><strong>SBX Launcher</strong></div>
    </div>
    <div className="top-actions">
      <button className="icon-btn" title={dark?'Helle Ansicht aktivieren':'Dunkle Ansicht aktivieren'}
        aria-label="Dunkle Ansicht" aria-pressed={dark} onClick={onToggleTheme}>
        {dark?<Sun size={18}/>:<Moon size={18}/>}
      </button>
      <button className="icon-btn" title="Seitenleiste umschalten" aria-label="Seitenleiste umschalten" onClick={onToggleSidebar}>
        <PanelLeft size={18}/>
      </button>
      <button onClick={onRefresh}><RefreshCw size={15}/> Aktualisieren</button>
    </div>
  </header>;
}
