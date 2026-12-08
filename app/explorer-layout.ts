import {useEffect,useState,type PointerEvent as ReactPointerEvent} from 'react';

/**
 * Explorer layouts (DESIGN.md P-6c, P-6d). Side layouts dock the inspector as a
 * floating panel; sheet layouts show it as a bottom sheet with detents.
 * Short landscape (height up to 600px) is a touch layout whatever its width.
 */
export type ExplorerLayout='desktop'|'tablet'|'phone'|'landscape';
export type Detent='peek'|'half'|'full';

const queries={
 landscape:'(orientation:landscape) and (max-height:600px)',
 desktop:'(min-width:1100px)',
 tablet:'(min-width:768px)',
 roomy:'(min-width:1280px)',
};
const read=():{layout:ExplorerLayout;roomy:boolean}=>{
 const match=(q:string)=>typeof matchMedia==='function'&&matchMedia(q).matches;
 const layout=match(queries.landscape)?'landscape':match(queries.desktop)?'desktop':match(queries.tablet)?'tablet':'phone';
 return {layout,roomy:match(queries.roomy)};
};

export function useExplorerLayout(){
 const [state,setState]=useState(read);
 useEffect(()=>{
  const lists=Object.values(queries).map(q=>matchMedia(q));
  const update=()=>setState(prev=>{const next=read();return next.layout===prev.layout&&next.roomy===prev.roomy?prev:next;});
  lists.forEach(l=>l.addEventListener('change',update));
  return ()=>lists.forEach(l=>l.removeEventListener('change',update));
 },[]);
 return state;
}

export const sheetLayout=(layout:ExplorerLayout)=>layout==='phone'||layout==='tablet';

/** Collapsed sheet height (P-6k) and the half detent as a share of the sheet's full height. */
export const PEEK_HEIGHT=92;
export const HALF_SHARE=.5;
const order:Detent[]=['peek','half','full'];
export const nextDetent=(d:Detent,step:1|-1)=>order[Math.min(2,Math.max(0,order.indexOf(d)+step))];

const currentOffset=(el:HTMLElement)=>{
 const t=getComputedStyle(el).transform;
 if(!t||t==='none')return 0;
 return new DOMMatrixReadOnly(t).m42;
};

/** Release velocity (px/ms) that always moves at least one detent in its direction. */
export const FLING_VELOCITY=.5;
/** Touch slop: Android's 8dp for touch, a smaller dead zone for mouse and pen. */
const slop=(type:string)=>type==='touch'?8:4;
/** Detents closer than this to a neighbour are skipped (short sheets have no useful half). */
const MIN_DETENT_GAP=48;
const setGesture=(active:boolean)=>{
 document.documentElement.toggleAttribute('data-sheet-gesture',active);
 document.dispatchEvent(new Event('atlas-sheet-gesture'));
};

/** Detent offsets (translateY from the full position) for a sheet of the given full height. */
export function detentOffsets(full:number):Partial<Record<Detent,number>>{
 const peek=Math.max(0,full-PEEK_HEIGHT),half=Math.round(full*(1-HALF_SHARE));
 const offsets:Partial<Record<Detent,number>>={full:0,peek};
 if(half>=MIN_DETENT_GAP&&peek-half>=MIN_DETENT_GAP)offsets.half=half;
 return offsets;
}

/** Snap target for a release at `offset` moving at `velocity` (px/ms, positive is down). */
export function snapDetent(offsets:Partial<Record<Detent,number>>,start:Detent,offset:number,velocity:number):Detent{
 const entries=(order.filter(d=>offsets[d]!=null) as Detent[]).map(d=>[d,offsets[d] as number] as const);
 const projected=offset+velocity*180;
 let detent=entries.reduce((a,b)=>Math.abs(b[1]-projected)<Math.abs(a[1]-projected)?b:a)[0];
 // A fling always moves on from where it started, even when the finger travelled only a little.
 if(Math.abs(velocity)>=FLING_VELOCITY&&detent===start){
  const index=entries.findIndex(([d])=>d===start),next=entries[index+(velocity>0?-1:1)];
  if(next)detent=next[0];
 }
 return detent;
}

/**
 * Pointer handler for the sheet's grab area. The sheet follows the finger
 * (transform only), can be caught mid-animation, and snaps to the detent
 * nearest the release point projected by the release velocity; a fling moves
 * at least one detent. A cancelled gesture (pointercancel, lost capture, the
 * app going to the background, a predictive Back starting) returns the sheet
 * to the detent it started from. While the sheet is dragged the anatomy view
 * ignores touches, and a drag cannot start while an orbit, pan or pinch on the
 * canvas is in progress.
 */
export function startSheetDrag(event:ReactPointerEvent<HTMLElement>,setDetent:(d:Detent)=>void){
 if(event.button!==0||(event.target as Element).closest('button,a,input,[role=tab]'))return;
 if(!event.isPrimary||document.querySelector('.canvas-gesture')||document.documentElement.hasAttribute('data-sheet-gesture'))return;
 const sheet=event.currentTarget.closest<HTMLElement>('.detail-sheet');
 if(!sheet)return;
 const offsets=detentOffsets(sheet.offsetHeight),limit=offsets.peek??0;
 const startDetent=(sheet.dataset.detent as Detent|undefined)??'peek';
 const startOffset=currentOffset(sheet),startY=event.clientY,pointer=event.pointerId,handle=event.currentTarget,threshold=slop(event.pointerType);
 let offset=startOffset,moved=false,done=false;
 // Input timestamps, not handler time: velocity stays true when the main thread is busy.
 const samples:[number,number][]=[[event.timeStamp,startY]];
 handle.setPointerCapture(pointer);
 const move=(e:PointerEvent)=>{
  if(e.pointerId!==pointer)return;
  const dy=e.clientY-startY;
  if(!moved&&Math.abs(dy)<threshold)return;
  if(!moved){moved=true;sheet.setAttribute('data-sheet-dragging','');setGesture(true);}
  // Light resistance beyond the outer detents.
  const raw=startOffset+dy;
  offset=raw<0?raw/3:raw>limit?limit+(raw-limit)/3:raw;
  sheet.style.transform=`translateY(${offset}px)`;
  samples.push([e.timeStamp,e.clientY]);if(samples.length>6)samples.shift();
 };
 const finish=(detent:Detent|null)=>{
  if(done)return;
  done=true;
  handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',cancel);handle.removeEventListener('lostpointercapture',cancel);
  document.removeEventListener('atlas-app-state',background);document.removeEventListener('visibilitychange',background);document.removeEventListener('atlas-back-gesture',cancelAll);window.removeEventListener('blur',cancelAll);
  if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
  if(!moved)return;
  const target=detent??startDetent;
  // Set the detent and release the inline position in one style change, so
  // the CSS transition runs from the finger position to the snapped detent.
  sheet.dataset.detent=target;
  sheet.style.transform='';
  sheet.removeAttribute('data-sheet-dragging');
  setGesture(false);
  setDetent(target);
 };
 const up=(e:PointerEvent)=>{
  if(e.pointerId!==pointer)return;
  // Velocity over the last 100ms of movement; a finger that stopped releases at rest.
  const now=e.timeStamp,recent=samples.filter(([t])=>now-t<=100);
  const [t0,y0]=recent[0]??[now,0],[t1,y1]=recent[recent.length-1]??[now,0];
  const velocity=recent.length<2?0:(y1-y0)/Math.max(16,t1-t0);
  finish(moved?snapDetent(offsets,startDetent,offset,velocity):null);
 };
 const cancel=(e:PointerEvent)=>{if(e.pointerId===pointer)finish(null);};
 const cancelAll=()=>finish(null);
 const background=()=>{if(document.hidden||document.documentElement.hasAttribute('data-native-background'))finish(null);};
 handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',cancel);handle.addEventListener('lostpointercapture',cancel);
 document.addEventListener('atlas-app-state',background);document.addEventListener('visibilitychange',background);document.addEventListener('atlas-back-gesture',cancelAll);window.addEventListener('blur',cancelAll);
}
