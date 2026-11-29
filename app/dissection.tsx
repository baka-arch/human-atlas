import {useReducer} from 'react';
import {Button} from '@/components/ui/button';
import type {Part} from './anatomy';

export const orientations = {
 sagittal: {axis:0, positive:'left', negative:'right'},
 coronal: {axis:2, positive:'anterior', negative:'posterior'},
 transverse: {axis:1, positive:'superior', negative:'inferior'},
} as const;
export interface SectionPlane {enabled:boolean;orientation:keyof typeof orientations;position:number;reverse:boolean}
export const initialPlane:SectionPlane={enabled:false,orientation:'sagittal',position:50,reverse:false};
type Edit={hide:string[]}|{restore:string}|'undo'|'redo'|'reset';
type History={past:Set<string>[];present:Set<string>;future:Set<string>[]};
function edit(history:History,action:Edit):History {
 const {past,present,future}=history;
 if(action==='undo')return past.length?{past:past.slice(0,-1),present:past[past.length-1],future:[present,...future]}:history;
 if(action==='redo')return future.length?{past:[...past,present],present:future[0],future:future.slice(1)}:history;
 const next=new Set(present);
 if(action==='reset')next.clear();
 else if('restore' in action)next.delete(action.restore);
 else for(const id of action.hide)next.add(id);
 return next.size===present.size?history:{past:[...past,present],present:next,future:[]};
}
export function useDissection(){return useReducer(edit,{past:[],present:new Set<string>(),future:[]});}

export function DissectionControls({history,dispatch,parts,selected,plane,setPlane,labels,setLabels}:{
 history:History;dispatch:(action:Edit)=>void;parts:Map<string,Part>;selected:string[];
 plane:SectionPlane;setPlane:(p:SectionPlane)=>void;labels:boolean;setLabels:(v:boolean)=>void;
}){
 const direction=orientations[plane.orientation];
 return <div className="dissection-controls">
 <label><input type="checkbox" checked={labels} onChange={e=>setLabels(e.target.checked)}/> Selected structure label</label>
 <Button disabled={!selected.some(id=>!history.present.has(id))} onClick={()=>dispatch({hide:selected})}>Remove selected pieces</Button>
 <div className="dissection-history"><Button disabled={!history.past.length} onClick={()=>dispatch('undo')}>Undo</Button><Button disabled={!history.future.length} onClick={()=>dispatch('redo')}>Redo</Button><Button disabled={!history.present.size} onClick={()=>dispatch('reset')}>Reset dissection</Button></div>
 <details><summary>Removed pieces ({history.present.size})</summary>{Array.from(history.present,id=><Button variant="ghost" key={id} onClick={()=>dispatch({restore:id})}>Restore {parts.get(id)?.name} ({id})</Button>)}</details>
 <label><input type="checkbox" checked={plane.enabled} onChange={e=>setPlane({...plane,enabled:e.target.checked})}/> Enable section plane</label>
 {plane.enabled&&<><label>Orientation <select value={plane.orientation} onChange={e=>setPlane({...plane,orientation:e.target.value as SectionPlane['orientation']})}>{Object.keys(orientations).map(o=><option key={o}>{o}</option>)}</select></label>
 <label>Plane position ({plane.position}%) <input type="range" min="0" max="100" value={plane.position} onChange={e=>setPlane({...plane,position:e.target.valueAsNumber})}/></label>
 <label><input type="checkbox" checked={plane.reverse} onChange={e=>setPlane({...plane,reverse:e.target.checked})}/> Reverse clipping direction</label>
 <span>Keeping the {plane.reverse?direction.negative:direction.positive} side · uncapped</span>
 <Button onClick={()=>setPlane({...plane,position:50})}>Reset plane position</Button></>}
 </div>;
}
