// Model safe frame (DESIGN.md P-6h): the part of the stage that no panel,
// toolbar, sheet or safe-area inset covers. The renderer fits the model into
// this rectangle by shifting and scaling the projection (a view offset), so a
// panel opening, collapsing or changing detent never moves or re-targets the
// camera.

export interface Frame {left:number;top:number;right:number;bottom:number}

/** Interface surfaces that sit over the stage. Hidden or off-screen ones are ignored. */
export const FRAME_OBSTACLES=[
 '.app-shell','.shell-nav','.layers-panel','.detail-sheet','.learning-panel','.studio-dock','.studio-footer','.scene-caption',
 '.isolation-tools','.fullscreen-exit','.search-panel','.disease-panel','.repertory-panel-wrap','.ambient-widget','.tools-menu',
].join(',');

/** Gap kept between the model and any surface. */
export const FRAME_GAP=12;
const MIN_SIZE=96;

const width=(f:Frame)=>f.right-f.left, height=(f:Frame)=>f.bottom-f.top;

/**
 * Remove each obstacle from the frame by cutting the side that keeps the
 * largest area. Pure, so the browser suites and Node can check it directly.
 */
export function carveFrame(stage:Frame,obstacles:Frame[],gap=FRAME_GAP):Frame{
 let frame={...stage};
 // Largest surfaces first, so a sheet or side panel decides the frame before the controls docked beside it.
 const clipped=obstacles.map(o=>({left:Math.max(stage.left,o.left),top:Math.max(stage.top,o.top),right:Math.min(stage.right,o.right),bottom:Math.min(stage.bottom,o.bottom)}))
  .filter(o=>o.right>o.left&&o.bottom>o.top).sort((a,b)=>width(b)*height(b)-width(a)*height(a));
 for(const o of clipped){
  const box={left:o.left-gap,top:o.top-gap,right:o.right+gap,bottom:o.bottom+gap};
  if(box.right<=frame.left||box.left>=frame.right||box.bottom<=frame.top||box.top>=frame.bottom)continue;
  const options:Frame[]=[
   {...frame,left:Math.max(frame.left,box.right)},
   {...frame,right:Math.min(frame.right,box.left)},
   {...frame,top:Math.max(frame.top,box.bottom)},
   {...frame,bottom:Math.min(frame.bottom,box.top)},
  ].filter(f=>width(f)>=MIN_SIZE&&height(f)>=MIN_SIZE);
  if(!options.length)continue;
  frame=options.reduce((a,b)=>width(b)*height(b)>width(a)*height(a)?b:a);
 }
 return frame;
}

const visible=(el:Element)=>{
 if(!(el instanceof HTMLElement)||el.closest('[inert]')&&!el.matches('.detail-sheet'))return false;
 const style=getComputedStyle(el);
 return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>.05;
};

/**
 * Where a surface will rest: its rectangle shifted by whatever part of a
 * running transform transition (on it or an ancestor, such as the sheet or the
 * docked toolbar) is still to come. Lets the frame follow a detent change as it
 * starts, rather than after the sheet has finished moving.
 */
function settledRect(el:Element){
 const r=el.getBoundingClientRect();let dx=0,dy=0;
 for(let node:Element|null=el;node&&!node.matches('.studio');node=node.parentElement){
  const running=node.getAnimations?.().find(a=>a instanceof CSSTransition&&a.transitionProperty==='transform');
  if(!running)continue;
  const frames=(running.effect as KeyframeEffect|null)?.getKeyframes()??[],end=frames[frames.length-1]?.transform;
  try{
   const now=new DOMMatrix(getComputedStyle(node).transform.replace('none','')),done=new DOMMatrix(typeof end==='string'?end.replace('none',''):'');
   dx+=done.m41-now.m41;dy+=done.m42-now.m42;
  }catch{/* Unparsable transform: use the current rectangle. */}
 }
 return {left:r.left+dx,top:r.top+dy,right:r.right+dx,bottom:r.bottom+dy,width:r.width,height:r.height};
}

/** Visible surfaces in viewport coordinates, with the transform path reserved for callouts. */
export function stageObstacles(selector=FRAME_OBSTACLES,swept=false):Frame[]{
 const obstacles:Frame[]=[];
 for(const el of document.querySelectorAll(selector)){
  if(!visible(el))continue;
  // Surfaces in the dock and footer are measured individually: their wrapper spans the stage.
  const parts=el.matches('.studio-dock,.studio-footer')?[...el.children].filter(visible):[el];
  for(const part of parts){
   const end=settledRect(part);
   if(end.width<1||end.height<1)continue;
   const start=swept?part.getBoundingClientRect():end;
   obstacles.push({
    left:Math.min(start.left,end.left),top:Math.min(start.top,end.top),
    right:Math.max(start.right,end.right),bottom:Math.max(start.bottom,end.bottom),
   });
  }
 }
 return obstacles;
}

/** Stage rectangle (the canvas host) less the safe-area insets and every visible obstacle. */
export function measureSafeFrame(stage:HTMLElement):Frame{
 const host=stage.getBoundingClientRect();
 let frame:Frame={left:host.left,top:host.top,right:host.right,bottom:host.bottom};
 const insets=document.querySelector('.safe-area-probe')?.getBoundingClientRect();
 if(insets&&insets.width>0&&insets.height>0)frame={left:Math.max(frame.left,insets.left),top:Math.max(frame.top,insets.top),right:Math.min(frame.right,insets.right),bottom:Math.min(frame.bottom,insets.bottom)};
 const obstacles=stageObstacles();
 // Translate into the stage's own coordinates.
 const local=carveFrame(frame,obstacles);
 return {left:local.left-host.left,top:local.top-host.top,right:local.right-host.left,bottom:local.bottom-host.top};
}

/**
 * View offset that keeps a frame-fitted image inside the current frame without
 * touching the camera. The camera was fitted with its axis at the centre of
 * `base`; the image is scaled about the axis by `zoom` (so it still fits) and
 * the axis is drawn at the centre of `current`.
 */
export function projectionFor(base:Frame,current:Frame,stageWidth:number,stageHeight:number,content?:{width:number;height:number}|null){
 // With the fitted content's size known, shrink only as far as that content
 // needs; never enlarge it beyond the size the camera fitted.
 const zoom=content?Math.min(1,width(current)/Math.max(1,content.width),height(current)/Math.max(1,content.height))
  :Math.min(width(current)/Math.max(1,width(base)),height(current)/Math.max(1,height(base)));
 const bounded=Math.min(1.6,Math.max(.25,zoom));
 const x=(current.left+current.right)/2,y=(current.top+current.bottom)/2;
 // A virtual pixel X is drawn at (X - offsetX) * zoom, so the axis (stage centre) lands on x.
 return {zoom:bounded,offsetX:stageWidth/2-x/bounded,offsetY:stageHeight/2-y/bounded,viewWidth:stageWidth/bounded,viewHeight:stageHeight/bounded};
}

/** Observe interface changes that can move an obstacle; calls back at most once per frame. */
export function observeSafeFrame(onChange:()=>void){
 let frame=0;
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(!document.querySelector('[data-sheet-dragging]'))onChange();});};
 const mutations=new MutationObserver(schedule);
 // Sheet opacity can change when Base UI clears its starting style, with no
 // transition event under reduced motion and no change to its measured size.
 mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-detent','data-collapsed','data-open','data-starting-style','data-ending-style','hidden','inert','data-layout','data-inspector','data-systems','data-sheet-dragging','data-fullscreen']});
 const sizes=new ResizeObserver(schedule);
 const track=()=>{sizes.disconnect();document.querySelectorAll(FRAME_OBSTACLES).forEach(el=>sizes.observe(el));};
 track();
 const childList=new MutationObserver(track);
 childList.observe(document.body,{subtree:true,childList:true});
 document.addEventListener('transitionend',schedule);
 document.addEventListener('transitioncancel',schedule);
 window.addEventListener('resize',schedule);
 return ()=>{cancelAnimationFrame(frame);mutations.disconnect();sizes.disconnect();childList.disconnect();document.removeEventListener('transitionend',schedule);document.removeEventListener('transitioncancel',schedule);window.removeEventListener('resize',schedule);};
}
