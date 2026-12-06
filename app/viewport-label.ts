import {FRAME_OBSTACLES,stageObstacles,type Frame} from './safe-frame';

const SURFACES=FRAME_OBSTACLES+',.model-credit,.views-popover,.view-controls,.loading,[data-open-panel]';
const GAP=12;
const overlaps=(a:Frame,b:Frame)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/** Clip the leader segment against an obstacle without blocking diagonal free space. */
function crosses(box:Frame,x:number,y:number,endX:number,endY:number){
 let start=0,end=1;
 for(const [from,to,min,max] of [[x,endX,box.left,box.right],[y,endY,box.top,box.bottom]]){
  if(from===to){if(from<min||from>max)return false;continue;}
  const a=(min-from)/(to-from),b=(max-from)/(to-from);
  start=Math.max(start,Math.min(a,b));end=Math.min(end,Math.max(a,b));
  if(start>end)return false;
 }
 return true;
}

// One DOM control and leader per scene. Coordinates are canvas CSS pixels.
export function viewportLabel(host:HTMLElement,inspect:(id:string)=>void){
 const label=document.createElement('button'),line=document.createElement('i');
 label.type='button';label.className='atlas-label';line.className='atlas-leader';
 line.setAttribute('aria-hidden','true');host.append(line,label);
 const hide=()=>{label.removeAttribute('data-placed');line.removeAttribute('data-placed');};
 hide();
 label.onclick=()=>{if(label.dataset.mesh)inspect(label.dataset.mesh);};

 function prepare(name:string,selection:Frame){
  if(document.querySelector('.about-sheet[data-open],.profile-sheet[data-open]'))return;
  if(label.textContent!==name)label.textContent=name;
  const w=label.offsetWidth,h=label.offsetHeight,hostBox=host.getBoundingClientRect();
  const local=(rect:Frame)=>({
   left:rect.left-hostBox.left,top:rect.top-hostBox.top,
   right:rect.right-hostBox.left,bottom:rect.bottom-hostBox.top,
  });
  const insets=document.querySelector('.safe-area-probe')?.getBoundingClientRect();
  const area=insets?.width&&insets.height?local(insets):{left:0,top:0,right:host.clientWidth,bottom:host.clientHeight};
  const left=Math.max(0,area.left)+GAP,top=Math.max(0,area.top)+GAP;
  const right=Math.min(host.clientWidth,area.right)-GAP,bottom=Math.min(host.clientHeight,area.bottom)-GAP;
  if(w>right-left||h>bottom-top)return;
  if(selection.left-GAP-w<left&&selection.right+GAP+w>right&&
     selection.top-GAP-h<top&&selection.bottom+GAP+h>bottom)return;
  // Include a small clearance for the anchor halo and keyboard focus ring.
  const obstacles=stageObstacles(SURFACES,true).map(local).map(o=>({
   left:o.left-5,top:o.top-5,right:o.right+5,bottom:o.bottom+5,
  }));

  return (mesh:string,concept:string,x:number,y:number)=>{
   const halo={left:x-3,top:y-3,right:x+3,bottom:y+3};
   if(x<left||x>right||y<top||y>bottom||obstacles.some(o=>overlaps(o,halo)))return false;
   const options:[number,number][]=[];
   const vertical=[clamp(y-h/2,top,bottom-h),...obstacles.flatMap(o=>[o.top-h,o.bottom])];
   const horizontal=[clamp(x-w/2,left,right-w),...obstacles.flatMap(o=>[o.left-w,o.right])];
   for(const t of vertical)options.push([selection.right+GAP,t],[selection.left-GAP-w,t]);
   for(const l of horizontal)options.push([l,selection.bottom+GAP],[l,selection.top-GAP-h]);

   let best:{l:number;t:number;endX:number;endY:number;distance:number}|undefined;
   for(const [l,t] of options){
    const box={left:l,top:t,right:l+w,bottom:t+h};
    if(l<left||t<top||box.right>right||box.bottom>bottom||obstacles.some(o=>overlaps(o,box)))continue;
    const endX=clamp(x,l,box.right),endY=clamp(y,t,box.bottom);
    const distance=Math.hypot(endX-x,endY-y);
    if((best&&distance>=best.distance)||obstacles.some(o=>crosses(o,x,y,endX,endY)))continue;
    best={l,t,endX,endY,distance};
   }
   if(!best)return false;
   label.dataset.mesh=mesh;label.dataset.concept=concept;
   label.setAttribute('aria-label',name+' — inspect labelled piece '+mesh);
   label.style.left=best.l+'px';label.style.top=best.t+'px';
   line.style.left=x+'px';line.style.top=y+'px';
   line.style.width=best.distance+'px';line.style.transform='rotate('+Math.atan2(best.endY-y,best.endX-x)+'rad)';
   label.setAttribute('data-placed','');line.setAttribute('data-placed','');
   return true;
  };
 }
 return {prepare,hide,dispose(){label.remove();line.remove();}};
}
