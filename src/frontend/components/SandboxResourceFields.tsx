import type {SandboxResources} from '../models/sandboxCreation';
import {ChevronRight} from 'lucide-react';

const resources=[
  {name:'cpus',label:'CPUs',min:1,summary:(value:number)=>value===1?'1 CPU':`${value} CPUs`},
  {name:'memoryMib',label:'Arbeitsspeicher (MiB)',min:512,summary:(value:number)=>`${value} MiB RAM`},
  {name:'rootSizeGib',label:'Sandbox-Speicher (GiB)',min:1,summary:(value:number)=>`${value} GiB Sandbox`},
  {name:'dockerSizeGib',label:'Docker-Speicher (GiB)',min:1,summary:(value:number)=>`${value} GiB Docker`},
] as const;

export type ResourceInputs=Partial<Record<keyof SandboxResources,number|null>>;

type ResourceProps={
  values:ResourceInputs;
  onChange:(values:ResourceInputs)=>void;
};

export default function SandboxResourceFields({values,onChange}:ResourceProps) {
  const overrides=resources.flatMap(field=>{
    const value=values[field.name];
    if(value===undefined)return [];
    return value===null?'Eingabe prüfen':field.summary(value);
  });

  return <details className="creation-resources">
    <summary>
      <ChevronRight size={16} aria-hidden="true"/> Ressourcen
      <span>{overrides.join(' · ')||'SBX-Standard'}</span>
    </summary>
    <div className="resource-fields">
      {resources.map(({name,label,min})=><label key={name} className="creation-field">{label}
        <input type="number" name={name} min={min} max={4294967295} placeholder="SBX-Standard"
          defaultValue={values[name]??''} onInput={event=>{
            const input=event.currentTarget;
            const next={...values};
            if(!input.validity.valid)next[name]=null;
            else if(input.value==='')delete next[name];
            else next[name]=input.valueAsNumber;
            onChange(next);
          }}/>
        {values[name]===null&&<p>Ganze Zahl ab {min} eingeben.</p>}
      </label>)}
    </div>
  </details>;
}
