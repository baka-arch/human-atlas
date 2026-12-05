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

/**
 * Pointer handler for the sheet's grab area. The sheet follows the finger
 * (transform only), can be caught mid-animation, and snaps to the detent
 * nearest the release point projected by the release velocity.
 */
export function startSheetDrag(event:ReactPointerEvent<HTMLElement>,setDetent:(d:Detent)=>void){
 if(event.button!==0||(event.target as Element).closest('button,a,input,[role=tab]'))return;
 const sheet=event.currentTarget.closest<HTMLElement>('.detail-sheet');
 if(!sheet)return;
 const full=sheet.offsetHeight,offsets:Record<Detent,number>={full:0,half:Math.round(full*(1-HALF_SHARE)),peek:Math.max(0,full-PEEK_HEIGHT)};
 const startOffset=currentOffset(sheet),startY=event.clientY,pointer=event.pointerId,handle=event.currentTarget;
 let offset=startOffset,moved=false;
 const samples:[number,number][]=[[performance.now(),startY]];
 handle.setPointerCapture(pointer);
 const move=(e:PointerEvent)=>{
  if(e.pointerId!==pointer)return;
  const dy=e.clientY-startY;
  if(!moved&&Math.abs(dy)<4)return;
  if(!moved){moved=true;sheet.setAttribute('data-sheet-dragging','');}
  // Light resistance beyond the outer detents.
  const raw=startOffset+dy,limit=offsets.peek;
  offset=raw<0?raw/3:raw>limit?limit+(raw-limit)/3:raw;
  sheet.style.transform=`translateY(${offset}px)`;
  samples.push([performance.now(),e.clientY]);if(samples.length>6)samples.shift();
 };
 const end=(e:PointerEvent)=>{
  if(e.pointerId!==pointer)return;
  handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);
  if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
  if(!moved)return;
  // Velocity over the last 100ms of movement; a finger that stopped releases at rest.
  const now=performance.now(),recent=samples.filter(([t])=>now-t<=100);
  const [t0,y0]=recent[0]??[now,0],[t1,y1]=recent[recent.length-1]??[now,0];
  const velocity=e.type==='pointercancel'||recent.length<2?0:(y1-y0)/Math.max(16,t1-t0);
  const projected=offset+velocity*180;
  const detent=(Object.keys(offsets) as Detent[]).reduce((a,b)=>Math.abs(offsets[b]-projected)<Math.abs(offsets[a]-projected)?b:a);
  // Set the detent and release the inline position in one style change, so
  // the CSS transition runs from the finger position to the snapped detent.
  sheet.dataset.detent=detent;
  sheet.style.transform='';
  sheet.removeAttribute('data-sheet-dragging');
  setDetent(detent);
 };
 handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
}
