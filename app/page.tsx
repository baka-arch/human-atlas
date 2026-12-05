import {useProfile} from './profile-context';
import {verifyNativeResponse} from './native-integrity';
import {readStored,writeStored} from './native-storage';
import {qualityModes,readQuality,type Quality} from './graphics';
import {flushSync} from 'react-dom';
import {registerAtlasTools} from './agent-tools';
import {lazy,useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowUpRight,Camera,Check,ChevronRight,CircleOff,Disc,Ellipsis,Focus,Info,Layers3,Moon,Pause,Pill,RotateCcw,RotateCw,Search,Sparkles,Star,Stethoscope,Sun,UserRound,Wifi,X} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Slider} from '@/components/ui/slider';
import {Switch} from '@/components/ui/switch';
import {Sheet,SheetContent,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {Combobox,ComboboxInput,ComboboxContent,ComboboxList,ComboboxItem,ComboboxEmpty} from '@/components/ui/combobox';
import {DissectionControls,initialPlane,useDissection} from './dissection';
import AnatomyScene,{type ChunkState} from './scene';



import {useNightTheme} from './night-theme';
import {offlineStartup} from './offline-start';
import StudyContent from './study-content';
import useOfflineControl from './offline-control';
import AmbientAudio from './ambient-audio';
import {clinicalNavigation,type Inspection} from './clinical-navigation';
import type {OrganClinical} from './bhms-pathology-data';
import {useFavorites,toggleFavorite} from './favorites';
import {HistoricalNotice} from './provenance-badge';
import {ANATOMY_NOTICE,DEFAULT_VISIBLE,SYSTEMS,EXPLANATIONS,explanation,explanationRecord,type Atlas,type Concept,type SceneState,type SystemId,type View} from './anatomy';
const Learning=lazy(()=>import('./learning'));
const ClinicalPanel=lazy(()=>import('./clinical-panel'));
const RepertoryMatcher=lazy(()=>import('./repertory'));
const RemedyIndex=lazy(()=>import('./remedy-index'));
const initial:SceneState={explode:0,visible:DEFAULT_VISIBLE,selected:[],isolate:false,view:'three-quarter',rotate:false,reset:0,hidePlatform:false};
const MODEL_URL=import.meta.env.VITE_ATLAS_URL || '/models/atlas.json';
export default function Home({onManageProfile}:{onManageProfile:()=>void}){
 const profile=useProfile();
 const [quality,setQuality]=useState<Quality>(readQuality);
 useEffect(()=>{try{writeStored('atlas-quality',quality);}catch{/* Storage can be unavailable in a WebView. */}},[quality]);
 const [chunks,setChunks]=useState<ChunkState[]>([]);
 const retryChunk=useRef<(index:number)=>void>(()=>{});
 const [history,dispatch]=useDissection();
 const [plane,setPlane]=useState(initialPlane);
 const [labels,setLabels]=useState(()=>{try{return readStored('atlas-labels')==='true';}catch{return false;}});
 useEffect(()=>{try{writeStored('atlas-labels',String(labels));}catch{}},[labels]);
 const [learning,setLearning]=useState(false);
 const [studyTarget,setStudyTarget]=useState<string[]|null>(null);
 const learningActive=useRef(false),learningOpener=useRef<HTMLElement|null>(null);
 const openLearning=(trigger:HTMLElement)=>{learningOpener.current=trigger;learningActive.current=true;setLearning(true);};
 const closeLearning=()=>{learningActive.current=false;setStudyTarget(null);setLearning(false);requestAnimationFrame(()=>{if(learningOpener.current?.isConnected)learningOpener.current.focus();else (detailTitle.current??document.querySelector<HTMLElement>('.layer-presets button'))?.focus();});};
 const detailTitle=useRef<HTMLHeadingElement>(null);
 const [atlas,setAtlas]=useState<Atlas|null>(null),[state,setState]=useState(initial),[progress,setProgress]=useState(0),[error,setError]=useState(''),[panel,setPanel]=useState<'layers'|'search'|'diseases'|'repertory'|'remedies'|'favorites'|'dissection'|null>(null),[detailTab,setDetailTab]=useState<'anatomy'|'clinical'>('anatomy'),[details,setDetails]=useState(false),[about,setAbout]=useState(false),[query,setQuery]=useState(''),[chosen,setChosen]=useState<Inspection|null>(null);
 useEffect(()=>{const abort=new AbortController();setProgress(0);setError('');setAtlas(null);setChosen(null);setDetails(false);setState({...initial,visible:DEFAULT_VISIBLE});
  offlineStartup.then(()=>fetch(MODEL_URL,{signal:abort.signal})).then(async r=>{if(!r.ok)throw new Error('The anatomy catalogue could not be loaded.');await verifyNativeResponse(MODEL_URL,r);return r.json();}).then(data=>setAtlas(data as Atlas)).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>abort.abort();},[]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(!learningActive.current&&e.key==='/'&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLTextAreaElement)){e.preventDefault();rememberOpener();setPanel('search');setDetails(false);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 const parts=useMemo(()=>new Map(atlas?.parts.map(p=>[p.id,p])),[atlas]);
 const [entries,setEntries]=useState<OrganClinical[]>();
 const [studyError,setStudyError]=useState(false);
 const needsClinicalData=panel==='diseases'||panel==='favorites'||(details&&detailTab==='clinical');
 useEffect(()=>{
  if(!needsClinicalData||entries)return;
  let active=true;
  setStudyError(false);
  import('./bhms-pathology-data').then(module=>{if(active)setEntries(module.BHMS_PATHOLOGY);})
    .catch(()=>{if(active)setStudyError(true);});
  return ()=>{active=false;};
 },[needsClinicalData,entries]);
 const studyStatus=<p role="status">{studyError?'Study data unavailable. Reconnect and reopen this panel.':'Loading study data…'}</p>;
 const navigation=useMemo(()=>clinicalNavigation(atlas,entries??[]),[atlas,entries]);
 const counts=useMemo(()=>Object.fromEntries(SYSTEMS.map(s=>[s.id,atlas?.parts.filter(p=>p.system===s.id).length??0])),[atlas]);
 const activeSystems=SYSTEMS.filter(s=>counts[s.id]>0);
 const organPreset=['cardiac','respiratory','digestive','urinary','endocrine','reproductive'] as SystemId[];
 const selectedParts=state.selected.map(id=>parts.get(id)).filter(p=>!!p),selected=selectedParts[0],system=SYSTEMS.find(s=>s.id===selected?.system);
 const visibleCount=atlas?.parts.filter(p=>!history.present.has(p.id)&&chunks[p.chunk]==='resident'&&(state.isolate?state.selected.includes(p.id):state.visible.includes(p.system)||state.selected.includes(p.id))).length??0;
 const results=useMemo(()=>{if(!atlas)return[];const term=query.toLowerCase().trim();if(!term)return ['heart','brain','liver','stomach','spleen','pancreas','urinary bladder','trachea'].map(name=>atlas.concepts.find(c=>c.name.toLowerCase()===name)).filter((x):x is Concept=>!!x);return atlas.concepts.filter(c=>c.name.toLowerCase().includes(term)||c.id.toLowerCase().includes(term)).sort((a,b)=>a.name.length-b.name.length).slice(0,80);},[atlas,query]);
 const resetClosedDetail=useRef(false);
 const inspect=(target:Inspection,tab:'anatomy'|'clinical')=>{
  resetClosedDetail.current=false;
  setChosen(target);
  setState(s=>({...s,selected:target.elements,isolate:false,rotate:false}));
  setDetailTab(tab);
  setDetails(true);
  setPanel(null);
  closeOverlays();
 };
 const choose=(c:Concept)=>inspect(navigation.concept(c),'anatomy');
 useEffect(()=>{if(!atlas)return;return registerAtlasTools(atlas,c=>flushSync(()=>choose(c)),()=>learningActive.current);},[atlas,navigation]);
 const choosePart=(id:string)=>{
  const part=parts.get(id);
  if(part)inspect(navigation.mesh(part),'anatomy');
 };
 const chooseDisease=(entry:OrganClinical,pathology?:string)=>inspect(navigation.disease(entry,pathology),'clinical');
 const openFavorite=(organ:string,pathology?:string)=>{
  const entry=entries?.find(e=>e.organ===organ);
  if(entry)chooseDisease(entry,pathology);
 };
 const toggle=(id:SystemId)=>{setDetails(false);setState(s=>({...s,selected:[],isolate:false,visible:s.visible.includes(id)?s.visible.filter(x=>x!==id):[...s.visible,id]}));};
 const reset=()=>{resetClosedDetail.current=true;setState(s=>({...initial,hidePlatform:s.hidePlatform,visible:DEFAULT_VISIBLE,reset:s.reset+1}));setChosen(null);setDetails(false);setAbout(false);setPanel(null);closeOverlays();};
 const opener=useRef<HTMLElement|null>(null);
 const rememberOpener=(active:Element|null=document.activeElement)=>{
  opener.current=active?.closest('.tools-menu')?document.querySelector('.menu-trigger'):
   active instanceof HTMLElement && active!==document.body?active:null;
 };
 const focusTarget=()=>opener.current?.isConnected && opener.current.getClientRects().length
  ?opener.current:Array.from(document.querySelectorAll<HTMLElement>('[aria-label="Search anatomy"]')).find(el=>el.getClientRects().length);
 const closePanel=()=>{setPanel(null);focusTarget()?.focus();};
 const openPanel=(next:NonNullable<typeof panel>,trigger:HTMLElement)=>{
  rememberOpener(trigger);setDetails(false);setMenu(false);setViewsOpen(false);setPanel(p=>p===next?null:next);
 };
 useEffect(()=>{
  if(!panel)return;
  if(panel!=='search')document.querySelector<HTMLElement>('[data-open-panel] .panel-heading button')?.focus();
  const escape=(event:KeyboardEvent)=>{if(!learningActive.current&&event.key==='Escape')closePanel();};
  window.addEventListener('keydown',escape);
  return ()=>window.removeEventListener('keydown',escape);
 },[panel]);
 const [menu,setMenu]=useState(false),[viewsOpen,setViewsOpen]=useState(false);
 const toolButton=(id:'diseases'|'repertory'|'remedies'|'favorites'|'search',label:string,icon:React.ReactNode,extra?:React.ReactNode)=><Button variant="ghost" className={panel===id?'active':''} onClick={e=>openPanel(id,e.currentTarget)}>{icon}<span>{label}</span>{extra}</Button>;
 useEffect(()=>{
  const back=(event:Event)=>{
   if(learningActive.current)return;
   if(about){setAbout(false);}
   else if(menu){setMenu(false);}
   else if(viewsOpen){setViewsOpen(false);}
   else if(panel){closePanel();}
   else if(details){setDetails(false);focusTarget()?.focus();}
   else return;
   event.preventDefault();
  };
  document.addEventListener('atlas-back',back);
  return ()=>document.removeEventListener('atlas-back',back);
 },[about,menu,viewsOpen,panel,details]);
 const closeOverlays=()=>{setMenu(false);setViewsOpen(false);};
 const favorites=useFavorites(profile.id);
 const theme=useNightTheme();
 const offlineControl=useOfflineControl();
 const menuButtons=<><Button variant="ghost" className="profile-trigger icon-button" aria-label="Manage local profiles" title="Local profiles" onClick={()=>{closeOverlays();onManageProfile();}}><UserRound size={17}/><span>{profile.displayName||'Guest'}</span></Button>{import.meta.env.PROD&&offlineControl}<Button variant="ghost" className={panel==='diseases'?'active':''} aria-expanded={panel==='diseases'} onClick={e=>openPanel('diseases',e.currentTarget)} aria-label="Browse diseases"><Stethoscope size={18}/><span>Diseases</span></Button><Button variant="ghost" className={panel==='repertory'?'active':''} aria-expanded={panel==='repertory'} onClick={e=>openPanel('repertory',e.currentTarget)} aria-label="Repertory matcher"><Sparkles size={18}/><span>Repertory</span></Button><Button variant="ghost" className={panel==='remedies'?'active':''} aria-expanded={panel==='remedies'} onClick={e=>openPanel('remedies',e.currentTarget)} aria-label="Remedy index and compare"><Pill size={18}/><span>Remedies</span></Button><Button variant="ghost" className={panel==='favorites'?'active':''} aria-expanded={panel==='favorites'} onClick={e=>openPanel('favorites',e.currentTarget)} aria-label="Exam favorites"><Star size={18}/><span>Favorites{favorites.length>0&&<i className="fav-count">{favorites.length}</i>}</span></Button><Button variant="ghost" className={panel==='search'?'active':''} aria-expanded={panel==='search'} onClick={e=>openPanel('search',e.currentTarget)} aria-label="Search anatomy"><Search size={18}/><span>Find a structure</span><kbd>/</kbd></Button><Button variant="ghost" className={`icon-button desktop-only ${state.hidePlatform?'active':''}`} aria-label={state.hidePlatform?'Show standing platform':'Hide standing platform'} title={state.hidePlatform?'Show standing platform':'Hide standing platform'} onClick={()=>setState(s=>({...s,hidePlatform:!s.hidePlatform}))}>{state.hidePlatform?<Disc size={18}/>:<CircleOff size={18}/>}</Button><Button variant="ghost" className="icon-button" aria-label={theme.night?'Switch to day theme':'Switch to night-study theme'} title={theme.night?'Day theme':'Night theme'} onClick={theme.toggle}>{theme.night?<Sun size={18}/>:<Moon size={18}/>}</Button><Button variant="ghost" className="icon-button" aria-label="About this atlas" onClick={()=>{rememberOpener();closeOverlays();setDetails(false);setPanel(null);setAbout(true);}}><Info size={18}/></Button></>;
 return <main className="studio">
  {atlas&&<AnatomyScene atlas={atlas} state={{...state,quality,...(studyTarget?{selected:studyTarget,isolate:true,explode:0,rotate:false,view:'front' as const}:{}),learning,removed:history.present,plane,annotation:labels&&!learning?chosen?.name:undefined,conceptKey:chosen?.conceptIds.join(','),overlay:panel,inspectorOpen:learning?!!studyTarget:details&&!!chosen}} onSelect={learning?()=>{}:choosePart} onChunks={(states,retry)=>{setChunks(states);retryChunk.current=retry;setProgress(Math.round(100*states.filter(s=>s==='resident').length/states.length));}} onError={setError}/>}
  {learning&&atlas&&<StudyContent><Learning atlas={atlas} parts={parts} chunks={error?[]:chunks} visible={state.visible} removed={history.present} isolated={state.isolate?state.selected:null} clipped={plane.enabled} initialId={chosen?.meshId??chosen?.conceptIds[0]} onTarget={setStudyTarget} close={closeLearning}/></StudyContent>}
  {!learning&&<><div className="vignette"/>
  <AmbientAudio/>
  <div className="studio-header">
  <header className="identity"><div className="eyebrow profile-greeting" title={profile.displayName||undefined}><span className="status-dot"/><span>{profile.displayName?`Welcome, ${profile.displayName}`:'BHMS CLINICAL STUDY COMPANION'}</span></div><h1>Human Atlas<Badge variant="outline" className="edition">3D</Badge></h1><div className="identity-sub">Pathology &amp; Materia Medica for the Homeopathy student</div><div className="identity-meta">{atlas?atlas.parts.length.toLocaleString():'2,234'} modeled pieces <span>·</span> BodyParts3D</div></header>
  <nav className="top-actions" aria-label="Explorer panels">
   <div className="desktop-tools">{menuButtons}</div>
   <div className="mobile-tools">
    <Button variant="ghost" className={`icon-button search-trigger ${panel==='search'?'active':''}`} aria-label="Search anatomy" title="Search anatomy" aria-expanded={panel==='search'} onClick={e=>openPanel('search',e.currentTarget)}>
     <Search size={18}/>
    </Button>
    <Button variant="ghost" className={`icon-button menu-trigger ${menu?'active':''}`} aria-haspopup="menu" aria-expanded={menu} aria-label="Study tools menu" title="Study tools" onClick={()=>{setMenu(m=>!m);setViewsOpen(false);}}>
     <Ellipsis size={18}/>
     {favorites.length>0&&<i className="fav-count">{favorites.length}</i>}
    </Button>
    {menu&&<div className="tools-menu glass" role="menu">
      <Button variant="ghost" role="menuitem" className={state.hidePlatform?'active':''} onClick={()=>{setState(s=>({...s,hidePlatform:!s.hidePlatform}));setMenu(false);}} aria-label={state.hidePlatform?'Show standing platform':'Hide standing platform'}>
       {state.hidePlatform?<Disc size={18}/>:<CircleOff size={18}/>}
       <span>{state.hidePlatform?'Show standing platform':'Hide standing platform'}</span>
      </Button>
     {menuButtons}
    </div>}
   </div>
  </nav>
  </div>
  <section data-open-panel={panel==='layers'?true:undefined} className={`layers-panel glass ${panel==='layers'?'mobile-open':''}`} aria-label="Anatomical layers">
   <div className="panel-heading"><span>Systems</span><Button variant="ghost" aria-label="Labels and dissection" title="Labels and dissection" onClick={e=>openPanel('dissection',e.currentTarget)}>{plane.enabled?plane.orientation:'Dissection'}</Button><Button variant="ghost" className="mobile-only icon-button" onClick={closePanel} aria-label="Close systems"><X size={18}/></Button><Badge variant="secondary" className="desktop-only small-number">{activeSystems.length}</Badge></div>
   <div className="layer-presets"><Button variant="ghost" disabled={!atlas} onClick={e=>openLearning(e.currentTarget)}>Study &amp; Spotter</Button><Button variant="ghost" aria-pressed={activeSystems.every(x=>state.visible.includes(x.id))} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:activeSystems.map(x=>x.id),reset:s.reset+1}))}>All</Button><Button variant="ghost" aria-pressed={state.visible.length===1&&state.visible[0]==='skeletal'} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:['skeletal'],reset:s.reset+1}))}>Skeleton</Button><Button variant="ghost" aria-pressed={state.visible.length===organPreset.length&&organPreset.every(id=>state.visible.includes(id))} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:[...organPreset],reset:s.reset+1}))}>Organs</Button></div>
   <div className="system-list">{activeSystems.map(s=><div className={`system-row ${state.visible.includes(s.id)?'enabled':''}`} key={s.id}><Button variant="ghost" className="system-name" title={`Show only ${s.name.toLowerCase()}`} onClick={()=>setState(v=>({...v,visible:[s.id],isolate:false,selected:[],reset:v.reset+1}))}><span className="system-dot" style={{background:s.color}}/>{s.name}<span className="system-count">{counts[s.id]}</span></Button><Switch checked={state.visible.includes(s.id)} onCheckedChange={()=>toggle(s.id)} aria-label={`Show ${s.name.toLowerCase()}`} /></div>)}</div>
   <div className="panel-foot"><span>{visibleCount.toLocaleString()} {plane.enabled?'pieces before section':'pieces visible'}</span><Button variant="ghost" onClick={()=>setState(s=>({...s,visible:[],selected:[],isolate:false}))}>Hide all</Button></div>
  </section>
  {panel==='dissection'&&<section data-open-panel className="disease-panel glass" aria-label="Labels and dissection"><div className="panel-heading"><span>Labels &amp; dissection</span><Button variant="ghost" className="icon-button" aria-label="Close dissection" onClick={closePanel}><X size={18}/></Button></div><DissectionControls history={history} dispatch={dispatch} parts={parts} selected={state.selected} labels={labels} setLabels={setLabels} plane={plane} setPlane={setPlane}/></section>}
  {panel==='search'&&<section data-open-panel className="search-panel glass" aria-label="Find anatomy"><div className="panel-heading"><span>Find a structure</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close search"><X size={18}/></Button></div><Combobox<Concept> items={results} value={null} onValueChange={value=>{if(value)choose(value);}} inputValue={query} onInputValueChange={setQuery} itemToStringLabel={c=>c.name} filter={null} open onOpenChange={open=>{if(!open)closePanel();}}><ComboboxInput autoFocus placeholder="Heart, femur, cranial nerve…" aria-label="Search named anatomical structures" showTrigger={false}/><ComboboxContent className="anatomy-search-results"><ComboboxEmpty>No structures match your search.</ComboboxEmpty><ComboboxList>{(c:Concept)=><ComboboxItem key={c.id} value={c}><span className="search-result-name">{c.name}</span><span className="small-number">{c.elements.length} {c.elements.length===1?'piece':'pieces'}</span></ComboboxItem>}</ComboboxList></ComboboxContent></Combobox><p className="search-note">{query?'Showing up to 80 matches. Refine your search to find smaller structures.':'Start with a major organ, or search every named structure.'}</p></section>}
  {panel==='remedies'&&<section data-open-panel className="repertory-panel-wrap glass" aria-label="Remedy index"><div className="panel-heading"><span>Remedy Index</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close remedy index"><X size={18}/></Button></div><StudyContent><RemedyIndex/></StudyContent></section>}
  {panel==='repertory'&&<section data-open-panel className="repertory-panel-wrap glass" aria-label="Repertory matcher"><div className="panel-heading"><span>Repertory Matcher</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close repertory matcher"><X size={18}/></Button></div><StudyContent><RepertoryMatcher/></StudyContent></section>}
  {panel==='favorites'&&<section data-open-panel className="disease-panel glass" aria-label="Exam favorites"><div className="panel-heading"><span>Exam Favorites</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close exam favorites"><X size={18}/></Button></div><p className="disease-note">Your starred organs and pathologies, saved on this device for viva revision.</p>{!entries&&studyStatus}{favorites.length===0?<p className="favorites-empty">Nothing starred yet — tap the ☆ next to any pathology or organ in the Clinical tab.</p>:<div className="disease-list">{favorites.map(f=><div className="disease-group fav-row" key={f.key}><Button variant="ghost" disabled={!entries} onClick={()=>openFavorite(f.organ,f.pathology)}><Star size={13} fill="currentColor"/><span>{f.pathology??f.organ}</span><span className="small-number">{f.pathology?f.organ:''}</span></Button><Button variant="ghost" className="icon-button" aria-label={`Remove ${f.pathology??f.organ} from favorites`} onClick={()=>toggleFavorite({key:f.key,organ:f.organ,pathology:f.pathology},profile.id)}><X size={14}/></Button></div>)}</div>}</section>}
  {panel==='diseases'&&<section data-open-panel className="disease-panel glass" aria-label="Browse diseases"><div className="panel-heading"><span>Disease Index</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close disease index"><X size={18}/></Button></div><p className="disease-note">Every pathology in the clinical companion — jump straight to its materia medica.</p><div className="disease-list">{!entries&&studyStatus}{entries?.map(entry=><div className="disease-group" key={entry.organ}><h3>{entry.organ}</h3>{entry.pathologies.map(p=><Button variant="ghost" key={p.name} onClick={()=>chooseDisease(entry,p.name)}><span>{p.name}</span><span className="small-number">{p.remedies.length} rx</span></Button>)}</div>)}</div></section>}
  <nav className={`view-controls glass ${viewsOpen?'open':''}`} aria-label="Camera controls"><Button variant="ghost" className="views-toggle" aria-expanded={viewsOpen} aria-label={viewsOpen?'Hide camera views':'Show camera views'} title="Camera views" onClick={()=>setViewsOpen(v=>!v)}>{viewsOpen?<X size={17}/>:<Camera size={17}/>}</Button>{viewsOpen&&<div className="views-popover">{(['three-quarter','front','side','back'] as View[]).map((v,i)=><Button variant="ghost" key={v} className={state.view===v?'active':''} aria-pressed={state.view===v} disabled={state.explode>.8&&v!=='front'} onClick={()=>setState(s=>({...s,view:v,reset:s.reset+1,rotate:false}))} title={`${v} view`} aria-label={`${v} view`}>{['¾','Front','Side','Back'][i]}</Button>)}<i/><Button variant="ghost" disabled={state.explode>=.4} aria-label={state.rotate?'Pause rotation':'Rotate body'} title="Auto rotate" className={state.rotate?'active':''} onClick={()=>setState(s=>({...s,rotate:!s.rotate}))}>{state.rotate?<Pause size={17}/>:<RotateCw size={18}/>}<span>Spin</span></Button><Button variant="ghost" aria-label="Reset view and layers" title="Reset" onClick={reset}><RotateCcw size={17}/><span>Reset</span></Button></div>}</nav>
  <div className="studio-dock">
  <div className="scene-caption"><span className="caption-line"/><span>{state.isolate?(chosen?.name??'SELECTED STRUCTURE'):state.explode>.95?'ANATOMICAL INVENTORY':state.explode>.05?'SEPARATED STRUCTURES':`ADULT HUMAN · ${(atlas?.sex??'MALE').toUpperCase()}`}</span><span className="caption-line"/></div>
  <div className="bottom-dock glass"><Button variant="ghost" className="mobile-only dock-layers" aria-expanded={panel==='layers'} onClick={e=>openPanel('layers',e.currentTarget)} aria-label="Open system layers"><Layers3 size={20}/><span>Systems</span></Button><div className="explode-control"><div className="explode-label"><label id="explode-label">Explode anatomy</label><output>{Math.round(state.explode*100)}<span>%</span></output></div><Slider aria-labelledby="explode-label" min={0} max={100} step={1} value={[state.explode*100]} onValueChange={v=>setState(s=>({...s,explode:(Array.isArray(v)?v[0]:v)/100,view:(Array.isArray(v)?v[0]:v)>80?'front':s.view,rotate:false}))}/><div className="slider-endpoints"><span>Assembled</span><span>Every piece</span></div></div><Button variant="ghost" className="dock-reset" onClick={reset} aria-label="Assemble and reset"><RotateCcw size={18}/><span>Reset</span></Button></div>
  </div>
  <footer className="studio-footer"><span>{state.explode>.8?'Drag to pan':'Drag to orbit'} <b>·</b> Pinch to zoom <b>·</b> Tap to inspect</span><Button variant="ghost" onClick={()=>{rememberOpener();closeOverlays();setDetails(false);setPanel(null);setAbout(true);}}>Source & credits <ArrowUpRight size={12}/></Button></footer>
  </>}
  {progress<100&&!error&&<div className="loading glass" role="status"><Activity size={18}/><div><strong>Preparing the anatomy</strong><span>{progress}% · {chunks.filter(s=>s==='pending').length} chunks pending · Loading {atlas?.parts.length.toLocaleString()??'2,234'} pieces</span>{chunks.map((status,i)=>status==='failed'&&<Button key={i} onClick={()=>retryChunk.current(i)}>Retry chunk {i+1}</Button>)}<div className="loading-track"><i style={{width:`${progress}%`}}/></div></div></div>}
  {error&&<div className="loading glass error" role="alert"><p>{error}</p>{!navigator.onLine&&<p className="offline-hint">You appear to be offline. Reconnect and select “Download for offline” to store the anatomy on this device.</p>}<Button variant="ghost" onClick={()=>location.reload()}>Reload viewer</Button></div>}
  <Sheet open={!learning&&details&&!!chosen} modal={false} disablePointerDismissal onOpenChange={open=>{setDetails(open);if(!open)focusTarget()?.focus();}}><SheetContent finalFocus={()=>learningActive.current||resetClosedDetail.current||document.querySelector('[data-open-panel]')?false:focusTarget()} initialFocus={detailTitle} className={`detail-sheet glass ${state.isolate?'is-isolated':''}`} showCloseButton={true}><div className="detail-header"><div className="detail-accent" style={{background:system?.color}}/><div className="eyebrow">{chosen?.conceptIds.length ? system?.name??'ANATOMY' : 'CLINICAL STUDY ONLY'}</div><SheetTitle ref={detailTitle} tabIndex={-1} className="structure-title">{chosen?.name}</SheetTitle></div>{selectedParts.some(p=>history.present.has(p.id))&&<p role="status">{selectedParts.filter(p=>history.present.has(p.id)).length} selected pieces removed by dissection</p>}{plane.enabled&&<p>Active section: {plane.orientation}</p>}{selectedParts.some(p=>chunks[p.chunk]!=='resident')&&<p role="status">{selectedParts.filter(p=>chunks[p.chunk]==='resident').length} of {selectedParts.length} selected pieces loaded · {selectedParts.filter(p=>chunks[p.chunk]==='failed').length} unavailable</p>}<Tabs value={detailTab} onValueChange={v=>setDetailTab(v as 'anatomy'|'clinical')} className="detail-tabs"><TabsList className="detail-tab-list"><TabsTrigger value="anatomy" disabled={!chosen?.conceptIds.length}>Anatomy</TabsTrigger><TabsTrigger value="clinical">Clinical &amp; Materia Medica</TabsTrigger></TabsList><TabsContent value="anatomy"><div className="detail-scroll" key={`${chosen?.conceptIds.join(', ')}-${state.isolate}`}><SheetDescription className="structure-description">{chosen&&selected?explanation(chosen.name,selected.system):''}</SheetDescription>{chosen&&!EXPLANATIONS[chosen.name.toLowerCase()]&&<span className="context-note">System overview · structure identified from source anatomy</span>}{chosen&&selected&&(()=>{const record=explanationRecord(chosen.name,selected.system);return record?.sources.length?<p className="context-note anatomy-sources" role="note">Sources: {record.sources.map((source,i)=><span key={source.work}>{i>0&&' · '}{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.work}</a>:source.work}</span>)}. {ANATOMY_NOTICE}</p>:null;})()}<div className="structure-meta"><span>Atlas reference<strong>{chosen?.conceptIds.join(', ')}</strong></span><span>Selected pieces<strong>{state.selected.length.toLocaleString()}</strong></span></div>{selectedParts.length>1&&<div className="member-list"><h3>Included structures</h3>{selectedParts.slice(0,50).map(p=><Button variant="ghost" key={p.id} onClick={()=>choosePart(p.id)}><span>{p.name}</span><ChevronRight size={14}/></Button>)}{selectedParts.length>50&&<p>And {selectedParts.length-50} more modeled pieces.</p>}</div>}<a className="source-link" href="https://lifesciencedb.jp/bp3d/" target="_blank" rel="noreferrer">View anatomical source <ArrowUpRight size={14}/></a></div></TabsContent><TabsContent value="clinical"><div className="detail-scroll clinical-scroll"><SheetDescription className="sr-only">Clinical pathology and homeopathic materia medica for the selected organ.</SheetDescription>{chosen && !chosen.conceptIds.length && <p className="disease-note">Clinical study only. No verified 3D target is available for this record in this atlas.</p>}{!entries?studyStatus:<StudyContent><ClinicalPanel key={JSON.stringify([chosen?.name,chosen?.pathology])} organName={chosen?.name} clinical={chosen?.clinical??navigation.forConcept(chosen?.conceptIds[0])} pathology={chosen?.pathology}/></StudyContent>}</div></TabsContent></Tabs><div className="detail-actions"><Button variant="ghost" disabled={!chosen?.conceptIds.length} onClick={e=>openLearning(e.currentTarget)}>Study card</Button><Button className={`primary-action ${state.isolate?'active':''}`} disabled={!selectedParts.some(p=>!history.present.has(p.id))} onClick={()=>setState(s=>({...s,isolate:s.selected.length>0&&!s.isolate,explode:0}))}><Focus size={18}/>{state.isolate?'Show surrounding anatomy':'Isolate structure'}<ChevronRight size={16}/></Button><Button variant="ghost" className="secondary-action" onClick={()=>{setState(s=>({...s,selected:[],isolate:false}));setDetails(false);}}>Clear selection</Button></div></SheetContent></Sheet>
  <Sheet open={!learning&&about} onOpenChange={setAbout}><SheetContent finalFocus={()=>document.querySelector('[data-open-panel]')?false:focusTarget()} className="about-sheet glass"><div className="eyebrow">SOURCE & SCOPE</div><SheetTitle className="structure-title">A body, revealed.</SheetTitle><SheetDescription>Explore the adult male reference anatomy from BodyParts3D.</SheetDescription><div className="about-copy"><label className="graphics-setting">Graphics quality <select value={quality} onChange={e=>setQuality(e.target.value as Quality)}>{qualityModes.map(mode=><option key={mode}>{mode}</option>)}</select></label><p><strong>Male · BodyParts3D</strong><br/>2,234 individual meshes and 3,432 named concepts from an adult male reference anatomy.</p><p>This reference does not contain every human structure or variation. Named concepts can contain multiple pieces; each source mesh is rendered once.</p><p>Colors and system groupings are designed for exploration. The geometry is simplified for the web, and short explanations provide general educational context. This is an anatomical reference, not a diagnostic or surgical tool.</p><HistoricalNotice/><h3>Source</h3><p>BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.</p><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">Dataset license <ArrowUpRight size={14}/></a><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noreferrer">Original geometry & metadata <ArrowUpRight size={14}/></a><a href="https://academic.oup.com/nar/article/37/suppl_1/D782/1000752" target="_blank" rel="noreferrer">Read the source publication <ArrowUpRight size={14}/></a></div></SheetContent></Sheet>
 </main>;
}
