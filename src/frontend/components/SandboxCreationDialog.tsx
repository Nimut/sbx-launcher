import {useEffect,useRef,useState} from 'react';
import {Box,FolderOpen,RotateCcw,X} from 'lucide-react';
import {failure,type FeedbackError} from '../models/feedback';
import appConfig from '../../app-config.json' with {type:'json'};
import {agents,suggestedDisplayName,type SandboxCreationForm,type SandboxResources} from '../models/sandboxCreation';
import {selectHostDirectory} from '../services/sbxApi';
import Feedback from './Feedback';
import SandboxResourceFields,{type ResourceInputs} from './SandboxResourceFields';
import '../styles/sandboxCreation.css';

type DialogProps={
  draft?:SandboxCreationForm;
  disabled:boolean;
  onClose:()=>void;
  onSubmit:(request:SandboxCreationForm)=>void;
};

export default function SandboxCreationDialog({draft,disabled,onClose,onSubmit}:DialogProps) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [agent,setAgent]=useState(draft?.agent??'');
  const [projectDir,setProjectDir]=useState(draft?.projectDir??'');
  const [customLabel,setCustomLabel]=useState<string|null>(draft?.label??null);
  const [resources,setResources]=useState<ResourceInputs>(()=>{
    if(!draft)return {};
    const {agent,label,projectDir,...values}=draft;
    return values;
  });
  const [choosing,setChoosing]=useState(false);
  const [error,setError]=useState<FeedbackError|null>(null);
  const suggestion=suggestedDisplayName(agent,projectDir);

  const label=customLabel??suggestion;
  const validResources=(values:ResourceInputs):values is SandboxResources=>!Object.values(values).includes(null);
  const canSubmit=!disabled&&!choosing&&!!projectDir.trim()&&!!agent&&validResources(resources);

  useEffect(()=>{dialog.current?.showModal();},[]);

  async function chooseDirectory(){
    setChoosing(true);
    setError(null);
    try {
      const selected=await selectHostDirectory(projectDir);
      if(selected!==null)setProjectDir(selected);
    } catch(cause) {
      setError(failure('directory',cause));
    } finally {
      setChoosing(false);
    }
  }

  return <dialog ref={dialog} className="sandbox-creation" aria-labelledby="creation-title" onClose={onClose}
    onCancel={event=>{if(choosing)event.preventDefault();}}>
    <form autoComplete="off" onSubmit={event=>{
      event.preventDefault();
      if(canSubmit)onSubmit({agent,projectDir,label:label.trim()?label:'',...resources});
    }}>
      <div className="creation-header">
        <Box size={23} aria-hidden="true"/><h2 id="creation-title">Neue Sandbox</h2>
        <button type="button" className="icon-btn" aria-label="Schließen" disabled={choosing}
          onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </div>
      <div className="creation-body">
        <div className="creation-field">
          <label htmlFor="project-dir">Projektordner</label>
          <div className="creation-input">
            <input id="project-dir" name="projectDir" required spellCheck={false} value={projectDir}
              title={projectDir} placeholder="Absoluter Pfad" aria-describedby="project-access" readOnly={choosing}
              onChange={event=>{setProjectDir(event.target.value);setError(null);}}/>
            <button type="button" disabled={choosing} onClick={chooseDirectory}><FolderOpen size={16}/> Ordner auswählen …</button>
          </div>
          <p id="project-access">Die Sandbox kann Dateien in diesem Ordner lesen und ändern.</p>
          {error&&<Feedback id="directory-feedback" error={error} compact/>}
        </div>
        <div className="creation-project">
          <label className="creation-field">Agent
            <select name="agent" required value={agent} onChange={event=>setAgent(event.target.value)}>
              <option value="" disabled>Agent auswählen</option>
              {agents.map(id=><option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <div className="creation-field">
            <label htmlFor="creation-label">Anzeigename</label>
            <div className="creation-input">
              <input id="creation-label" name="label" maxLength={appConfig.inputLimits.displayName} spellCheck={false}
                value={label} placeholder="SBX-Name verwenden" onChange={event=>setCustomLabel(event.target.value)}/>
              {customLabel!==null&&suggestion&&<button type="button" title="Namensvorschlag übernehmen"
                aria-label="Namensvorschlag übernehmen" onClick={()=>setCustomLabel(null)}><RotateCcw size={15}/></button>}
            </div>
          </div>
        </div>
        <SandboxResourceFields values={resources} onChange={setResources}/>
      </div>
      <div className="creation-actions">
        <button type="button" disabled={choosing} onClick={()=>dialog.current?.close()}>Abbrechen</button>
        <button className="primary" type="submit" disabled={!canSubmit}>Anlegen</button>
      </div>
    </form>
  </dialog>;
}
