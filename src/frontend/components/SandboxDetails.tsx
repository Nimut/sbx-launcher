import {ArrowUpRight,Box,Terminal} from 'lucide-react';
import type useSandboxClipboard from '../hooks/useSandboxClipboard';
import type useSandboxLaunch from '../hooks/useSandboxLaunch';
import type useSandboxOrganization from '../hooks/useSandboxOrganization';
import type {InventoryAvailability} from '../models/inventoryAvailability';
import type {buildNotices} from '../models/notices';
import {sandboxTitle,type Group,type Row} from '../models/sandbox';
import CommandField from './CommandField';
import Feedback from './Feedback';
import SandboxOrganizationEditor from './SandboxOrganizationEditor';
import SandboxStatus from './SandboxStatus';

type LaunchAction = Pick<ReturnType<typeof useSandboxLaunch>,'busy'|'start'>;

type SandboxDetailsProps = {
  row:Row|undefined;
  groups:ReadonlyMap<string,Group>;
  availability:InventoryAvailability;
  missing:boolean;
  terminal:LaunchAction;
  shell:LaunchAction;
  clipboard:Pick<ReturnType<typeof useSandboxClipboard>,'busy'|'copy'>;
  organization:Pick<ReturnType<typeof useSandboxOrganization>,'entryFor'|'update'|'save'>|null;
  editingDisabled:boolean;
  notices:Pick<ReturnType<typeof buildNotices>,'launch'|'clipboard'|'organization'>;
};

export default function SandboxDetails({
  row,groups,availability,missing,terminal,shell,clipboard,organization,editingDisabled,notices,
}:SandboxDetailsProps) {
  const suspended=availability==='suspended';
  const inventoryBlocked=availability!=='available';
  const launchBlocked=inventoryBlocked||missing;

  return <aside id="details" className="details" inert={suspended||undefined} aria-disabled={suspended||undefined}>
    {row&&<>
      <div className="detail-top">
        <div className="detail-icon"><Box size={28} aria-hidden="true"/></div>
        <div className="detail-name">
          <h2>{sandboxTitle(row)}</h2>
          {row.label&&row.label!==row.name&&<p>{row.name}</p>}
        </div>
        <div className="detail-status"><SandboxStatus status={row.status}/></div>
      </div>
      <div className="detail-body">
        <div className="meta"><span>Agent</span><strong>{row.agent||'Unbekannt'}</strong></div>
        <div className="meta"><span>Gruppe</span><strong>{groups.get(row.group)?.path||'Ohne Gruppe'}</strong></div>
        {notices.launch.map(notice=><Feedback key={notice.id} {...notice}/>)}
        <div className="launch-buttons">
          <button disabled={launchBlocked||terminal.busy} className="primary" onClick={()=>void terminal.start(row.name)}>
            <Terminal size={17}/> Öffnen <ArrowUpRight size={15}/>
          </button>
          <button disabled={launchBlocked||shell.busy} onClick={()=>void shell.start(row.name)}>Linux-Shell</button>
        </div>
        {notices.clipboard&&<Feedback {...notices.clipboard}/>}
        {(['start','shell'] as const).map(kind=><CommandField key={kind} sandbox={row.name} kind={kind}
          disabled={clipboard.busy||inventoryBlocked} suspended={suspended}
          copyError={notices.clipboard?.error.commandKind===kind?notices.clipboard.error:undefined}
          onCopy={text=>void clipboard.copy(row.name,kind,text)}/>)}
        {organization&&<SandboxOrganizationEditor key={row.name} row={row} groups={[...groups.values()]} disabled={editingDisabled}
          entry={organization.entryFor(row.name)} notice={notices.organization}
          onChange={entry=>organization.update(row.name,entry)}
          onSave={()=>void organization.save(row.name)}/>}
      </div>
    </>}
    {(!row||availability==='unavailable')&&<div className="empty"><Box size={32}/><p>Sandbox auswählen</p></div>}
  </aside>;
}
