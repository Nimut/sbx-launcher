import {RefreshCw} from 'lucide-react';
import logo from '../assets/sbx-launcher-logo.svg';

type ToolbarProps = {
  onRefresh:()=>void;
};

export default function Toolbar({onRefresh}:ToolbarProps) {
  return <header className="topbar">
    <div className="brand">
      <img className="brand-icon" src={logo} alt="" width={36} height={36}/>
      <div><strong>SBX Launcher</strong></div>
    </div>
    <div className="top-actions">
      <button onClick={onRefresh}><RefreshCw size={15}/> Aktualisieren</button>
    </div>
  </header>;
}
