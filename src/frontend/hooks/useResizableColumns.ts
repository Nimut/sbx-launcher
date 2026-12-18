import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type HTMLAttributes} from 'react';
import {defaultSizes as defaults,minimumSizes as minimum,maximumSize,type ColumnSizes} from '../models/view';
import {saveViewPreferences} from '../services/sbxApi';
import {failure,keepFailureOrder,type FeedbackError} from '../models/feedback';
import appConfig from '../../app-config.json' with {type:'json'};

type Side = 'sidebar' | 'details';
type Widths = Record<Side,number>;
type Dimension = keyof ColumnSizes;
const handleWidth = 6;
const collapsedSidebarWidth = 42;
const {minimumListHeight} = appConfig.layout;

function fitWidths(preferred:Widths, available:number, sidebar:boolean, below:boolean):Widths {
  if (below) return {...preferred,sidebar:Math.max(minimum.sidebar,Math.min(preferred.sidebar,available+handleWidth))};
  if (!sidebar) return {...preferred,details:Math.max(minimum.details,Math.min(preferred.details,available))};
  const slack = preferred.sidebar+preferred.details-minimum.sidebar-minimum.details;
  const excess = Math.min(slack,Math.max(0,preferred.sidebar+preferred.details-available));
  const leftReduction = slack ? Math.round(excess*(preferred.sidebar-minimum.sidebar)/slack) : 0;
  return {sidebar:preferred.sidebar-leftReduction,details:preferred.details-(excess-leftReduction)};
}

export default function useResizableColumns(sidebar:boolean,initial:ColumnSizes|undefined,persist:boolean,reportReadError:(cause:unknown)=>void) {
  const appRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const drag = useRef<{side:Side;pointerId:number;position:number;size:number;horizontal:boolean;original:ColumnSizes}|null>(null);
  const [preferred,setPreferred] = useState(initial ?? defaults);
  const latest = useRef(preferred);
  const failed = useRef(new Set<Dimension>());
  const [adjusted,setAdjusted] = useState<{available:number;widths:Widths}|null>(null);
  const [limits,setLimits] = useState({available:Infinity,bodyHeight:Infinity});
  const [resizing,setResizing] = useState<Side|null>(null);
  const [pendingSaves,setPendingSaves] = useState(0);
  const [error,setError] = useState<FeedbackError|null>(null);
  const {available,bodyHeight} = limits;
  const detailsBelow = available<minimum.details+(sidebar ? minimum.sidebar : 0);
  // Keep the other handle still while resizing. Refit from the preferred sizes when space changes.
  const widths = sidebar&&!detailsBelow&&adjusted?.available===available
    ? adjusted.widths : fitWidths(preferred,available,sidebar,detailsBelow);
  const detailsHeight = Math.max(minimum.detailsHeight,Math.min(preferred.detailsHeight,bodyHeight-minimumListHeight));

  function measureLimits() {
    const app = appRef.current, main = mainRef.current;
    if (!app || !main || window.matchMedia('(max-width:700px)').matches) return {available:Infinity,bodyHeight:Infinity};
    // Measure the intrinsic list width, including nesting, fonts, padding and
    // the vertical scrollbar, without duplicating any content.
    const previous = main.style.width;
    main.style.width = 'min-content';
    const minMain = Math.ceil(main.getBoundingClientRect().width);
    main.style.width = previous;
    const chromeHeight = (app.querySelector('.topbar')?.getBoundingClientRect().height ?? 62)
      +(app.querySelector('footer')?.getBoundingClientRect().height ?? 34);
    return {
      available:app.clientWidth-minMain-handleWidth-(sidebar ? handleWidth : collapsedSidebarWidth),
      bodyHeight:app.clientHeight-chromeHeight-handleWidth,
    };
  }

  function updateLimits() {
    const next = measureLimits();
    setLimits(current=>current.available===next.available && current.bodyHeight===next.bodyHeight ? current : next);
  }
  useLayoutEffect(updateLimits);
  useEffect(()=>{
    const observer = new ResizeObserver(updateLimits);
    if (appRef.current) observer.observe(appRef.current);
    if (mainRef.current) observer.observe(mainRef.current);
    return ()=>observer.disconnect();
  },[sidebar]);

  function setSizes(sizes:ColumnSizes) {
    latest.current = sizes;
    setPreferred(sizes);
  }

  function restoreSizes(saved:ColumnSizes|undefined) {
    if (!saved) return;
    drag.current = null;
    setResizing(null);
    setAdjusted(null);
    const sizes = {...saved};
    for (const key of failed.current) sizes[key] = latest.current[key];
    setSizes(sizes);
  }

  async function saveSizes(keys:Dimension[]) {
    if (!persist||!keys.length) return;
    const columns = Object.fromEntries(keys.map(key=>[key,latest.current[key]]));
    setPendingSaves(count=>count+1);
    try {
      await saveViewPreferences({columns});
      for (const key of keys) failed.current.delete(key);
      if (!failed.current.size) setError(null);
    } catch (error) {
      for (const key of keys) failed.current.add(key);
      const issue = failure('columns',error);
      setError(previous=>keepFailureOrder(issue,previous));
      reportReadError(error);
    } finally {
      setPendingSaves(count=>count-1);
    }
  }

  function finishResize() {
    const start = drag.current;
    drag.current = null;
    setResizing(null);
    if (!start) return;
    const key = start.horizontal ? 'detailsHeight' : start.side;
    if (latest.current[key]!==start.original[key]) void saveSizes([key]);
  }

  function resize(side:Side, value:number) {
    const nextLimits = measureLimits();
    setLimits(nextLimits);
    const horizontal = detailsBelow && side==='details';
    const otherWidth = side==='sidebar' ? widths.details : sidebar ? widths.sidebar : 0;
    const min = horizontal ? minimum.detailsHeight : minimum[side];
    const max = horizontal ? nextLimits.bodyHeight-minimumListHeight
      : detailsBelow ? nextLimits.available+handleWidth : nextLimits.available-otherWidth;
    const next = Math.round(Math.max(min,Math.min(value,max,maximumSize)));
    const key = horizontal ? 'detailsHeight' : side;
    const start = drag.current;
    const size = horizontal ? detailsHeight : widths[side];
    if (next===size) return;
    const preferredSize = start&&next===start.size ? start.original[key] : next;
    if (!horizontal) {
      setAdjusted(sidebar&&!detailsBelow ? {available:nextLimits.available,widths:{...widths,[side]:next}} : null);
    }
    setSizes({...latest.current,[key]:preferredSize});
    if (!start) void saveSizes([key]);
  }

  function resetSize(key:Dimension) {
    if (latest.current[key]===defaults[key]) return;
    setAdjusted(null);
    setSizes({...latest.current,[key]:defaults[key]});
    void saveSizes([key]);
  }

  function handleProps(side:Side):HTMLAttributes<HTMLDivElement> {
    const horizontal = detailsBelow && side==='details';
    const size = horizontal ? detailsHeight : widths[side];
    const min = horizontal ? minimum.detailsHeight : minimum[side];
    const otherWidth = side==='sidebar' ? widths.details : sidebar ? widths.sidebar : 0;
    const max = horizontal ? bodyHeight-minimumListHeight : detailsBelow ? available+handleWidth : available-otherWidth;
    return {
      role:'separator',tabIndex:0,'aria-orientation':horizontal ? 'horizontal' : 'vertical',
      'aria-label':side==='sidebar' ? 'Breite der Seitenleiste' : horizontal ? 'Höhe der Detailansicht' : 'Breite der Detailansicht',
      'aria-controls':side,'aria-valuemin':min,'aria-valuenow':size,
      'aria-valuemax':Number.isFinite(max) ? Math.max(min,max) : undefined,
      'aria-valuetext':`${size} Pixel`,
      onPointerDown(event) {
        if (event.button!==0 || !event.isPrimary) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {side,pointerId:event.pointerId,position:horizontal ? event.clientY : event.clientX,size,horizontal,original:latest.current};
        setResizing(side);
      },
      onPointerMove(event) {
        const start = drag.current;
        if (!start || start.side!==side || start.pointerId!==event.pointerId || start.horizontal!==horizontal) return;
        const position = horizontal ? event.clientY : event.clientX;
        resize(side,start.size+(position-start.position)*(side==='sidebar' ? 1 : -1));
      },
      onPointerUp(event) {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      },
      onPointerCancel:finishResize,
      onLostPointerCapture:finishResize,
      onKeyDown(event) {
        const step = event.shiftKey ? 40 : 10;
        const backward = horizontal ? 'ArrowUp' : 'ArrowLeft';
        const forward = horizontal ? 'ArrowDown' : 'ArrowRight';
        if (event.key===backward || event.key===forward) {
          event.preventDefault();
          resize(side,size+step*(event.key===forward ? 1 : -1)*(side==='sidebar' ? 1 : -1));
        } else if (event.key==='Home') {
          event.preventDefault();
          resize(side,min);
        }
      },
      onDoubleClick() { resetSize(horizontal ? 'detailsHeight' : side); },
    };
  }

  const style = {
    '--collapsed-sidebar-width':`${collapsedSidebarWidth}px`,
    '--sidebar-width':`${widths.sidebar}px`,'--details-width':`${widths.details}px`,'--details-height':`${detailsHeight}px`,
  } as CSSProperties;
  return {appRef,mainRef,style,resizing,saving:pendingSaves>0,error,retry:()=>void saveSizes([...failed.current]),restoreSizes,detailsBelow,handleProps,sizes:preferred};
}
