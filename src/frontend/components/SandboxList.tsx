import type {DragEvent} from 'react';
import {Box,ChevronDown,ChevronRight,Star} from 'lucide-react';
import {isSectionExpanded,sandboxTitle,type GroupSection,type Row} from '../models/sandbox';
import SandboxStatus from './SandboxStatus';

type SandboxListProps = {
  sections:GroupSection[];
  selected:string;
  collapsed:Record<string,boolean>;
  suspended:boolean;
  draggable:boolean;
  onCollapseChange:(id:string,collapsed:boolean)=>void;
  onSelect:(name:string)=>void;
  onOpen:(row:Row)=>void;
  onDragStart:(event:DragEvent<HTMLButtonElement>,row:Row)=>void;
  onDragEnd:()=>void;
};

export default function SandboxList({
  sections,selected,collapsed,suspended,draggable,
  onCollapseChange,onSelect,onOpen,onDragStart,onDragEnd,
}:SandboxListProps) {
  function renderSection(section:GroupSection,depth:number) {
    const {id,name,rows,children,count}=section;
    const label=name||'Ohne Gruppe';
    const expanded=isSectionExpanded(id,collapsed);
    return <section key={id} className="group-section">
      <button className="section-title" aria-expanded={expanded} onClick={()=>onCollapseChange(id,expanded)}>
        {expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
        <span className="section-label" title={label}>{label}</span>
        <span className="section-rule" aria-hidden="true"/>
        <span className="count">{count}</span>
      </button>
      {expanded&&<div className="section-content" data-deep={depth>=5 || undefined}>
        {children.map(child=>renderSection(child,depth+1))}
        {rows.map(renderSandbox)}
      </div>}
    </section>;
  }

  function renderSandbox(row:Row) {
    return <button key={row.name} data-sandbox-name={row.name} className={'sandbox '+(selected===row.name?'selected':'')}
      draggable={draggable} onDragStart={event=>onDragStart(event,row)} onDragEnd={onDragEnd}
      onClick={()=>onSelect(row.name)} onDoubleClick={()=>onOpen(row)}>
      <span className="sandbox-icon"><Box size={20}/></span>
      <span className="sandbox-name">
        <strong>{sandboxTitle(row)}</strong>
        <small>{row.label?row.name:row.agent||'Agent unbekannt'}</small>
      </span>
      {row.favorite&&<Star size={15} className="star" fill="currentColor"/>}
      <SandboxStatus status={row.status} compact/>
      <ChevronRight size={16} className="muted"/>
    </button>;
  }

  return <div className="list" inert={suspended||undefined} aria-disabled={suspended||undefined}>
    {sections.map(section=>renderSection(section,0))}
  </div>;
}
