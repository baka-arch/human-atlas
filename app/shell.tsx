import {Box, CircleEllipsis, GraduationCap, Pill, Search, Stethoscope} from 'lucide-react';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Button} from '@/components/ui/button';
import AmbientAudio from './ambient-audio';
import {useSalutation} from './greeting';

const destinations = [
  {name:'Explore', Icon:Box}, {name:'Clinical', Icon:Stethoscope},
  {name:'Materia Medica', Icon:Pill}, {name:'Study', Icon:GraduationCap},
] as const;
export type Destination = typeof destinations[number]['name'];

interface Props {
  destination: Destination;
  navigate: (next:Destination, trigger:HTMLButtonElement)=>void;
  name: string;
  canStudy: boolean;
  search: (trigger:HTMLButtonElement)=>void;
  searching: boolean;
  searchDisabled: boolean;
  menu: boolean;
  toggleMenu: ()=>void;
  audio: boolean;
  toggleAudio: (open:boolean)=>void;
  tools: ReactNode;
  /** Portrait phones draw the tabs at the bottom, so they follow the top bar in keyboard order. */
  navLast?: boolean;
}

export function Shell({destination,navigate,name,canStudy,search,searching,searchDisabled,menu,toggleMenu,audio,toggleAudio,tools,navLast=false}:Props) {
  const settings=useRef<HTMLDivElement>(null);
  const hello=useSalutation();
  const greeting=useRef<HTMLSpanElement>(null);
  const full=name?hello+', '+name:hello;
  // Prefer the whole greeting; when it does not fit, show the name alone. The salutation stays in the text
  // as visually hidden content, so the accessible text is always the complete greeting.
  const [compact,setCompact]=useState(false);
  useLayoutEffect(()=>{
    const element=greeting.current,context=document.createElement('canvas').getContext('2d');
    if(!element||!name||!context){setCompact(false);return;}
    const fit=()=>{
      const width=element.clientWidth;
      if(!width)return;
      const style=getComputedStyle(element);
      context.font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      setCompact(context.measureText(full).width>width+0.5);
    };
    fit();
    const observer=new ResizeObserver(fit);observer.observe(element);
    let live=true;void document.fonts?.ready.then(()=>{if(live)fit();});
    return ()=>{live=false;observer.disconnect();};
  },[full,name]);
  useEffect(()=>{
    if(!menu)return;
    const desktop=matchMedia('(min-width:1100px) and (min-height:601px)');
    const dismiss=()=>toggleMenu();
    const outside=(event:PointerEvent)=>{
      if(event.target instanceof Element && !settings.current?.contains(event.target) && !event.target.closest('.menu-trigger'))dismiss();
    };
    document.addEventListener('pointerdown',outside);
    desktop.addEventListener('change',dismiss);
    return ()=>{document.removeEventListener('pointerdown',outside);desktop.removeEventListener('change',dismiss);};
  },[menu,toggleMenu]);
  const tabs=<nav className="shell-nav" aria-label="Main navigation">
      {destinations.map(({name,Icon})=><button key={name} type="button"
        disabled={name==='Study' && !canStudy} aria-current={destination===name?'page':undefined}
        onClick={event=>navigate(name,event.currentTarget)}>
        <Icon size={18} aria-hidden="true"/><span>{name}</span>
      </button>)}
    </nav>;
  return <header className="app-shell studio-header">
    <div className="identity">
      <img src="/favicon.svg" alt="" width="32" height="32"/>
      <div><h1>Human Atlas</h1><span ref={greeting} className="profile-greeting" data-compact={compact||undefined} title={name?full:undefined}>{name?<><span className={compact?'sr-only':undefined}>{hello}, </span><span className="profile-greeting-name">{name}</span></>:hello}</span></div>
    </div>
    {!navLast&&tabs}
    <div className="shell-actions top-actions" role="group" aria-label="Atlas tools">
      <Button variant="ghost" className="shell-search" title={searchDisabled?'Pause the session to search anatomy':'Search anatomy (/)'} aria-label="Search anatomy"
        disabled={searchDisabled}
        aria-keyshortcuts="/" aria-expanded={searching} onClick={event=>search(event.currentTarget)}>
        <Search size={18}/><span>Search</span><kbd>/</kbd>
      </Button>
      <div className="shell-audio"><AmbientAudio open={audio} setOpen={toggleAudio}/></div>
      <Button variant="ghost" className="menu-trigger" aria-label="Study tools menu" title="Study tools"
        aria-controls="shell-settings" aria-expanded={menu} onClick={toggleMenu}><CircleEllipsis size={18}/></Button>
      <div ref={settings} id="shell-settings" className={`shell-settings desktop-tools ${menu?'tools-menu glass':''}`}>{tools}</div>
    </div>
    {navLast&&tabs}
  </header>;
}
