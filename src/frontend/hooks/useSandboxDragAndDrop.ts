import {useState,type DragEvent} from 'react';
import type {Row} from '../models/sandbox';

const sandboxDragType = 'application/x-sbx-sandbox';

export default function useSandboxDragAndDrop(disabled:boolean,onMove:(name:string,group:string)=>void) {
  const [draggedSandbox,setDraggedSandbox] = useState<Row|null>(null);
  const [dropTarget,setDropTarget] = useState<string|null>(null);

  function onDragStart(event:DragEvent<HTMLButtonElement>, sandbox:Row) {
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData(sandboxDragType,sandbox.name);
    setDraggedSandbox(sandbox);
  }

  function onDragEnd() {
    setDraggedSandbox(null);
    setDropTarget(null);
  }

  function dropProps(group:string) {
    const acceptsDrop = !disabled&&draggedSandbox!==null&&draggedSandbox.group!==group;
    return {
      'data-drop-ready':acceptsDrop || undefined,
      'data-drop-active':(acceptsDrop&&dropTarget===group) || undefined,
      onDragOver(event:DragEvent<HTMLButtonElement>){
        if(!acceptsDrop||!event.dataTransfer.types.includes(sandboxDragType))return;
        event.preventDefault();
        event.dataTransfer.dropEffect='move';
        setDropTarget(group);
      },
      onDragLeave(event:DragEvent<HTMLButtonElement>){
        if(event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget))return;
        setDropTarget(current=>current===group?null:current);
      },
      onDrop(event:DragEvent<HTMLButtonElement>){
        if(!acceptsDrop||event.dataTransfer.getData(sandboxDragType)!==draggedSandbox?.name)return;
        event.preventDefault();
        onDragEnd();
        onMove(draggedSandbox.name,group);
      },
    };
  }

  return {onDragStart,onDragEnd,dropProps};
}
