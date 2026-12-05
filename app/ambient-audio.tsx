import {nativePlatform} from './platform';
import {appInactive} from './app-state';
import {useEffect,useRef,useState} from 'react';
import {CloudRain,BookOpen,Music,X} from 'lucide-react';
import {startSoundscape,type SoundscapeId} from './ambient-synth';

// Original ambience generated on the device (see ambient-synth.ts). No streams or recordings.
const STREAMS=[
 {id:'rain',label:'Soft rain',icon:CloudRain},
 {id:'library',label:'Library',icon:BookOpen},
 {id:'lofi',label:'Lofi beats',icon:Music},
] as const satisfies readonly {id:SoundscapeId;label:string;icon:unknown}[];
type StreamId=typeof STREAMS[number]['id'];
const VOLUME=.6;

export default function AmbientAudio({open,setOpen}:{open:boolean;setOpen:(open:boolean)=>void}){
 const toggleRef=useRef<HTMLButtonElement>(null);
 const restoreFocus=useRef(false);
 const [active,setActive]=useState<StreamId|null>(null),[failed,setFailed]=useState<StreamId|null>(null);
 useEffect(()=>{
  if(!open && restoreFocus.current)toggleRef.current?.focus();
 },[open]);
 useEffect(()=>{
  if(!active)return;
  let current=true,ctx:AudioContext|undefined,master:GainNode|undefined,scape:{stop():void}|undefined;
  try{
   const Context=window.AudioContext??(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   ctx=new Context!();
   master=ctx.createGain();
   master.gain.setValueAtTime(0,ctx.currentTime);
   master.gain.linearRampToValueAtTime(VOLUME,ctx.currentTime+1.2);
   master.connect(ctx.destination);
   scape=startSoundscape(ctx,active,master);
   ctx.resume().catch(()=>{if(current)setFailed(active);});
  }catch{setFailed(active);}
  // Android: stop ambience when the app leaves the foreground, matching the native lifecycle.
  const background=()=>{if(appInactive()){void ctx?.suspend().catch(()=>{});setActive(null);}};
  if(nativePlatform()==='android')document.addEventListener('atlas-app-state',background);
  return ()=>{document.removeEventListener('atlas-app-state',background);current=false;scape?.stop();master?.disconnect();ctx?.close().catch(()=>{});};
 },[active]);
 const ActiveIcon=STREAMS.find(s=>s.id===active)?.icon??Music;
 const pick=(id:StreamId)=>{setFailed(null);setActive(cur=>cur===id?null:id);};
 if(!open)return <button type="button" ref={toggleRef} className="ambient-toggle glass" title="Ambient study sound" aria-label="Ambient study sound" onClick={()=>{restoreFocus.current=true;setOpen(true);}}><ActiveIcon size={16}/></button>;
 return <div className="ambient-widget glass" role="region" aria-label="Ambient study sound player">
  <div className="ambient-head"><span>Study ambience</span><button type="button" title="Hide ambience widget" autoFocus onClick={()=>setOpen(false)} aria-label="Hide ambience widget"><X size={14}/></button></div>
  {STREAMS.map(s=><button type="button" key={s.id} className={active===s.id?'active':''} onClick={()=>pick(s.id)} aria-pressed={active===s.id}>
   <s.icon size={15}/><span>{s.label}</span>{failed===s.id&&active===s.id?<em>audio unavailable</em>:active===s.id?<i className="ambient-eq"><b/><b/><b/></i>:null}
  </button>)}
 </div>;
}
