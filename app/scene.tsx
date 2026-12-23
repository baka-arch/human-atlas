import {verifyNativeResponse,fetchAtlas} from './native-integrity';
import {nativePlatform} from './platform';
import {appInactive} from './app-state';
import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createExplosionLayout} from './explosion-layout';
import {decodeModelResponse} from './model-download';
import {viewportLabel} from './viewport-label';
import {orientations,type SectionPlane} from './dissection';
import {AdaptiveQuality,resolution,type Quality} from './graphics';
import {PointerTap} from './pointer-tap';
import {SYSTEMS,type Atlas,type SceneState} from './anatomy';
import {measureSafeFrame,observeSafeFrame,type Frame} from './safe-frame';
export type ChunkState="pending"|"resident"|"failed";
interface ViewerState extends SceneState {quality:Quality;tintFactor:number;learning:boolean;removed:Set<string>;plane:SectionPlane;annotation?:string;conceptKey?:string;overlay:string|null}
interface Props {atlas:Atlas;state:ViewerState;onSelect:(id:string)=>void;onChunks:(states:ChunkState[],retry:(index:number)=>void)=>void;onError:(s:string)=>void}
/**
 * GPU resources that depend only on the immutable release catalogue: the WebGL renderer and
 * its compiled programs, the environment map, the per-system materials with their part and
 * selection state textures, and every resident chunk's picking and merged geometry. They hold
 * no profile, selection or camera state. A scene that unmounts with a healthy context parks
 * them; the next scene for the same catalogue object claims them within PARK_MS instead of
 * creating a new context and decoding, merging and uploading all chunks again (for example
 * when a local profile switch remounts Home). Otherwise they are released as before. Exactly
 * one owner exists at a time: a mounted scene, the parking slot, or nobody (disposed).
 */
interface ResidentChunk {pickers:Map<number,T.BufferGeometry>;batches:{geometry:T.BufferGeometry;system:string;members:number[]}[];geometries:T.BufferGeometry[]}
interface ViewerResources {atlas:Atlas;renderer:T.WebGLRenderer;env:T.WebGLRenderTarget;width:number;data:Float32Array<ArrayBuffer>;selectedData:Uint8Array<ArrayBuffer>;partTexture:T.DataTexture;selectionTexture:T.DataTexture;selectionTint:{value:number};mats:Map<string,T.MeshStandardMaterial>;stage:Stage;markerMaterial:T.PointsMaterial;chunks:Map<number,ResidentChunk>}
const PARK_MS=10000;
// Backdrop and marker materials are retained too. Disposing them released their programs, and
// on a claimed renderer the recompiled programs were first used after the queued anatomy
// draws, so Three.js's first-use shader status queries (WebGLProgram onFirstUse) waited for
// that work to finish.
interface Stage {ground:{geometry:T.CircleGeometry;material:T.MeshStandardMaterial};platform:{geometry:T.CylinderGeometry;material:T.MeshStandardMaterial};ring:{geometry:T.RingGeometry;material:T.MeshBasicMaterial};innerRing:{geometry:T.RingGeometry;material:T.MeshBasicMaterial}}
function createStage():Stage{
 return {
  ground:{geometry:new T.CircleGeometry(30,96),material:new T.MeshStandardMaterial({roughness:1})},
  platform:{geometry:new T.CylinderGeometry(.68,.7,.028,100),material:new T.MeshStandardMaterial({metalness:.12,roughness:.67})},
  ring:{geometry:new T.RingGeometry(.63,.632,128),material:new T.MeshBasicMaterial({transparent:true,opacity:.4,side:T.DoubleSide})},
  innerRing:{geometry:new T.RingGeometry(.55,.551,128),material:new T.MeshBasicMaterial({transparent:true,opacity:.16,side:T.DoubleSide})},
 };
}
/** Theme colours a new stage starts with; the theme observer keeps ground and platform current afterwards. */
function paintStage(stage:Stage,night:boolean){
 stage.ground.material.color.set(night?0x232a34:0xd5d9dc);stage.platform.material.color.set(night?0x2d3540:0xeeeeec);
 stage.ring.material.color.set(night?0x5a6b7c:0x8c969f);stage.innerRing.material.color.set(night?0x5a6b7c:0xa4aeb8);
}
function createMarkerMaterial(){
 const m=new T.PointsMaterial({color:0x64748b,size:5,sizeAttenuation:false,transparent:true,opacity:.72,depthTest:false});
 m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (distance(gl_PointCoord, vec2(0.5)) > 0.5) discard;');};
 return m;
}
let parked:{resources:ViewerResources;timer:number;lost:()=>void}|null=null;
function releaseViewerResources(r:ViewerResources){
 r.chunks.forEach(chunk=>chunk.geometries.forEach(g=>g.dispose()));r.chunks.clear();
 r.mats.forEach(m=>m.dispose());
 for(const part of Object.values(r.stage)){part.geometry.dispose();part.material.dispose();}
 r.markerMaterial.dispose();r.env.dispose();r.partTexture.dispose();r.selectionTexture.dispose();
 r.renderer.dispose();
 // A discarded document releases its context. On a live-document remount,
 // retire the old context after teardown: loseContext can drain queued GPU work.
 window.setTimeout(()=>r.renderer.forceContextLoss(),0);
 r.renderer.domElement.remove();
}
function unpark(){
 const slot=parked;parked=null;if(!slot)return null;
 window.clearTimeout(slot.timer);slot.resources.renderer.domElement.removeEventListener('webglcontextlost',slot.lost);
 return slot.resources;
}
function parkViewerResources(r:ViewerResources){
 const previous=unpark();if(previous)releaseViewerResources(previous);
 r.renderer.domElement.remove();
 const lost=()=>{if(parked?.resources===r){unpark();releaseViewerResources(r);}};
 r.renderer.domElement.addEventListener('webglcontextlost',lost);
 parked={resources:r,lost,timer:window.setTimeout(lost,PARK_MS)};
}
/** Permanent document departure: nothing will claim parked resources, so release them now. */
export function releaseParkedViewerResources(){const r=unpark();if(r)releaseViewerResources(r);}
function claimViewerResources(atlas:Atlas){
 const r=unpark();if(!r)return null;
 if(r.atlas===atlas&&!r.renderer.getContext().isContextLost())return r;
 releaseViewerResources(r);return null;
}
// Module scope on purpose: retained materials must not keep a mounted scene's closure (and its DOM) alive.
function materialFor(system:string,partTexture:T.DataTexture,selectionTexture:T.DataTexture,selectionTint:{value:number},width:number){
  const m=new T.MeshStandardMaterial({color:SYSTEMS.find(s=>s.id===system)?.color??'#aebbb8',metalness:.08,roughness:.53,side:T.DoubleSide,transparent:system==='integumentary',opacity:system==='integumentary'?.1:1,depthWrite:system!=='integumentary'});
  m.onBeforeCompile=shader=>{
   shader.uniforms.selectionTint=selectionTint;
   shader.uniforms.partState={value:partTexture};shader.uniforms.selectionState={value:selectionTexture};shader.uniforms.stateWidth={value:width};
   shader.vertexShader='attribute float partIndex; uniform sampler2D partState; uniform sampler2D selectionState; uniform float stateWidth; varying float partVisible; varying float partSelected;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec2 stateUv = vec2((partIndex + 0.5) / stateWidth, 0.5); vec4 state = texture2D(partState, stateUv); transformed += state.xyz; partVisible = state.w; partSelected = texture2D(selectionState, stateUv).r;');
   shader.fragmentShader='uniform float selectionTint; varying float partVisible; varying float partSelected;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif (partVisible < 0.5) discard;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.85, 0.78), partSelected * selectionTint);');
  };return m;
}
export type DisplayReadout={devicePixelRatio:number;pixelRatio:number;cssCanvas:number[];drawingBuffer:number[];nativeFraction:number|null;msaaSamples:number;framebufferMiB:number;maxTextureSize:number;gpuLimit:number;gpu:string|null;quality:string;effectiveQuality:string;qualityReason:string;frameMedianMs:number|null;frameP95Ms:number|null;frameSamples:number;calls:number;triangles:number};
let readout:(()=>DisplayReadout)|null=null;
/** Rendering numbers of the mounted viewer, or null when no viewer is mounted. */
export function displayReadout(){try{return readout?.()??null;}catch{return null;}}
export default function AnatomyScene({atlas,state,onSelect,onChunks,onError}:Props){
 const host=useRef<HTMLDivElement>(null),latest=useRef(state),select=useRef(onSelect);
 const studyCamera=useRef<{atlas:Atlas;position:T.Vector3;target:T.Vector3;base:Frame|null;userScale:number;amount:number}|null>(null);
 const [generation,restart]=useState(0);
 const invalidate=useRef<()=>void>(()=>{});
 useEffect(()=>invalidate.current(),[state]);
 latest.current=state;select.current=onSelect;
 useEffect(()=>{
  const el=host.current!;let disposed=false,frame=0,dirty=true,paused=false,lastView='',lastReset=-1,lastIsolate='',lastVisibleKey='',layoutKey='',amount=0;
  let cachedPage=false,controlsChanged=false,interacting=false;
  const adaptive=new AdaptiveQuality();
  let preference=latest.current.quality;
  let activeLastFrame=false,callbacks=0,annotationDirty=true;
  function wake(){
   if(!disposed&&!frame&&!paused&&!appInactive()&&!cachedPage)frame=requestAnimationFrame(animate);
  }
  let lastState:ViewerState|null=null;
  const abort=new AbortController();
  let renderer:T.WebGLRenderer;
  if(nativePlatform()==='android'&&typeof DecompressionStream==='undefined'){onError('Update Android System WebView to load the bundled anatomy.');return;}
  const reused=claimViewerResources(atlas);
  if(reused)renderer=reused.renderer;
  else{
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});}catch{onError('This browser could not start the 3D viewer. Please try a browser with WebGL enabled.');return;}
  if(nativePlatform()==='android'&&!renderer.capabilities.isWebGL2){renderer.dispose();onError('This device needs an Android System WebView with WebGL2 support.');return;}
  }
  const isNight=()=>document.documentElement.classList.contains('night');
  const stageColor=()=>getComputedStyle(el).getPropertyValue('--stage').trim();
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<768?1.5:2));renderer.setClearColor(stageColor());renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;el.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','Interactive human anatomy. Drag to orbit, pinch or scroll to zoom, and tap a structure to inspect it.');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.005,100),controls=new OrbitControls(camera,renderer.domElement);
  camera.position.set(1.4,1.05,3.6);controls.target.set(0,.85,0);controls.enableDamping=true;controls.dampingFactor=.085;controls.minDistance=.07;controls.maxDistance=40;controls.maxPolarAngle=Math.PI*.96;controls.addEventListener('change',()=>{controlsChanged=true;dirty=true;wake();});
  const env=reused?.env??(()=>{const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),target=pmrem.fromScene(room,.04);room.dispose();pmrem.dispose();return target;})();scene.environment=env.texture;
  scene.add(new T.HemisphereLight(0xffffff,0xa7acb2,1.05));
  const key=new T.DirectionalLight(0xfffaf4,2.3);key.position.set(-2,4,3);scene.add(key);
  const rim=new T.DirectionalLight(0xe9f0ff,1.8);rim.position.set(2,2,-3);scene.add(rim);
  const stage=reused?.stage??createStage();paintStage(stage,isNight());
  const ground=new T.Mesh(stage.ground.geometry,stage.ground.material);ground.rotation.x=-Math.PI/2;ground.position.y=-.019;scene.add(ground);
  const platform=new T.Mesh(stage.platform.geometry,stage.platform.material);platform.position.y=-.016;scene.add(platform);
  const ring=new T.Mesh(stage.ring.geometry,stage.ring.material);ring.rotation.x=-Math.PI/2;ring.position.y=.001;scene.add(ring);
  const innerRing=new T.Mesh(stage.innerRing.geometry,stage.innerRing.material);innerRing.rotation.x=-Math.PI/2;innerRing.position.y=.001;scene.add(innerRing);
  // Theme changes without a remount: keep the backdrop in sync with html.night.
  const themeObserver=new MutationObserver(()=>{renderer.setClearColor(stageColor());(ground.material as T.MeshStandardMaterial).color.set(isNight()?0x232a34:0xd5d9dc);(platform.material as T.MeshStandardMaterial).color.set(isNight()?0x2d3540:0xeeeeec);dirty=true;wake();});
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  const width=reused?.width??T.MathUtils.ceilPowerOfTwo(atlas.parts.length),data=reused?.data??new Float32Array(width*4),partTexture=reused?.partTexture??new T.DataTexture(data,width,1,T.RGBAFormat,T.FloatType);
  const selectedData=reused?.selectedData??new Uint8Array(width*4),selectionTexture=reused?.selectionTexture??new T.DataTexture(selectedData,width,1);
  // A claimed texture starts from no visible or selected part, exactly like a new one.
  data.fill(0);selectedData.fill(0);partTexture.needsUpdate=true;selectionTexture.needsUpdate=true;
  const geometries:T.BufferGeometry[]=[],pickers:(T.Mesh|undefined)[]=[],centers=atlas.parts.map(p=>new T.Vector3().fromArray(p.bounds[0]).add(new T.Vector3().fromArray(p.bounds[1])).multiplyScalar(.5));
  const offsets:T.Vector3[]=[],bounds=atlas.parts.map(p=>new T.Box3(new T.Vector3().fromArray(p.bounds[0]),new T.Vector3().fromArray(p.bounds[1])));
  let packingWidth=1,packingHeight=1;
  const markerPositions=new Float32Array(atlas.parts.length*3),markerGeometry=new T.BufferGeometry();markerGeometry.setAttribute('position',new T.BufferAttribute(markerPositions,3));
  // Clipping planes are reassigned from the viewer state before the first draw.
  const markerMaterial=reused?.markerMaterial??createMarkerMaterial();markerMaterial.clippingPlanes=null;
  const selectionTint=reused?.selectionTint??{value:0};selectionTint.value=latest.current.tintFactor;
  const markers=new T.Points(markerGeometry,markerMaterial);markers.frustumCulled=false;markers.renderOrder=10;markers.visible=false;scene.add(markers);
  const hover=document.createElement('div');hover.className='part-hover';hover.setAttribute('role','tooltip');hover.hidden=true;el.appendChild(hover);
  type Target={index:number;x:number;y:number;left:number;right:number;top:number;bottom:number};let targets:Target[]=[];
  const projected=new T.Vector3();
  const findTarget=(x:number,y:number,radius:number)=>{
   let best=-1,score=Infinity;
   for(const t of targets){const dx=Math.max(t.left-x,0,x-t.right),dy=Math.max(t.top-y,0,y-t.bottom),distance=Math.hypot(dx,dy);if(distance>radius)continue;const candidate=distance+Math.hypot(t.x-x,t.y-y)*.025;if(candidate<score){score=candidate;best=t.index;}}
   return best;
  };
  const label=viewportLabel(el,id=>select.current(id));
  const partIndices=new Map(atlas.parts.map((part,index)=>[part.id,index]));
  const requestAnnotation=()=>{annotationDirty=true;wake();};
  const section=new T.Plane(),planes=[section];
  const extent=new T.Box3();bounds.forEach(box=>extent.union(box));
  renderer.localClippingEnabled=true;
  const mats=reused?.mats??new Map(SYSTEMS.map(s=>[s.id,materialFor(s.id,partTexture,selectionTexture,selectionTint,width)]));
  const resources:ViewerResources={atlas,renderer,env,width,data,selectedData,partTexture,selectionTexture,selectionTint,mats,stage,markerMaterial,chunks:reused?.chunks??new Map()};
  for(const mat of mats.values())mat.clippingPlanes=null;
  let reusable=true;
  const states:ChunkState[]=atlas.chunks.map(()=>'pending');
  const batches:{mesh:T.Mesh;members:number[]}[]=[];
  const pickerMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  const diagnostics=new URLSearchParams(location.search).has('atlasDiagnostics');
  const start=performance.now(), intervals:number[]=[];
  let renderSubmitMs=0,annotationMs=0;
  // Section plane applied by the most recent draw (labels are resolved in the same draw).
  let drawnSection:SectionPlane|null=null;
  let firstVisible:number|null=null, firstSelectable:number|null=null, complete:number|null=null, previousFrame=0;
  const boxCorner=new T.Vector3(),translation=new T.Vector3(),worldBounds=new T.Box3();
  const visibleBounds=(indices:Iterable<number>)=>{
   worldBounds.makeEmpty();
   for(const i of indices){
    if(!data[i*4+3])continue;
    const offset=translation.fromArray(data,i*4);
    worldBounds.expandByPoint(boxCorner.copy(bounds[i].min).add(offset));
    worldBounds.expandByPoint(boxCorner.copy(bounds[i].max).add(offset));
   }
   return worldBounds;
  };
  const screenBox=(box:T.Box3,rejectNear=false):Frame|null=>{
   if(box.isEmpty())return null;
   let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
   for(let c=0;c<8;c++){
    boxCorner.set(c&1?box.max.x:box.min.x,c&2?box.max.y:box.min.y,c&4?box.max.z:box.min.z);
    if(rejectNear){
     boxCorner.applyMatrix4(camera.matrixWorldInverse);
     // A box that crosses the near plane has no bounded perspective projection.
     if(boxCorner.z>=-camera.near)return null;
     boxCorner.applyMatrix4(camera.projectionMatrix);
    }else boxCorner.project(camera);
    const x=(boxCorner.x+1)*el.clientWidth/2,y=(1-boxCorner.y)*el.clientHeight/2;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   }
   return {left,top,right,bottom};
  };
  const selectedIndices=(s:ViewerState)=>s.selected.flatMap(id=>{
   const i=partIndices.get(id);
   return i===undefined?[]:[i];
  });
  // A6 measurement fields (diagnostics only): density, CSS box, effective scale and an
  // estimate of default-framebuffer memory. WebGL exposes no available-VRAM figure.
  // Context constants are read once: a WebGL getParameter is a synchronous GPU-process
  // round trip that waits behind queued frames, and tests poll atlasRendering() often.
  let contextFacts:{samples:number;gpu:string|null}|null=null;
  const displayDiagnostics=()=>{
   if(!contextFacts){const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');contextFacts={samples:gl.getParameter(gl.SAMPLES) as number,gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL) as string:null};}
   const box=renderer.domElement.getBoundingClientRect(),w=renderer.domElement.width,h=renderer.domElement.height,samples=contextFacts.samples;
   return {devicePixelRatio,pixelRatio:renderer.getPixelRatio(),cssCanvas:[+box.width.toFixed(2),+box.height.toFixed(2)],
    nativeFraction:box.width?+(w/(box.width*devicePixelRatio)).toFixed(3):null,msaaSamples:samples,
    framebufferMiB:+(w*h*(4+(samples>1?8*samples:4))/1048576).toFixed(1),maxTextureSize:renderer.capabilities.maxTextureSize,gpuLimit,
    gpu:contextFacts.gpu};
  };
  const snapshot=()=>{
   const sorted=[...intervals].sort((a,b)=>a-b);
   // Translation sampled from the vertex shader's part-state texture (atlas metres).
   let maxVisibleOffset=0;
   pickers.forEach((_,i)=>{const k=4*i;if(data[k+3])maxVisibleOffset=Math.max(maxVisibleOffset,Math.hypot(data[k],data[k+1],data[k+2]));});
   // Projected screen bounds (stage pixels) of the visible model and the selection.
   const selection=selectedIndices(latest.current);
   return {modelBounds:screenBox(visibleBounds(partIndices.values())),selectionBounds:selection.length?screenBox(visibleBounds(selection)):null,quality:preference,effectiveQuality:preference==='Auto'?adaptive.level:preference,qualityReason:preference==='Auto'?adaptive.reason:'Manual preference',drawingBuffer:[renderer.domElement.width,renderer.domElement.height],...displayDiagnostics(),callbacks,cameraPosition:camera.position.toArray(),cameraTarget:controls.target.toArray(),safeFrame:{...safeFrame},fitFrame:base&&{...base},fittedContent:content,projection:{...shown,settled:shiftStart<0,userScale},manualCamera:manual,loopIdle:frame===0&&!interacting,renderSubmitMs,annotationMs,renderFrame:renderer.info.render.frame,removed:latest.current.removed.size,section:latest.current.plane,drawnSection,maxVisibleOffset,firstVisible,firstSelectable,complete,frameMedianMs:sorted[Math.floor(sorted.length*.5)],frameP95Ms:sorted[Math.floor(sorted.length*.95)],
    fps:intervals.length?1000*intervals.length/intervals.reduce((a,b)=>a+b,0):null,
    calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,resources:{...renderer.info.memory},
    chunks:[...states],heapBytes:(performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize};
  };
  if(diagnostics)Object.assign(window,{atlasRendering:snapshot});
  // About → Display details reads this while open, so device numbers need no inspector.
  const ownReadout=():DisplayReadout=>{
   const sorted=[...intervals].sort((a,b)=>a-b);
   return {...displayDiagnostics(),drawingBuffer:[renderer.domElement.width,renderer.domElement.height],quality:preference,effectiveQuality:preference==='Auto'?adaptive.level:preference,qualityReason:preference==='Auto'?adaptive.reason:'Manual preference',
    frameMedianMs:sorted.length?sorted[Math.floor(sorted.length*.5)]:null,frameP95Ms:sorted.length?sorted[Math.floor(sorted.length*.95)]:null,frameSamples:sorted.length,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  };
  readout=ownReadout;
  const loadChunk=async(ci:number)=>{
   const chunk=atlas.chunks[ci],compressed=!!chunk.gzip&&typeof DecompressionStream!=='undefined';const response=await fetchAtlas(compressed?chunk.gzip!:chunk.url,{signal:abort.signal});await verifyNativeResponse(compressed?chunk.gzip!:chunk.url,response);const buffer=await decodeModelResponse(response,chunk.bytes,compressed,abort.signal);if(disposed)return;
   const groups=new Map<string,T.BufferGeometry[]>();
   const members=new Map<string,number[]>();
   const stagedPickers=new Map<number,T.Mesh>();
   const stagedGeometry:T.BufferGeometry[]=[];
   const stagedBatches:typeof batches=[];
   try{
   atlas.parts.forEach((p,i)=>{
    if(p.chunk!==ci)return;
    const g=new T.BufferGeometry();stagedGeometry.push(g);g.setAttribute('position',new T.BufferAttribute(new Float32Array(buffer,p.positions,p.vertexCount*3),3));
    // GPU normalized signed-short normals keep the complete atlas compact in memory.
    g.setAttribute('normal',new T.BufferAttribute(new Int16Array(buffer,p.normals,p.vertexCount*3),3,true));g.setIndex(new T.BufferAttribute(new Uint32Array(buffer,p.indices,p.indexCount),1));
    g.boundingBox=bounds[i].clone();g.computeBoundingSphere();const pick=new T.Mesh(g,pickerMaterial);pick.matrixAutoUpdate=false;stagedPickers.set(i,pick);
    g.setAttribute('partIndex',new T.BufferAttribute(new Float32Array(p.vertexCount).fill(i),1));
    const list=groups.get(p.system)??[];list.push(g);groups.set(p.system,list);const indices=members.get(p.system)??[];indices.push(i);members.set(p.system,indices);
   });
   groups.forEach((gs,system)=>{const geometry=mergeGeometries(gs,false);if(!geometry)throw new Error('Could not assemble anatomy geometry.');stagedGeometry.push(geometry);const mesh=new T.Mesh(geometry,mats.get(system as never));mesh.frustumCulled=false;stagedBatches.push({mesh,members:members.get(system)!});});
   }catch(error){stagedGeometry.forEach(g=>g.dispose());throw error;}
   stagedPickers.forEach((mesh,i)=>{pickers[i]=mesh;});
   for(const batch of stagedBatches)scene.add(batch.mesh);
   batches.push(...stagedBatches);geometries.push(...stagedGeometry);
   resources.chunks.set(ci,{pickers:new Map([...stagedPickers].map(([i,mesh])=>[i,mesh.geometry])),batches:stagedBatches.map(b=>({geometry:b.mesh.geometry,system:atlas.parts[b.members[0]].system,members:b.members})),geometries:stagedGeometry});
   lastState=null;dirty=true;wake();
  };
  const report=()=>onChunks([...states],retry);
  const attempt=async(index:number)=>{
   try{await loadChunk(index);if(disposed)return;states[index]='resident';}
   catch{if(disposed)return;states[index]='failed';}
   if(states.every(state=>state==='resident'))complete=performance.now()-start;
   report();
  };
  // At most three chunks download and decode at once, including when many are retried together.
  const queue:number[]=[];let active=0;
  const pump=()=>{while(!disposed&&active<3&&queue.length){const index=queue.shift()!;active++;void attempt(index).finally(()=>{active--;pump();});}};
  const retry=(index:number)=>{if(disposed||states[index]!=='failed')return;states[index]='pending';report();queue.push(index);pump();};
  // Chunks resident in claimed resources publish immediately, with per-mount pickers and batches.
  resources.chunks.forEach((chunk,ci)=>{
   chunk.pickers.forEach((g,i)=>{const pick=new T.Mesh(g,pickerMaterial);pick.matrixAutoUpdate=false;pickers[i]=pick;});
   for(const b of chunk.batches){const mesh=new T.Mesh(b.geometry,mats.get(b.system));mesh.frustumCulled=false;scene.add(mesh);batches.push({mesh,members:b.members});}
   geometries.push(...chunk.geometries);states[ci]='resident';
  });
  if(states.every(state=>state==='resident'))complete=performance.now()-start;
  states.forEach((state,index)=>{if(state!=='resident')queue.push(index);});
  report();
  pump();
  // Model safe frame (P-6h). The camera is fitted to the frame measured at the
  // time of an explicit camera action (`base`). Later layout changes only move
  // and scale the projection towards the current frame, so the camera position
  // and orbit target never change because a panel, sheet or toolbar moved.
  let safeFrame:Frame={left:0,top:0,right:el.clientWidth,bottom:el.clientHeight},base:Frame|null=null,manual=false;
  // The projection scale comes from the visible geometry's current projected
  // bounds, so it follows orbiting, resizing and explode states instead of the
  // size recorded at the last fit. `userScale` keeps an intentional zoom: it is
  // how far the user's view exceeds a frame fit, measured when a manual camera
  // move settles, and is 1 after every explicit fit.
  let userScale=1,boxStale=true,content:Frame|null=null;
  const probe=new T.PerspectiveCamera(),corner=new T.Vector3(),partBox=new T.Box3(),visibleBox=new T.Box3();
  /** Stage-pixel bounds of the visible geometry under the unshifted projection (zoom 1, axis at the stage centre). */
  const contentBounds=():Frame|null=>{
   if(boxStale){boxStale=false;visibleBox.makeEmpty();
    atlas.parts.forEach((_,i)=>{if(data[i*4+3]){partBox.copy(bounds[i]).translate(corner.set(data[i*4],data[i*4+1],data[i*4+2]));visibleBox.union(partBox);}});}
   if(visibleBox.isEmpty())return null;
   probe.copy(camera,false);probe.clearViewOffset();probe.updateMatrixWorld();
   const w=el.clientWidth,h=el.clientHeight;let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
   for(let c=0;c<8;c++){corner.set(c&1?visibleBox.max.x:visibleBox.min.x,c&2?visibleBox.max.y:visibleBox.min.y,c&4?visibleBox.max.z:visibleBox.min.z).project(probe);
    if(corner.z>1)continue;const x=(corner.x+1)*w/2,y=(1-corner.y)*h/2;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
   return Number.isFinite(left)?{left,top,right,bottom}:null;
  };
  /** Largest zoom that keeps `box`, scaled about the stage centre and drawn at the frame centre, inside the frame. */
  const fitZoom=(box:Frame|null)=>{
   if(!box)return 1;
   const w=el.clientWidth,h=el.clientHeight,f=safeFrame,cx=(f.left+f.right)/2,cy=(f.top+f.bottom)/2;
   let zoom=Infinity;const limit=(room:number,reach:number)=>{if(reach>1)zoom=Math.min(zoom,Math.max(0,room)/reach);};
   limit(cx-f.left,w/2-box.left);limit(f.right-cx,box.right-w/2);limit(cy-f.top,h/2-box.top);limit(f.bottom-cy,box.bottom-h/2);
   return Number.isFinite(zoom)?zoom*.98:1;
  };
  /** After an explicit fit: the camera now frames the content, so no extra user scale. */
  const record=()=>{userScale=1;retarget(false);};
  const shown={zoom:1,x:el.clientWidth/2,y:el.clientHeight/2},from={...shown},goal={...shown};let shiftStart=-1;
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const applyProjection=()=>{
   const w=el.clientWidth,h=el.clientHeight;
   if(!w||!h)return;
   camera.setViewOffset(w,h,w/2-shown.x/shown.zoom,h/2-shown.y/shown.zoom,w/shown.zoom,h/shown.zoom);dirty=true;
  };
  const retarget=(animate:boolean)=>{
   content=contentBounds();
   goal.zoom=Math.min(1,Math.max(.25,fitZoom(content)*userScale));goal.x=(safeFrame.left+safeFrame.right)/2;goal.y=(safeFrame.top+safeFrame.bottom)/2;
   if(!animate||reduceMotion.matches){Object.assign(shown,goal);shiftStart=-1;applyProjection();}
   else{Object.assign(from,shown);shiftStart=performance.now();}
   wake();
  };
  const stepProjection=()=>{
   if(shiftStart<0)return false;
   const t=Math.min(1,(performance.now()-shiftStart)/240),e=1-Math.pow(1-t,3);
   shown.zoom=T.MathUtils.lerp(from.zoom,goal.zoom,e);shown.x=T.MathUtils.lerp(from.x,goal.x,e);shown.y=T.MathUtils.lerp(from.y,goal.y,e);
   if(t>=1)shiftStart=-1;applyProjection();return shiftStart>=0;
  };
  const measureFrame=(animate=true)=>{
   // The full sheet detent is a reading surface over the stage: keep the frame it covers.
   if(disposed||!el.clientWidth||!el.clientHeight||document.querySelector('.detail-sheet[data-detent=full]'))return;
   const next=measureSafeFrame(el);
   if(['left','top','right','bottom'].every(k=>Math.abs(next[k as keyof Frame]-safeFrame[k as keyof Frame])<.5)&&base)return;
   safeFrame=next;if(!base)base=next;retarget(animate);
  };
  /** Explicit camera fits use the current frame as their base and draw it unscaled. */
  const fitFrame=()=>{base={...safeFrame};manual=false;const f=base;return {width:Math.max(96,f.right-f.left),height:Math.max(96,f.bottom-f.top)};};
  const bodyBox=new T.Box3();atlas.parts.forEach(p=>bodyBox.union(new T.Box3(new T.Vector3().fromArray(p.bounds[0]),new T.Vector3().fromArray(p.bounds[1]))));
  controls.addEventListener('start',()=>{manual=true;interacting=true;label.hide();});
  controls.addEventListener('end',()=>{interacting=false;requestAnnotation();});
  // Keep however far a manual move zooms past a frame fit, so later layout changes respect it.
  controls.addEventListener('change',()=>{if(manual)userScale=Math.max(1,shown.zoom/Math.max(1e-3,fitZoom(contentBounds())));});
  // Orbit damping stops drawing once a step is below OrbitControls' threshold but
  // keeps a small residual rotation that the next unrelated draw (a panel or
  // sheet change) would replay as a camera drift. When the loop goes idle,
  // discard that residual and keep the pose the user last saw.
  const settleControls=()=>{const p=camera.position.clone(),t=controls.target.clone(),q=camera.quaternion.clone();controls.enableDamping=false;controls.update();controls.enableDamping=true;if(!camera.position.equals(p)||!controls.target.equals(t)){camera.position.copy(p);controls.target.copy(t);camera.quaternion.copy(q);camera.updateMatrixWorld();}};
  // Diagnostics only: stop orbit damping where it is. Damping decays per frame, so on a
  // software renderer at about one frame a second it coasts for minutes; the browser
  // suites use this to start layout checks from a still camera.
  if(diagnostics)Object.assign(window,{atlasSettleCamera:()=>{settleControls();controlsChanged=false;dirty=true;wake();}});
  safeFrame=measureSafeFrame(el);
  const fit=(view:string,extent=0)=>{
   const frameSize=fitFrame(),stageScale=el.clientHeight/frameSize.height,tan=2*Math.tan(T.MathUtils.degToRad(camera.fov/2));
   const availableAspect=Math.max(.35,frameSize.width/frameSize.height);
   const s=latest.current;
   const isSingleSys=s.visible.length===1;
   const localizedBox=new T.Box3();
   if(isSingleSys&&extent<.1){
    const targetSys=s.visible[0];
    atlas.parts.forEach((p,i)=>{if(p.system===targetSys)localizedBox.union(bounds[i]);});
   }
   const isLocalized=isSingleSys&&extent<.1&&!localizedBox.isEmpty()&&(localizedBox.max.y-localizedBox.min.y<1.25);
   let normalDistance:number,targetPos:T.Vector3;
   if(isLocalized){
    targetPos=localizedBox.getCenter(new T.Vector3());
    const size=localizedBox.getSize(new T.Vector3());
    const fitDim=Math.max(size.y,size.x/availableAspect,size.z);
    normalDistance=Math.max(.85,fitDim/tan*stageScale*1.3);
   }else{
    // Whole-body framing: the standing body fills the frame height with a small margin.
    const size=bodyBox.getSize(new T.Vector3());
    targetPos=extent>.1?new T.Vector3(0,.85,0):bodyBox.getCenter(new T.Vector3()).setX(0).setZ(0);
    normalDistance=Math.max(size.y,size.x/availableAspect)/tan*stageScale*1.1;
   }
   const atlasDistance=Math.max(packingHeight,packingWidth/availableAspect)/tan*stageScale*1.08;
   const distance=T.MathUtils.lerp(normalDistance,Math.max(.2,atlasDistance),extent);if(extent>.8)view='front';
   const direction=view==='front'?new T.Vector3(0,.02,1):view==='back'?new T.Vector3(0,.02,-1):view==='side'?new T.Vector3(1,.02,0):new T.Vector3(.35,.06,1).normalize();
   controls.target.copy(targetPos);camera.position.copy(controls.target).addScaledVector(direction,distance);controls.update();camera.updateMatrixWorld();record();dirty=true;
  };
  const gpuLimit=Math.min(renderer.capabilities.maxTextureSize,...renderer.getContext().getParameter(renderer.getContext().MAX_VIEWPORT_DIMS) as Int32Array);
  const applyResolution=()=>{
   const level=preference==='Auto'?adaptive.level:preference;
   renderer.setPixelRatio(resolution(level,el.clientWidth,el.clientHeight,devicePixelRatio,gpuLimit));
   renderer.setSize(el.clientWidth,el.clientHeight);dirty=true;
  };
  const resize=()=>{
   const width=el.clientWidth,height=el.clientHeight;
   // A fullscreen or WebView transition can briefly collapse the canvas.
   if(!width||!height)return;
   layoutKey='';lastState=null;applyResolution();camera.aspect=width/height;camera.updateProjectionMatrix();
   safeFrame=measureSafeFrame(el);
   // A size change refits only a camera the user has not moved since the last fit;
   // otherwise the projection alone keeps the model inside the new frame.
   if(!manual){if(latest.current.isolate)lastIsolate='';else fit(latest.current.view,amount);}else retarget(false);
   wake();};const observer=new ResizeObserver(resize);observer.observe(el);
  const stopFrameObserver=observeSafeFrame(()=>{
   measureFrame(true);
   if(latest.current.annotation)requestAnnotation();
  });
  const raycaster=new T.Raycaster(),pointer=new T.Vector2(),tap=new PointerTap(),worldBox=new T.Box3(),hitPoint=new T.Vector3();
  function surfaceHit(ray:T.Raycaster){
   let nearest=Infinity,result:{index:number;point:T.Vector3}|undefined;
   const solid=atlas.parts.some((p,i)=>pickers[i]&&p.system!=='integumentary'&&data[i*4+3]>.5);
   pickers.forEach((mesh,i)=>{
    if(!mesh||data[i*4+3]<.5||(solid&&atlas.parts[i].system==='integumentary'))return;
    worldBox.copy(bounds[i]).translate(mesh.position);
    if(!ray.ray.intersectBox(worldBox,hitPoint))return;
    const hit=ray.intersectObject(mesh,false).find(h=>!latest.current.plane.enabled||section.distanceToPoint(h.point)>=0);
    if(hit&&hit.distance<nearest){nearest=hit.distance;result={index:i,point:hit.point};}
   });
   return result;
  }
  const labelRay=new T.Raycaster(),sample=new T.Vector3(),sampleUV=new T.Vector2();
  function annotate(s:ViewerState){
   if(!s.annotation||s.learning||interacting||controls.autoRotate||!s.selected.length){label.hide();return;}
   const indices=selectedIndices(s),selected=new Set(indices);
   const projected=screenBox(visibleBounds(indices),true);
   const place=projected&&label.prepare(s.annotation,projected);
   if(!place){label.hide();return;}
   const candidates=indices.filter(i=>pickers[i]&&data[4*i+3]);
   // Sample at most eight rays, spread across visible resident members and their vertices.
   const count=Math.min(4,candidates.length);
   for(let n=0;n<8&&count;n++){
    const i=candidates[Math.floor((n%count)*candidates.length/count)],mesh=pickers[i]!;
    const vertices=mesh.geometry.getAttribute('position');
    const fraction=[0,.5,.25,.75,.125,.625,.375,.875][Math.floor(n/count)];
    sample.fromBufferAttribute(vertices,Math.floor(vertices.count*fraction)).add(mesh.position).project(camera);
    if(Math.abs(sample.x)>1||Math.abs(sample.y)>1||Math.abs(sample.z)>1)continue;
    sampleUV.set(sample.x,sample.y);labelRay.setFromCamera(sampleUV,camera);
    const hit=surfaceHit(labelRay);
    if(!hit||!selected.has(hit.index))continue;
    sample.copy(hit.point).project(camera);
    if(place(atlas.parts[hit.index].id,s.conceptKey??'',(sample.x+1)*el.clientWidth/2,(1-sample.y)*el.clientHeight/2))return;
   }
   label.hide();
  }
  // While a canvas gesture is active, let further fingers reach the canvas instead of the floating label.
  const syncGesture=()=>el.classList.toggle('canvas-gesture',tap.pending);
  // A sheet drag owns touch input until it ends (Phase 8 gesture arbitration).
  const down=(e:PointerEvent)=>{if(document.documentElement.hasAttribute('data-sheet-gesture'))return;hover.hidden=true;tap.down(e.pointerId,e.clientX,e.clientY,e.pointerType==='touch'?12:5);syncGesture();};
  const move=(e:PointerEvent)=>{tap.move(e.pointerId,e.clientX,e.clientY);if(latest.current.learning||e.buttons||amount<.5||e.pointerType==='touch'){hover.hidden=true;return;}const rect=el.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,index=findTarget(x,y,12);hover.hidden=index<0;renderer.domElement.style.cursor=index<0?'grab':'pointer';if(index>=0){hover.textContent=atlas.parts[index].name;hover.style.left=`${Math.max(8,Math.min(x+14,el.clientWidth-260))}px`;hover.style.top=`${Math.max(8,Math.min(y+18,el.clientHeight-55))}px`;}};
  const cancel=(e:PointerEvent)=>{tap.cancel(e.pointerId);syncGesture();};
  const lost=(e:PointerEvent)=>{tap.lost(e.pointerId);syncGesture();};
  // A tap can open a sheet under the finger; cancel the browser's follow-up click so it cannot activate that sheet's controls.
  const noGhostClick=(e:TouchEvent)=>{if(e.cancelable)e.preventDefault();};
  const up=(e:PointerEvent)=>{
   const validTap=tap.up(e.pointerId,e.clientX,e.clientY);syncGesture();if(!validTap||paused||latest.current.learning)return;const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);
   let found=surfaceHit(raycaster)?.index??-1;
   if(found<0 && e.pointerType==='touch'){
    // Snap only to an actual visible surface within the contact patch.
    for(const [dx,dy] of [[-4,0],[4,0],[0,-4],[0,4]]){
     pointer.set(2*(e.clientX-rect.left+dx)/rect.width-1,1-2*(e.clientY-rect.top+dy)/rect.height);
     raycaster.setFromCamera(pointer,camera);
     found=surfaceHit(raycaster)?.index??-1;
     if(found>=0)break;
    }
   }
   if(found<0&&!latest.current.plane.enabled&&amount>.45)found=findTarget(e.clientX-rect.left,e.clientY-rect.top,e.pointerType==='touch'?24:16);if(found>=0){hover.hidden=true;select.current(atlas.parts[found].id);}
  };
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',cancel);renderer.domElement.addEventListener('lostpointercapture',lost);renderer.domElement.addEventListener('touchend',noGhostClick,{passive:false});
  const clock=new T.Clock();let lastExtent=-1;
  if(studyCamera.current?.atlas!==atlas)studyCamera.current=null;
  function animate(){
   frame=0;
   if(disposed||paused||appInactive()||cachedPage)return;
   callbacks++;
   const elapsed=clock.getDelta(),s=latest.current;
   // Idle wall time predates this interaction. During animation use the real
   // interval so movement still completes on slow software renderers.
   const dt=activeLastFrame?elapsed:Math.min(elapsed,1/60);
   if(preference!==s.quality){preference=s.quality;adaptive.interrupt();applyResolution();}
   if(selectionTint.value!==s.tintFactor){selectionTint.value=s.tintFactor;dirty=true;}
   const shifting=stepProjection();

   if(s.learning&&!studyCamera.current){
    hover.hidden=true;studyCamera.current={atlas,position:camera.position.clone(),target:controls.target.clone(),base:base&&{...base},userScale,amount};
   }
   if(lastState?.plane!==s.plane){
    const axis=orientations[s.plane.orientation].axis,sign=s.plane.reverse?-1:1;
    section.normal.set(0,0,0).setComponent(axis,sign);
    section.constant=-sign*T.MathUtils.lerp(extent.min.getComponent(axis),extent.max.getComponent(axis),s.plane.position/100);
    for(const mat of mats.values())mat.clippingPlanes=s.plane.enabled?planes:null;
    markerMaterial.clippingPlanes=s.plane.enabled?planes:null;hover.hidden=true;dirty=true;
   }
   const changed=lastState?.plane!==s.plane||lastState?.removed!==s.removed||lastState?.annotation!==s.annotation||lastState?.overlay!==s.overlay||lastState?.inspectorOpen!==s.inspectorOpen||lastState?.visible!==s.visible||lastState?.selected!==s.selected||lastState?.isolate!==s.isolate||lastState?.hidePlatform!==s.hidePlatform;
   const moving=Math.abs(amount-s.explode)>.0001;
   if(moving){amount=T.MathUtils.damp(amount,s.explode,8,dt);if(Math.abs(amount-s.explode)<=.0001)amount=s.explode;dirty=true;}
   if(changed||moving||lastExtent<0){
    const visible=new Set(s.visible),selection=new Set(s.selected);
    const visibleParts=atlas.parts.filter(p=>!s.removed.has(p.id)&&(s.isolate?selection.has(p.id):visible.has(p.system)||selection.has(p.id)));
    const nextLayoutKey=visibleParts.map(p=>p.id).join(',')+':'+camera.aspect.toFixed(3);
    if(nextLayoutKey!==layoutKey){const layout=createExplosionLayout(visibleParts,camera.aspect);packingWidth=layout.width;packingHeight=layout.height;atlas.parts.forEach((p,i)=>{const cell=layout.cells.get(p.id);offsets[i]=cell?new T.Vector3(cell.x,cell.y+.85,0):centers[i].clone();});layoutKey=nextLayoutKey;if(amount>.05&&!s.isolate)fit(s.view,Math.max(0,(amount-.3)/.7));}

    atlas.parts.forEach((p,i)=>{
     const c=centers[i],destination=offsets[i];let dx=0,dy=0,dz=0;
     if(amount<=.45){const t=amount/.45;const group=SYSTEMS.findIndex(sys=>sys.id===p.system);const angle=group/SYSTEMS.length*Math.PI*2;dx=Math.sin(angle)*t*.48;dy=(c.y-.85)*t*.28;dz=Math.cos(angle)*t*.48;}
     else {const t=(amount-.45)/.55,group=SYSTEMS.findIndex(sys=>sys.id===p.system),angle=group/SYSTEMS.length*Math.PI*2;dx=T.MathUtils.lerp(Math.sin(angle)*.48,destination.x-c.x,t);dy=T.MathUtils.lerp((c.y-.85)*.28,destination.y-c.y,t);dz=T.MathUtils.lerp(Math.cos(angle)*.48,-c.z,t);}
     const selected=selection.has(p.id);data.set([dx,dy,dz,!s.removed.has(p.id)&&(s.isolate?selected:visible.has(p.system)||selected)?1:0],i*4);selectedData[i*4]=selected?255:0;
     markerPositions.set(pickers[i]&&data[i*4+3]>.5?[c.x+dx,c.y+dy,c.z+dz]:[10000,10000,10000],i*3);const mesh=pickers[i];if(mesh){mesh.position.set(dx,dy,dz);mesh.updateMatrix();mesh.updateMatrixWorld(true);}
    });for(const batch of batches)batch.mesh.visible=batch.members.some(i=>data[i*4+3]>.5);
    boxStale=true;partTexture.needsUpdate=true;selectionTexture.needsUpdate=true;markerGeometry.attributes.position.needsUpdate=true;lastState=s;lastExtent=amount;dirty=true;
   }
   const visibleKey=s.visible.slice().sort().join(',');
   if(!s.isolate&&(s.view!==lastView||s.reset!==lastReset||visibleKey!==lastVisibleKey)){fit(s.view,amount);lastView=s.view;lastReset=s.reset;lastVisibleKey=visibleKey;}
   if(moving&&!s.isolate)fit(amount>.5?'front':s.view,Math.max(0,(amount-.3)/.7));
   const isolateKey=s.isolate?s.selected.join(',')+':'+s.reset+':'+s.view:'';
   if(isolateKey!==lastIsolate||(s.isolate&&moving)){
    if(s.isolate){const box=new T.Box3();atlas.parts.forEach((p,i)=>{if(!s.removed.has(p.id)&&s.selected.includes(p.id))box.union(bounds[i].clone().translate(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])));});
     if(!box.isEmpty()){const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());const h=el.clientHeight,frameSize=fitFrame(),availableWidth=frameSize.width,availableHeight=frameSize.height;const distance=Math.max(.07,Math.max(size.y*h/availableHeight,size.x*h/availableWidth,size.z)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))*1.35);controls.maxDistance=Math.max(40,distance*2);controls.target.copy(center);const direction=s.view==='front'?new T.Vector3(0,.02,1):s.view==='back'?new T.Vector3(0,.02,-1):s.view==='side'?new T.Vector3(1,.02,0):new T.Vector3(.2,.1,1).normalize();
      // Perspective can project the near corners of the box past the frame; widen until all eight fit.
      let fitDistance=distance;
      for(let pass=0;pass<3;pass++){
       camera.position.copy(center).addScaledVector(direction,fitDistance);camera.lookAt(center);camera.updateMatrixWorld();
       let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;const v=new T.Vector3();
       for(let c=0;c<8;c++){v.set(c&1?box.max.x:box.min.x,c&2?box.max.y:box.min.y,c&4?box.max.z:box.min.z).project(camera);const x=(v.x+1)*el.clientWidth/2,y=(1-v.y)*h/2;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
       const f=base!,cx=(f.left+f.right)/2,cy=(f.top+f.bottom)/2,over=Math.max(2*Math.max(cy-t,b-cy)/(f.bottom-f.top),2*Math.max(cx-l,r-cx)/(f.right-f.left));
       if(over<=.96)break;fitDistance*=over/.94;
      }
      camera.position.copy(center).addScaledVector(direction,fitDistance);controls.update();camera.updateMatrixWorld();record();dirty=true;}
    }else if(lastIsolate){fit(s.view,amount);}
    lastIsolate=isolateKey;
   }
   const savedCamera=studyCamera.current;
   if(!s.learning&&savedCamera){
    camera.position.copy(savedCamera.position);controls.target.copy(savedCamera.target);base=savedCamera.base;userScale=savedCamera.userScale;safeFrame=measureSafeFrame(el);retarget(false);
    amount=savedCamera.amount;studyCamera.current=null;controls.update();lastState=null;dirty=true;
   }
   controls.enableRotate=amount<.8;controls.mouseButtons.LEFT=amount<.8?T.MOUSE.ROTATE:T.MOUSE.PAN;controls.touches.ONE=amount<.8?T.TOUCH.ROTATE:T.TOUCH.PAN;const isLocalizedSingleSys=s.visible.length===1&&!['skeletal','muscular','arterial','venous','connective','integumentary'].includes(s.visible[0]);const platformVis=amount<.5&&!s.isolate&&!s.hidePlatform&&!isLocalizedSingleSys;if(ground.visible!==platformVis){ground.visible=platform.visible=ring.visible=innerRing.visible=platformVis;dirty=true;}markers.visible=amount>.75;controls.autoRotate=!s.learning&&s.rotate&&!s.isolate&&amount<.4;controls.autoRotateSpeed=.65;controls.update();if(controls.autoRotate)dirty=true;
   if(dirty){
    const now=performance.now();
    if(activeLastFrame && previousFrame){
     const interval=now-previousFrame;
     intervals.push(interval);if(intervals.length>240)intervals.shift();
     if(preference==='Auto' && adaptive.sample(interval,now))applyResolution();
    }
    previousFrame=now;
   }
   const updateAnnotation=dirty||annotationDirty;
   if(dirty){const submitStart=diagnostics?performance.now():0;renderer.render(scene,camera);if(diagnostics){renderSubmitMs=performance.now()-submitStart;drawnSection=s.plane;}if(diagnostics&&firstVisible===null&&batches.some(b=>b.mesh.visible)){firstVisible=performance.now()-start;firstSelectable=firstVisible;}targets=[];if(amount>.45&&!s.plane.enabled){const hasSolid=atlas.parts.some((p,i)=>pickers[i]&&p.system!=='integumentary'&&data[i*4+3]>.5);atlas.parts.forEach((p,i)=>{if(!pickers[i]||data[i*4+3]<.5||(hasSolid&&p.system==='integumentary'))return;let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;for(let corner=0;corner<8;corner++){projected.set(p.bounds[(corner&1)?1:0][0]+data[i*4],p.bounds[(corner&2)?1:0][1]+data[i*4+1],p.bounds[(corner&4)?1:0][2]+data[i*4+2]).project(camera);const x=(projected.x+1)*el.clientWidth/2,y=(1-projected.y)*el.clientHeight/2;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}projected.copy(centers[i]).add(new T.Vector3(data[i*4],data[i*4+1],data[i*4+2])).project(camera);if(projected.z< -1||projected.z>1)return;targets.push({index:i,x:(projected.x+1)*el.clientWidth/2,y:(1-projected.y)*el.clientHeight/2,left,right,top,bottom});});}dirty=false;}

   if(updateAnnotation){
    const started=diagnostics?performance.now():0;
    annotate(s);annotationDirty=false;
    if(diagnostics)annotationMs=performance.now()-started;
   }
   if(moving||shifting||controls.autoRotate||lastState===null)wake();
   if(!frame&&!controlsChanged&&!interacting)settleControls();
   controlsChanged=false;
   activeLastFrame=frame!==0;
   if(!activeLastFrame)adaptive.interrupt();
  }
  invalidate.current=requestAnnotation;
  const cancelGesture=()=>{tap.cancelAll(renderer.domElement);syncGesture();};
  const sheetGesture=()=>{const active=document.documentElement.hasAttribute('data-sheet-gesture');controls.enabled=!active;if(active)cancelGesture();};
  const suspend=()=>{cancelAnimationFrame(frame);frame=0;activeLastFrame=false;adaptive.interrupt();cancelGesture();interacting=false;label.hide();annotationDirty=true;};
  const visibility=()=>{if(appInactive())suspend();else wake();};
  const hide=()=>{cachedPage=true;suspend();};
  const show=()=>{cachedPage=false;wake();};
  document.addEventListener('visibilitychange',visibility);document.addEventListener('atlas-app-state',visibility);
  window.addEventListener('pagehide',hide);window.addEventListener('pageshow',show);
  window.addEventListener('orientationchange',cancelGesture);window.addEventListener('blur',cancelGesture);
  document.addEventListener('atlas-sheet-gesture',sheetGesture);
  wake();
  const contextLost=(e:Event)=>{e.preventDefault();paused=true;reusable=false;label.hide();onError('The 3D session was paused by your device. Reload to continue.');};renderer.domElement.addEventListener('webglcontextlost',contextLost);
  const restored=()=>{if(!disposed){onError('');restart(n=>n+1);}};
  renderer.domElement.addEventListener('webglcontextrestored',restored);
  return()=>{disposed=true;invalidate.current=()=>{};
   document.removeEventListener('visibilitychange',visibility);document.removeEventListener('atlas-app-state',visibility);document.removeEventListener('atlas-sheet-gesture',sheetGesture);controls.enabled=true;window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);
   window.removeEventListener('orientationchange',cancelGesture);window.removeEventListener('blur',cancelGesture);
   renderer.domElement.removeEventListener('webglcontextlost',contextLost);renderer.domElement.removeEventListener('webglcontextrestored',restored);
   renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointermove',move);renderer.domElement.removeEventListener('pointerup',up);renderer.domElement.removeEventListener('pointercancel',cancel);renderer.domElement.removeEventListener('lostpointercapture',lost);renderer.domElement.removeEventListener('touchend',noGhostClick);el.classList.remove('canvas-gesture');
   if(readout===ownReadout)readout=null;
   if(diagnostics){Reflect.deleteProperty(window,'atlasRendering');Reflect.deleteProperty(window,'atlasSettleCamera');}
   pickerMaterial.dispose();abort.abort();cancelAnimationFrame(frame);observer.disconnect();stopFrameObserver();themeObserver.disconnect();controls.dispose();markerGeometry.dispose();label.dispose();hover.remove();
   // Per-mount objects are gone. Catalogue resources move to the parking slot or are released.
   if(reusable&&!renderer.getContext().isContextLost())parkViewerResources(resources);else releaseViewerResources(resources);};
 },[atlas,generation]);
 return <div className="scene" ref={host}/>;
}
