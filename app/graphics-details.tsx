import {useEffect,useState} from 'react';
import {displayReadout,type DisplayReadout} from './scene';

const size=(v:number[])=>v.map(n=>Math.round(n*100)/100).join(' × ');
const ms=(v:number|null)=>v==null?'none yet':`${v.toFixed(1)} ms`;

/** Read-only rendering numbers for device checks (A6). Polls only while expanded. */
export function GraphicsDetails(){
 const [open,setOpen]=useState(false);
 const [data,setData]=useState<DisplayReadout|null>(null);
 useEffect(()=>{
  if(!open)return;
  const update=()=>setData(displayReadout());
  update();const timer=window.setInterval(update,1000);
  return()=>window.clearInterval(timer);
 },[open]);
 return <details className="graphics-details" onToggle={e=>setOpen((e.currentTarget as HTMLDetailsElement).open)}>
  <summary>Display details</summary>
  {open&&(data?<dl>
   <dt>Device pixel ratio</dt><dd>{data.devicePixelRatio}</dd>
   <dt>Canvas (CSS px)</dt><dd>{size(data.cssCanvas)}</dd>
   <dt>Drawing buffer</dt><dd>{size(data.drawingBuffer)}</dd>
   <dt>Resolution scale</dt><dd>{data.pixelRatio.toFixed(3)} ({data.nativeFraction==null?'unknown':`${Math.round(data.nativeFraction*100)}% of native`})</dd>
   <dt>Quality</dt><dd>{data.quality} → {data.effectiveQuality} ({data.qualityReason})</dd>
   <dt>Frame interval</dt><dd>median {ms(data.frameMedianMs)}, p95 {ms(data.frameP95Ms)} ({data.frameSamples} active draws)</dd>
   <dt>Draw calls</dt><dd>{data.calls} ({data.triangles.toLocaleString()} triangles)</dd>
   <dt>Antialiasing</dt><dd>{data.msaaSamples>1?`${data.msaaSamples}× MSAA`:'off'}</dd>
   <dt>Framebuffer (estimate)</dt><dd>{data.framebufferMiB} MiB</dd>
   <dt>GPU limits</dt><dd>texture {data.maxTextureSize}, viewport {data.gpuLimit}</dd>
   <dt>GPU</dt><dd>{data.gpu??'not reported'}</dd>
  </dl>:<p>The 3D viewer is not running.</p>)}
 </details>;
}
