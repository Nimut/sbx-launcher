import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type HTMLAttributes} from 'react';

type Side = 'sidebar' | 'details';
type Widths = Record<Side,number>;
type Sizes = Widths & {detailsHeight:number};
const defaults:Sizes = {sidebar:220,details:320,detailsHeight:280};
const minimum:Sizes = {sidebar:180,details:240,detailsHeight:160};
const storageKey = 'sbx-launcher.column-widths';
const handleWidth = 6;
const minimumListHeight = 160;

function loadSizes():Sizes {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return Object.fromEntries(Object.entries(defaults).map(([key,fallback])=>{
      const value = saved?.[key];
      return [key,typeof value==='number' && Number.isFinite(value) && value>=minimum[key as keyof Sizes] && value<=10000 ? value : fallback];
    })) as Sizes;
  } catch {
    return {...defaults};
  }
}

function fitWidths(preferred:Widths, available:number, sidebar:boolean, below:boolean):Widths {
  if (below) return {...preferred,sidebar:Math.max(minimum.sidebar,Math.min(preferred.sidebar,available+handleWidth))};
  if (!sidebar) return {...preferred,details:Math.max(minimum.details,Math.min(preferred.details,available))};
  const slack = preferred.sidebar+preferred.details-minimum.sidebar-minimum.details;
  const excess = Math.min(slack,Math.max(0,preferred.sidebar+preferred.details-available));
  const leftReduction = slack ? Math.round(excess*(preferred.sidebar-minimum.sidebar)/slack) : 0;
  return {sidebar:preferred.sidebar-leftReduction,details:preferred.details-(excess-leftReduction)};
}

export default function useResizableColumns(sidebar:boolean) {
  const appRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const drag = useRef<{side:Side;pointerId:number;position:number;size:number;horizontal:boolean}|null>(null);
  const [preferred,setPreferred] = useState(loadSizes);
  const [limits,setLimits] = useState({available:Infinity,bodyHeight:Infinity});
  const [resizing,setResizing] = useState<Side|null>(null);
  const [error,setError] = useState('');
  const {available,bodyHeight} = limits;
  const detailsBelow = available<minimum.details+(sidebar ? minimum.sidebar : 0);
  const widths = fitWidths(preferred,available,sidebar,detailsBelow);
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
      available:app.clientWidth-minMain-handleWidth*(sidebar ? 2 : 1),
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

  useEffect(()=>{
    try {
      localStorage.setItem(storageKey,JSON.stringify(preferred));
      setError('');
    } catch {
      setError('Spaltengrößen konnten nicht gespeichert werden.');
    }
  },[preferred]);

  function resize(side:Side, value:number) {
    const nextLimits = measureLimits();
    setLimits(nextLimits);
    const horizontal = detailsBelow && side==='details';
    const otherWidth = side==='sidebar' ? widths.details : sidebar ? widths.sidebar : 0;
    const min = horizontal ? minimum.detailsHeight : minimum[side];
    const max = horizontal ? nextLimits.bodyHeight-minimumListHeight
      : detailsBelow ? nextLimits.available+handleWidth : nextLimits.available-otherWidth;
    const next = Math.round(Math.max(min,Math.min(value,max)));
    setPreferred(current=>horizontal ? {...current,detailsHeight:next}
      : detailsBelow ? {...current,sidebar:next} : {...current,...widths,[side]:next});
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
        drag.current = {side,pointerId:event.pointerId,position:horizontal ? event.clientY : event.clientX,size,horizontal};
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
      onPointerCancel() { drag.current=null;setResizing(null); },
      onLostPointerCapture() { drag.current=null;setResizing(null); },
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
      onDoubleClick() { resize(side,horizontal ? defaults.detailsHeight : defaults[side]); },
    };
  }

  const style = {
    '--sidebar-width':`${widths.sidebar}px`,'--details-width':`${widths.details}px`,'--details-height':`${detailsHeight}px`,
  } as CSSProperties;
  return {appRef,mainRef,style,resizing,error,detailsBelow,handleProps};
}
