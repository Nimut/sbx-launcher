import type {Ref} from 'react';
import {Check} from 'lucide-react';
import appConfig from '../../app-config.json' with {type:'json'};

type Props = {
  depth:number;
  inputRef:Ref<HTMLInputElement>;
  name:string;
  busy:boolean;
  canSave:boolean;
  nameConflict:boolean;
  onNameChange:(name:string)=>void;
  onSave:()=>void;
  onCancel:()=>void;
};

export default function GroupCreationForm({depth,inputRef,name,busy,canSave,nameConflict,onNameChange,onSave,onCancel}:Props) {
  return <form className="group-form" style={{marginInlineStart:Math.min(depth,6)*12}}
    onSubmit={event=>{event.preventDefault();onSave();}}
    onKeyDown={event=>{
      if(event.key!=='Escape'||busy)return;
      event.preventDefault();
      onCancel();
    }}>
    <input ref={inputRef} autoFocus value={name} disabled={busy} maxLength={appConfig.inputLimits.groupName}
      aria-invalid={nameConflict||undefined}
      aria-describedby={nameConflict?'group-create-feedback':undefined}
      onChange={event=>onNameChange(event.target.value)} placeholder="Gruppenname" aria-label="Gruppenname"/>
    <button aria-label="Gruppe speichern" disabled={!canSave}><Check size={16}/></button>
  </form>;
}
