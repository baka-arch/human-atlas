import {Box, CircleEllipsis, GraduationCap, Pill, Search, Stethoscope} from 'lucide-react';
import {useEffect,useRef,type ReactNode} from 'react';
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
      <div><h1>Human Atlas</h1><span className="profile-greeting" title={name || undefined}>{name ? hello+', '+name : hello}</span></div>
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
