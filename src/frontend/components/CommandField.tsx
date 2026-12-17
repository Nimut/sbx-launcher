import {useEffect,useRef} from 'react';
import {Copy} from 'lucide-react';
import type {FeedbackError} from '../models/feedback';
import {command,type CommandKind} from '../models/sandbox';

const labels={
  start:{label:'Startbefehl',copyLabel:'Startbefehl kopieren'},
  shell:{label:'Shell-Befehl',copyLabel:'Shell-Befehl kopieren'},
};

type CommandFieldProps = {
  sandbox:string;
  kind:CommandKind;
  disabled:boolean;
  suspended:boolean;
  copyError?:FeedbackError;
  onCopy:(text:string)=>void;
};

export default function CommandField({sandbox,kind,disabled,suspended,copyError,onCopy}:CommandFieldProps) {
  const inputRef=useRef<HTMLInputElement>(null);
  const {label,copyLabel}=labels[kind];
  const value=command(sandbox,kind);

  useEffect(()=>{
    if(!copyError||suspended)return;
    const input=inputRef.current;
    input?.focus();
    input?.select();
  },[copyError,suspended]);

  return <>
    <label className="command-label">{label}</label>
    <div className="command">
      <input ref={inputRef} readOnly aria-label={label} aria-describedby={copyError?'clipboard-feedback':undefined}
        value={value} onFocus={event=>event.target.select()}/>
      <button title={copyLabel} aria-label={copyLabel} disabled={disabled} onClick={()=>onCopy(value)}>
        <Copy size={16}/>
      </button>
    </div>
  </>;
}
