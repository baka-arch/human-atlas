/** Distinguish a tap from an orbit, pinch, pan, or canceled touch sequence. */
export class PointerTap {
 private active=new Map<number,{x:number;y:number;threshold:number}>();
 private blocked=false;
 down(id:number,x:number,y:number,threshold:number){
  if(this.active.size===0)this.blocked=false;
  this.active.set(id,{x,y,threshold});
  if(this.active.size>1)this.blocked=true;
 }
 move(id:number,x:number,y:number){
  const start=this.active.get(id);
  if(start&&Math.hypot(x-start.x,y-start.y)>start.threshold)this.blocked=true;
 }
 up(id:number,x:number,y:number){
  this.move(id,x,y);
  const tap=this.active.has(id)&&this.active.size===1&&!this.blocked;
  this.active.delete(id);
  return tap;
 }
 cancelAll(target:HTMLElement){
  for(const pointerId of [...this.active.keys()])target.dispatchEvent(new PointerEvent('pointercancel',{pointerId}));
  this.reset();
 }
 reset=()=>{this.active.clear();this.blocked=true;};
 cancel(id:number){this.active.delete(id);this.blocked=true}
 /** Pointer capture ended without pointerup (element removed, capture stolen). */
 lost(id:number){if(this.active.has(id))this.cancel(id);}
 /** True while any pointer that started on the canvas is still down. */
 get pending(){return this.active.size>0;}
}
