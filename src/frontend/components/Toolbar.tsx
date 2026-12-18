import ProgressButton from './ProgressButton';
import {Plus,RefreshCw} from 'lucide-react';
import logo from '../assets/sbx-launcher-logo.svg';

type ToolbarProps = {
  onRefresh:()=>void;
  onNewSandbox:()=>void;
  creationDisabled:boolean;
  creating:boolean;
  creationFailed:boolean;
};

export default function Toolbar({onRefresh,onNewSandbox,creationDisabled,creating,creationFailed}:ToolbarProps) {
  return <header className="topbar">
    <div className="brand">
      <img className="brand-icon" src={logo} alt="" width={36} height={36}/>
      <div><strong>SBX Launcher</strong></div>
    </div>
    <div className="top-actions">
      <button onClick={onRefresh}><RefreshCw size={15}/> Aktualisieren</button>
      <ProgressButton busy={creating} failed={creationFailed} pendingLabel="Wird angelegt …"
        className="primary" onClick={onNewSandbox} disabled={creationDisabled} aria-haspopup="dialog">
        <Plus size={16}/> Neue Sandbox
      </ProgressButton>
    </div>
  </header>;
}
