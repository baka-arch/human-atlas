import {useEffect} from 'react';

/**
 * Android predictive Back (Phase 8).
 *
 * Claims: each owner of dismissible state (open sheet, panel, menu, examination, non-root
 * destination) claims Back while it has something to dismiss. The native layer enables its
 * Back callback only while some claim is active; at the root Android plays its own
 * back-to-home animation and moves the task to the background.
 *
 * Preview: while the gesture is in progress the surface that Back would close follows it
 * (Material predictive Back: scale towards 94%), springs back on cancel and settles while it
 * closes on commit. Nothing previews under reduced motion, for confirmation steps
 * (examination pause) or for destination changes. Previews use inline `scale` only, so the
 * sheet's detent transform and every existing transition stay untouched.
 */
type Sink=(enabled:boolean)=>void;
const claims=new Map<string,boolean>();
let sink:Sink|null=null,last:boolean|null=null;
const flush=()=>{
 const enabled=[...claims.values()].some(Boolean);
 document.documentElement.toggleAttribute('data-back-claimed',enabled);
 if(sink&&enabled!==last){last=enabled;sink(enabled);}
};
export function setBackSink(next:Sink|null){sink=next;last=null;flush();}
/** Re-send the current state, for example after the app returns to the foreground. */
export function resyncBack(){last=null;flush();}
export function claimBack(key:string,active:boolean){
 if(active)claims.set(key,true);else claims.delete(key);
 flush();
}
export function useBackClaim(key:string,active:boolean){
 useEffect(()=>{claimBack(key,active);return ()=>claimBack(key,false);},[key,active]);
}

/** Returns the surface Back would close now, or null when Back confirms, navigates or exits. */
type Provider=()=>HTMLElement|null;
const providers=new Map<string,{priority:number;get:Provider}>();
export function useBackPreview(key:string,priority:number,get:Provider){
 useEffect(()=>{providers.set(key,{priority,get});return ()=>{providers.delete(key);};},[key,priority,get]);
}
const previewTarget=()=>{
 for(const {get} of [...providers.values()].sort((a,b)=>b.priority-a.priority)){
  const el=get();if(el)return el;
 }
 return null;
};

let preview:HTMLElement|null=null;
const reduceMotion=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheetLike=(el:HTMLElement)=>getComputedStyle(el).borderTopLeftRadius!=='0px'&&el.getBoundingClientRect().bottom>=innerHeight-120;
const scaleFor=(progress:number)=>1-.06*Math.min(1,Math.max(0,progress));
function settle(el:HTMLElement,from:string){
 el.style.removeProperty('scale');el.style.removeProperty('transform-origin');el.removeAttribute('data-back-preview');
 if(from&&from!=='1'&&typeof el.animate==='function')el.animate([{scale:from},{scale:'1'}],{duration:160,easing:'cubic-bezier(.2,.8,.2,1)'});
}
export function backStarted(edge:'left'|'right'|'none',progress:number){
 backCancelled();
 // A system Back gesture takes over from any sheet drag in progress.
 document.dispatchEvent(new Event('atlas-back-gesture'));
 if(reduceMotion())return;
 const el=previewTarget();
 if(!el)return;
 preview=el;
 el.setAttribute('data-back-preview',edge);
 // Bottom sheets shrink towards their bottom edge, side surfaces towards the edge opposite the swipe.
 el.style.transformOrigin=sheetLike(el)?'50% 100%':edge==='right'?'0% 50%':'100% 50%';
 backProgressed(progress);
}
export function backProgressed(progress:number){
 if(preview)preview.style.scale=String(scaleFor(progress));
}
export function backCancelled(){
 const el=preview;preview=null;
 if(el)settle(el,el.style.scale);
}
/**
 * The gesture committed: the owner dismisses its surface, whose exit starts from the previewed
 * scale. No spring-back animation here: close transitions wait for running animations on the
 * surface, so one would hold the exit. A surface that stays mounted is reset after the exit time.
 */
export function backCommitted(){
 const el=preview;preview=null;
 if(!el)return;
 el.removeAttribute('data-back-preview');
 window.setTimeout(()=>{if(el.isConnected&&!el.hasAttribute('data-back-preview')){el.style.removeProperty('scale');el.style.removeProperty('transform-origin');}},400);
}
