// At most one label and one leader per mounted scene. Positions are canvas CSS pixels.
export function viewportLabel(host:HTMLElement, inspect:(id:string)=>void){
 const label=document.createElement('button'),line=document.createElement('i');
 label.type='button';label.className='atlas-label glass';line.className='atlas-leader';
 line.setAttribute('aria-hidden','true');host.append(line,label);
 const hide=()=>{label.hidden=line.hidden=true;};
 hide();
 label.onclick=()=>{if(label.dataset.mesh)inspect(label.dataset.mesh);};
 function place(name:string,mesh:string,concept:string,x:number,y:number){
  const width=host.clientWidth,height=host.clientHeight;
  if(x<0||x>width||y<0||y>height){hide();return false;}
  const obstacles=Array.from(document.querySelectorAll<HTMLElement>(
   '.identity,.top-actions,.layers-panel,.bottom-dock,.view-controls,.detail-sheet,.studio-footer,.loading,[data-open-panel],.ambient-toggle,.ambient-widget,.about-sheet'
  )).map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const overlaps=(l:number,t:number,r:number,b:number)=>obstacles.some(o=>l<o.right&&r>o.left&&t<o.bottom&&b>o.top);
  if(overlaps(x,y,x+1,y+1)){hide();return false;}
  label.textContent=name;label.dataset.mesh=mesh;label.dataset.concept=concept;label.hidden=false;
  label.setAttribute('aria-label',name+' — inspect labelled piece '+mesh);
  const w=label.offsetWidth,h=label.offsetHeight;
  for(const dx of [16,-16-w])for(const dy of [-12-h,12]){
   const l=Math.max(3,Math.min(width-w-3,x+dx)),t=Math.max(3,Math.min(height-h-3,y+dy));
   if(overlaps(l,t,l+w,t+h))continue;
   const endX=Math.max(l,Math.min(x,l+w)),endY=Math.max(t,Math.min(y,t+h));
   label.style.left=l+'px';label.style.top=t+'px';
   line.hidden=false;line.style.left=x+'px';line.style.top=y+'px';
   line.style.width=Math.hypot(endX-x,endY-y)+'px';line.style.transform='rotate('+Math.atan2(endY-y,endX-x)+'rad)';
   return true;
  }
  hide();return false;
 }
 return {place,hide,dispose(){label.remove();line.remove();}};
}
