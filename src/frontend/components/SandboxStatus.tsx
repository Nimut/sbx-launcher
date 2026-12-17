function statusFor(status:string) {
  switch(status.toLowerCase()){
    case 'running':return {label:'Läuft',kind:'running'};
    case 'stopped':return {label:'Gestoppt',kind:'stopped'};
    default:return {label:status||'Unbekannt',kind:'other'};
  }
}

export default function SandboxStatus({status,compact=false}:{status:string;compact?:boolean}) {
  const {label,kind}=statusFor(status);
  return <span className={'status '+kind+(compact?' compact':'')}
    title={compact?label:undefined}
    role={compact?'img':undefined}
    aria-label={compact?`Status: ${label}`:undefined}>
    <i aria-hidden="true"/>{!compact&&label}
  </span>;
}
