import {useAtlasFullscreen} from './fullscreen';
import {readProfileData,writeProfileData} from './profile-store';
import {useProfile} from './profile-context';
import {verifyNativeResponse} from './native-integrity';
import {readStored,writeStored} from './native-storage';
import {qualityModes,readQuality,type Quality} from './graphics';
import {flushSync} from 'react-dom';
import {registerAtlasTools} from './agent-tools';
import {lazy,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useBackClaim,useBackPreview} from './native-back';
import {Activity,ArrowUpRight,Box,ChevronDown,ChevronRight,ChevronUp,CircleOff,Disc,Focus,GraduationCap,Info,Layers3,ListTree,Maximize,Minimize,Moon,PanelLeftClose,PanelLeftOpen,PanelRightClose,PanelRightOpen,Pause,Pill,Rotate3d,RotateCcw,RotateCw,Scissors,Sparkles,Star,Sun,Tag,UserRound,X} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Slider} from '@/components/ui/slider';
import {Switch} from '@/components/ui/switch';
import {Sheet,SheetContent,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {Combobox,ComboboxInput,ComboboxContent,ComboboxList,ComboboxItem,ComboboxEmpty} from '@/components/ui/combobox';
import {DissectionControls,initialPlane,useDissection} from './dissection';
import AnatomyScene,{type ChunkState} from './scene';
import {nextDetent,sheetLayout,startSheetDrag,useExplorerLayout,type Detent} from './explorer-layout';



import {useNightTheme} from './night-theme';
import {offlineStartup} from './offline-start';
import StudyContent from './study-content';
import useOfflineControl from './offline-control';
import {Shell,type Destination} from './shell';
import {clinicalNavigation,type Inspection} from './clinical-navigation';
import type {OrganClinical} from './bhms-pathology-data';
import {useFavorites,toggleFavorite} from './favorites';
import {HistoricalNotice} from './provenance-badge';
import {LicenceNotices} from './licence-notices';
import {GraphicsDetails} from './graphics-details';
import {QualityQuick} from './quality-quick';
import {EducationalUse,PrivacySummary} from './about-notices';
import {ANATOMY_NOTICE,DEFAULT_VISIBLE,SYSTEMS,EXPLANATIONS,explanation,explanationRecord,type Atlas,type Concept,type SceneState,type SystemId,type View} from './anatomy';
const Learning=lazy(()=>import('./learning'));
const ClinicalPanel=lazy(()=>import('./clinical-panel'));
const RepertoryMatcher=lazy(()=>import('./repertory'));
const RemedyIndex=lazy(()=>import('./remedy-index'));
const initial:SceneState={explode:0,visible:DEFAULT_VISIBLE,selected:[],isolate:false,view:'three-quarter',rotate:false,reset:0,hidePlatform:false};
const MODEL_URL=import.meta.env.VITE_ATLAS_URL || '/models/atlas.json';
// The verified release catalogue is immutable for the life of the document. Keeping the parsed
// object lets a profile remount of Home skip the refetch and parse, and lets the viewer claim
// the GPU resources it parked for this same catalogue object (see scene.tsx).
let catalogue:Atlas|null=null;
export default function Home({onManageProfile}:{onManageProfile:()=>void}){
 const profile=useProfile();
 const [quality,setQuality]=useState<Quality>(readQuality);
 const [qualityOpen,setQualityOpen]=useState(false);
 useEffect(()=>{try{writeStored('atlas-quality',quality);}catch{/* Storage can be unavailable in a WebView. */}},[quality]);
 const [chunks,setChunks]=useState<ChunkState[]>([]);
 const retryChunk=useRef<(index:number)=>void>(()=>{});
 const failedChunks=chunks.flatMap((status,i)=>status==='failed'?[i]:[]);
 const loadStopped=failedChunks.length>0&&!chunks.includes('pending');
 const [history,dispatch]=useDissection();
 const [plane,setPlane]=useState(initialPlane);
 const [labels,setLabels]=useState(()=>{try{return readStored('atlas-labels')==='true';}catch{return false;}});
 useEffect(()=>{try{writeStored('atlas-labels',String(labels));}catch{}},[labels]);
 const [remedyMode,setRemedyMode]=useState<'index'|'compare'>('index');
 const [menu,setMenu]=useState(false),[viewsOpen,setViewsOpen]=useState(false);
 const [section,setSection]=useState<Exclude<Destination,'Study'>>('Explore');
 const [audio,setAudio]=useState(false);
 const mayLeaveStudy=useRef<(()=>boolean)|null>(null);
 const [learning,setLearning]=useState(false);
 const [assessing,setAssessing]=useState(false);
 const [studyTarget,setStudyTarget]=useState<string[]|null>(null);
 const [startWithCard,setStartWithCard]=useState(false);
 const learningActive=useRef(false),learningOpener=useRef<HTMLElement|null>(null);
 const openLearning=(trigger:HTMLElement,startWithCard=false)=>{setStartWithCard(startWithCard);learningOpener.current=trigger;learningActive.current=true;setLearning(true);closeOverlays();};
 const closeLearning=()=>{learningActive.current=false;setStudyTarget(null);setLearning(false);closeOverlays();requestAnimationFrame(()=>{if(learningOpener.current?.isConnected)learningOpener.current.focus();else (detailTitle.current??document.querySelector<HTMLElement>('.layer-presets button'))?.focus();});};
 const detailTitle=useRef<HTMLHeadingElement>(null);
 const [atlas,setAtlas]=useState<Atlas|null>(()=>catalogue),[state,setState]=useState(initial),[progress,setProgress]=useState(0),[error,setError]=useState(''),[panel,setPanel]=useState<'layers'|'search'|'diseases'|'repertory'|'remedies'|'favorites'|'dissection'|null>(null),[detailTab,setDetailTab]=useState<'anatomy'|'clinical'>('anatomy'),[details,setDetails]=useState(false),[about,setAbout]=useState(false),[query,setQuery]=useState(''),[chosen,setChosen]=useState<Inspection|null>(null);
 const {layout,roomy}=useExplorerLayout(),sheetMode=sheetLayout(layout),sideMode=!sheetMode;
 const studio=useRef<HTMLElement>(null);
 const fullscreen=useAtlasFullscreen();
 const [originalColours,setOriginalColours]=useState(()=>readProfileData(profile.id,'atlas-isolation-colours')==='original');
 const toggleColours=(checked:boolean)=>{
  setOriginalColours(checked);
  writeProfileData(profile.id,'atlas-isolation-colours',checked?'original':'tint');
 };
 // Set when the user opens the systems panel while the inspector would otherwise fold it.
 const [systemsPinned,setSystemsPinned]=useState(false);
 const [systemsCollapsed,setSystemsCollapsed]=useState(()=>{try{return readStored('atlas-systems-collapsed')==='true';}catch{return false;}});
 useEffect(()=>{try{writeStored('atlas-systems-collapsed',String(systemsCollapsed));}catch{}},[systemsCollapsed]);
 const [inspectorCollapsed,setInspectorCollapsed]=useState(false);
 const [detent,setDetent]=useState<Detent>('peek');
 useEffect(()=>{if(catalogue)return;const abort=new AbortController();setProgress(0);setError('');setAtlas(null);setChosen(null);setDetails(false);setState({...initial,visible:DEFAULT_VISIBLE});
  offlineStartup.then(()=>fetch(MODEL_URL,{signal:abort.signal})).then(async r=>{if(!r.ok)throw new Error('The anatomy catalogue could not be loaded.');await verifyNativeResponse(MODEL_URL,r);return r.json();}).then(data=>{catalogue=data as Atlas;setAtlas(catalogue);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>abort.abort();},[]);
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
  clinicalOrigin.current=null;
  resetClosedDetail.current=false;
  setChosen(target);
  setState(s=>({...s,selected:target.elements,isolate:false,rotate:false}));
  setDetailTab(tab);
  setDetails(true);
  setInspectorCollapsed(false);setSystemsPinned(false);
  // Clinical records are read, so they open taller: full on phones, half on tablets.
  setDetent(tab==='clinical'?(layout==='phone'?'full':'half'):'peek');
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
 const reset=()=>{clinicalOrigin.current=null;resetClosedDetail.current=true;setSection('Explore');setState(s=>({...initial,hidePlatform:s.hidePlatform,visible:DEFAULT_VISIBLE,reset:s.reset+1}));setChosen(null);setDetails(false);setAbout(false);setPanel(null);closeOverlays();};
 const opener=useRef<HTMLElement|null>(null);
 const rememberOpener=(active:Element|null=document.activeElement)=>{
  opener.current=active?.closest('.tools-menu')?document.querySelector('.menu-trigger'):
   active instanceof HTMLElement && active!==document.body?active:null;
 };
 const focusTarget=()=>opener.current?.isConnected && opener.current.getClientRects().length
  ?opener.current:Array.from(document.querySelectorAll<HTMLElement>('[aria-label="Search anatomy"]')).find(el=>el.getClientRects().length);
 const sectionPanel=section==='Clinical'?'diseases':section==='Materia Medica'?'remedies':null;
 // Set while a drawer opened from the clinical tab's links is showing: closing it reopens that tab.
 const clinicalOrigin=useRef<Exclude<Destination,'Study'>|null>(null);
 const closePanel=()=>{
  if(clinicalOrigin.current){
   // Close, Escape and Back all return to the inspector the drawer was opened from.
   setSection(clinicalOrigin.current);clinicalOrigin.current=null;
   setPanel(null);setDetailTab('clinical');setDetails(true);
   return;
  }
  // Closing the destination's own index returns to Explore, so no tab stays selected without its panel.
  if(panel===sectionPanel){setPanel(null);setSection('Explore');}else setPanel(sectionPanel);
  focusTarget()?.focus();
 };
 const leaveStudy=()=>{
  if(mayLeaveStudy.current && !mayLeaveStudy.current())return false;
  learningActive.current=false;setStudyTarget(null);setLearning(false);
  return true;
 };
 const openPanel=(next:NonNullable<typeof panel>,trigger:Element|null,toggle=true)=>{
  const fromStudy=learningActive.current;
  if(fromStudy){
   if(assessing||!leaveStudy())return;
   setSection('Explore');
  }
  clinicalOrigin.current=null;rememberOpener(trigger);setDetails(false);closeOverlays();setPanel(p=>toggle&&!fromStudy&&p===next?sectionPanel:next);
 };
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   if(fullscreen.active||assessing||event.key!=='/'||event.ctrlKey||event.metaKey||event.altKey||
     document.querySelector('[aria-modal=true]')||
     (event.target instanceof HTMLElement&&event.target.closest('input,textarea,[contenteditable=true]')))return;
   event.preventDefault();
   openPanel('search',document.activeElement,false);
  };
  window.addEventListener('keydown',key);
  return ()=>window.removeEventListener('keydown',key);
 },[fullscreen.active,assessing,sectionPanel]);
 useEffect(()=>{
  if(!panel)return;
  if(panel!=='search')document.querySelector<HTMLElement>('[data-open-panel] .panel-heading button')?.focus();
 },[panel]);
 const navigate=(next:Destination,trigger:HTMLButtonElement)=>{
  clinicalOrigin.current=null;
  if(next==='Study'){
   if(!learning)openLearning(trigger);
   return;
  }
  if(learning&&!leaveStudy())return;
  rememberOpener(trigger);closeOverlays();setAbout(false);setDetails(false);
  setSection(next);
  setPanel(next==='Clinical'?'diseases':next==='Materia Medica'?'remedies':null);setRemedyMode('index');
 };
 const closeOverlays=()=>{setMenu(false);setAudio(false);setViewsOpen(false);};
 // Browser-driven fullscreen exits bypass the exit button.
 useEffect(()=>{if(!fullscreen.active)setViewsOpen(false);},[fullscreen.active]);
 useEffect(()=>{
  const dismiss=(event:Event)=>{
   if(event.defaultPrevented)return;
   if(about){setAbout(false);}
   else if(audio){setAudio(false);}
   else if(menu){setMenu(false);document.querySelector<HTMLElement>('.menu-trigger')?.focus();}
   else if(qualityOpen){setQualityOpen(false);document.querySelector<HTMLElement>('.quality-quick')?.focus();}
   else if(viewsOpen){setViewsOpen(false);document.querySelector<HTMLElement>('.views-toggle')?.focus();}
   else if(learningActive.current){
    if(!mayLeaveStudy.current||mayLeaveStudy.current())closeLearning();
   }
   else if(fullscreen.active){fullscreen.exit();}
   else if(details){setDetails(false);setPanel(sectionPanel);focusTarget()?.focus();}
   else if(panel){closePanel();}
   else if(section!=='Explore'){setSection('Explore');document.querySelector<HTMLElement>('.shell-nav button')?.focus();}
   else return;
   event.preventDefault();
  };
  const escape=(event:KeyboardEvent)=>{
   // Dialogs and the combobox own their keyboard dismissal and focus restoration.
   if(event.key!=='Escape'||about||(details&&!fullscreen.active&&!learningActive.current)||document.querySelector('[aria-modal=true]'))return;
   if(fullscreen.active||menu||audio||viewsOpen||(!learningActive.current&&panel)) dismiss(event);
  };
  document.addEventListener('atlas-back',dismiss);
  window.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('atlas-back',dismiss);window.removeEventListener('keydown',escape);};
 },[about,menu,qualityOpen,audio,viewsOpen,panel,details,section,fullscreen.active]);
 // Android predictive Back: claim it while the dismissal chain above has something to do,
 // and name the surface it will close so that surface can follow the gesture.
 useBackClaim('studio',!!(about||audio||menu||qualityOpen||viewsOpen||learning||fullscreen.active||details||panel||section!=='Explore'));
 const backState=useRef({about,audio,menu,qualityOpen,viewsOpen,learning,fullscreen:fullscreen.active,details,panel});
 backState.current={about,audio,menu,qualityOpen,viewsOpen,learning,fullscreen:fullscreen.active,details,panel};
 useBackPreview('studio',0,useCallback(()=>{
  const s=backState.current,q=(selector:string)=>document.querySelector<HTMLElement>(selector);
  if(s.about)return q('.about-sheet');
  if(s.audio)return q('.ambient-widget');
  if(s.menu)return q('.tools-menu');
  if(s.qualityOpen)return null;
  if(s.viewsOpen)return q('.views-popover');
  // The examination asks before pausing and full screen restores the shell: no preview.
  if(s.learning||s.fullscreen)return null;
  if(s.details)return q('.detail-sheet');
  if(s.panel)return q('[data-open-panel]');
  return null;
 },[]));
 const favorites=useFavorites(profile.id);
 const theme=useNightTheme();
 const offlineControl=useOfflineControl();
 const platformLabel=state.hidePlatform?'Show standing platform':'Hide standing platform';
 const themeLabel=theme.night?'Switch to day theme':'Switch to night-study theme';
 const tools=<>
  {import.meta.env.PROD&&offlineControl}
  <Button variant="ghost" className="core-tool" title={themeLabel} aria-label={themeLabel} onClick={theme.toggle}>{theme.night?<Sun/>:<Moon/>}<span>Theme</span></Button>
  <Button variant="ghost" className="core-tool" title="Local profiles" aria-label="Manage local profiles" onClick={()=>{onManageProfile();closeOverlays();}}><UserRound/><span>{profile.displayName||'Guest profile'}</span></Button>
  {!learning&&<>
  <Button variant="ghost" title="Repertory matcher" aria-label="Repertory matcher" onClick={e=>openPanel('repertory',e.currentTarget)}><Sparkles/><span>Repertory</span></Button>
  <Button variant="ghost" title={`Exam favorites (${favorites.length})`} aria-label="Exam favorites" onClick={e=>openPanel('favorites',e.currentTarget)}><Star/><span>Favorites ({favorites.length})</span>{favorites.length>0&&<i className="tool-count" aria-hidden="true">{favorites.length}</i>}</Button>
  <Button variant="ghost" title={platformLabel} aria-label={platformLabel} onClick={()=>{setState(s=>({...s,hidePlatform:!s.hidePlatform}));setMenu(false);}}>{state.hidePlatform?<Disc/>:<CircleOff/>}<span>{platformLabel}</span></Button>
  <Button variant="ghost" title="About this atlas" aria-label="About this atlas" onClick={()=>{rememberOpener();closeOverlays();setAbout(true);}}><Info/><span>About this atlas</span></Button>
  </>}
 </>;
 const openClinicalPanel=(next:'diseases'|'remedies'|'repertory'|'favorites',trigger:HTMLElement)=>{
  const destination=next==='remedies'||next==='repertory'?'Materia Medica':'Clinical';
  rememberOpener(trigger);setDetails(false);closeOverlays();clinicalOrigin.current=section;setSection(destination);setPanel(next);setRemedyMode(next==='remedies'?'compare':'index');
 };
 const clinicalLinks=<nav className="clinical-links" aria-label="Clinical study tools">
  {/* Names start with "Open" so they stay distinct from the toolbar's own Repertory matcher and Exam favorites buttons. */}
  <Button variant="ghost" aria-label="Open disease index" onClick={e=>openClinicalPanel('diseases',e.currentTarget)}><ListTree size={14} aria-hidden="true"/>Disease index</Button>
  <Button variant="ghost" aria-label="Open remedy comparison" onClick={e=>openClinicalPanel('remedies',e.currentTarget)}><Pill size={14} aria-hidden="true"/>Compare remedies</Button>
  <Button variant="ghost" aria-label="Open repertory matcher" onClick={e=>openClinicalPanel('repertory',e.currentTarget)}><Sparkles size={14} aria-hidden="true"/>Repertory matcher</Button>
  <Button variant="ghost" aria-label={`Open exam favorites (${favorites.length})`} onClick={e=>openClinicalPanel('favorites',e.currentTarget)}><Star size={14} aria-hidden="true"/>Exam favorites<span className="small-number" aria-hidden="true">{favorites.length}</span></Button>
 </nav>;
 // Search and the clinical drawers suspend the isolation chip; closing them restores it unchanged.
 const drawerOpen=panel==='search'||panel==='diseases'||panel==='remedies'||panel==='repertory'||panel==='favorites';
 const inspectorOpen=!fullscreen.active&&!learning&&details&&!!chosen;
 const inspectorState=!inspectorOpen?'none':sheetMode?detent:inspectorCollapsed?'collapsed':'open';
 // Desktop and tablet keep the systems panel as a rail while a narrow stage also shows the inspector.
 const systemsFolded=systemsCollapsed||(inspectorOpen&&!systemsPinned&&(layout==='tablet'||(layout==='desktop'&&!roomy)));
 const systemsState=layout==='desktop'||layout==='tablet'?(systemsFolded?'collapsed':'open'):'sheet';
 const compactControls=layout==='phone'||layout==='landscape';
 const viewNames:Record<View,string>={'three-quarter':'¾ view',front:'Front',side:'Side',back:'Back'};
 const isolateLabel=state.isolate?'Show surrounding anatomy':'Isolate structure';
 const views=(['three-quarter','front','side','back'] as View[]).map((v,i)=><Button variant="ghost" key={v} className={state.view===v?'active':''} aria-pressed={state.view===v} disabled={state.explode>.8&&v!=='front'} onClick={()=>{setState(s=>({...s,view:v,reset:s.reset+1,rotate:false}));if(!compactControls)setViewsOpen(false);}} title={`${v} view`} aria-label={`${v} view`}>{['¾','Front','Side','Back'][i]}</Button>);
 const rotateButton=<Button variant="ghost" disabled={state.explode>=.4} aria-label={state.rotate?'Pause rotation':'Rotate body'} title={state.rotate?'Pause rotation':'Auto rotate'} aria-pressed={state.rotate} className={`toolbar-icon ${state.rotate?'active':''}`} onClick={()=>setState(s=>({...s,rotate:!s.rotate}))}>{state.rotate?<Pause size={17}/>:<RotateCw size={17}/>}<span className="compact-text">Spin</span></Button>;
 const labelsButton=<Button variant="ghost" className={`toolbar-text ${labels?'active':''}`} aria-pressed={labels} aria-label="Structure labels" title="Structure labels" onClick={()=>setLabels(v=>!v)}><Tag size={17}/><span>Labels</span></Button>;
 const explodeControl=<div className="explode-control"><div className="explode-label"><label id="explode-label">Explode<span className="sr-only"> anatomy</span></label><output>{Math.round(state.explode*100)}<span>%</span></output></div><Slider aria-labelledby="explode-label" min={0} max={100} step={1} value={[state.explode*100]} onValueChange={v=>setState(s=>({...s,explode:(Array.isArray(v)?v[0]:v)/100,view:(Array.isArray(v)?v[0]:v)>80?'front':s.view,rotate:false}))}/><div className="slider-endpoints"><span>Assembled</span><span>Every piece</span></div></div>;
 const dissectionButton=!fullscreen.active&&<Button variant="ghost" className="toolbar-text" aria-label="Dissection tools" title="Labels and dissection" aria-expanded={panel==='dissection'} onClick={e=>openPanel('dissection',e.currentTarget)}><Scissors size={17}/><span>Dissect</span></Button>;
 const resetButton=<Button variant="ghost" className="dock-reset toolbar-icon" onClick={reset} aria-label="Assemble and reset" title="Assemble and reset"><RotateCcw size={17}/><span className="compact-text">Reset</span></Button>;
 const fullscreenButton=<Button variant="ghost" className="toolbar-icon" aria-label="Full screen" title="Full screen" onClick={()=>{
  closeOverlays();fullscreen.enter();
 }}><Maximize size={18}/></Button>;
 return <main className="studio" data-fullscreen={fullscreen.active||undefined}
   data-dimmed={fullscreen.active&&fullscreen.dimmed||undefined}
   onPointerMove={fullscreen.active?fullscreen.wake:undefined} onPointerDown={fullscreen.active?fullscreen.wake:undefined} ref={studio} data-layout={layout} data-systems={systemsState} data-inspector={inspectorState}>
  <div className="safe-area-probe" aria-hidden="true"/>
  {fullscreen.active&&<Button ref={fullscreen.exitButton} variant="ghost" className="fullscreen-exit glass" aria-label="Exit full screen" title="Exit full screen (Escape)" onClick={()=>{closeOverlays();fullscreen.exit();}}><Minimize size={18}/></Button>}
  {!learning&&!drawerOpen&&state.isolate&&chosen&&<div className="isolation-tools glass">
   <Button variant="ghost" title={`Show surrounding anatomy: ${chosen.name}`} aria-label="Remove isolation" aria-describedby="isolation-name" onClick={()=>setState(s=>({...s,isolate:false}))}>
    <span id="isolation-name">Isolated: {chosen.name}</span><X size={16}/>
   </Button>
   <label><span>{originalColours?'Original colours':'Selection tint'}</span>
    <Switch aria-label="Original colours" checked={originalColours} onCheckedChange={toggleColours}/>
   </label>
  </div>}
  {atlas&&<AnatomyScene atlas={atlas} state={{...state,quality,tintFactor:state.isolate&&originalColours&&!learning?0:.75,...(studyTarget?{selected:studyTarget,isolate:true,explode:0,rotate:false,view:'front' as const}:{}),learning,removed:history.present,plane,annotation:labels&&!learning?chosen?.name:undefined,conceptKey:chosen?.conceptIds.join(','),overlay:fullscreen.active?null:panel,inspectorOpen:learning?!!studyTarget:inspectorOpen}} onSelect={learning?()=>{}:choosePart} onChunks={(states,retry)=>{setChunks(states);retryChunk.current=retry;setProgress(Math.round(100*states.filter(s=>s==='resident').length/states.length));}} onError={setError}/>}
  {learning&&atlas&&<StudyContent><Learning atlas={atlas} parts={parts} chunks={error?[]:chunks} visible={state.visible} removed={history.present} isolated={state.isolate?state.selected:null} clipped={plane.enabled} startWithCard={startWithCard} initialId={chosen?.meshId??chosen?.conceptIds[0]} onTarget={setStudyTarget} onAssessmentChange={setAssessing} close={closeLearning} mayLeave={mayLeaveStudy}/></StudyContent>}
  <Shell destination={learning?'Study':section} navigate={navigate} name={profile.displayName??''} canStudy={!!atlas}
    search={trigger=>openPanel('search',trigger)} searching={!learning&&panel==='search'} searchDisabled={assessing} menu={menu}
    toggleMenu={()=>{setMenu(!menu);setAudio(false);setViewsOpen(false);}} audio={audio}
    toggleAudio={open=>{setAudio(open);setMenu(false);setViewsOpen(false);}} tools={tools} navLast={layout==='phone'}/>
  {!learning&&<><div className="vignette"/>
  <section data-open-panel={panel==='layers'?true:undefined} data-collapsed={systemsState==='collapsed'||undefined} className={`layers-panel glass ${panel==='layers'?'mobile-open':''}`} aria-label="Anatomical layers">
   <div className="panel-heading">{systemsState!=='sheet'&&<Button variant="ghost" className="icon-button panel-collapse" aria-controls="systems-body" aria-expanded={systemsState==='open'} aria-label={systemsState==='open'?'Collapse systems panel':'Show systems panel'} title={systemsState==='open'?'Collapse systems panel':'Show systems panel'} onClick={()=>{if(systemsState==='open'){setSystemsCollapsed(true);setSystemsPinned(false);}else{setSystemsCollapsed(false);if(inspectorOpen&&(layout==='tablet'||!roomy)){setSystemsPinned(true);if(layout==='tablet')setDetent('peek');else setInspectorCollapsed(true);}}}}>{systemsState==='open'?<PanelLeftClose size={18}/>:<PanelLeftOpen size={18}/>}</Button>}<span>Systems</span><Button variant="ghost" aria-label="Labels and dissection" title="Labels and dissection" onClick={e=>openPanel('dissection',e.currentTarget)}>{plane.enabled?plane.orientation:'Dissection'}</Button><Button variant="ghost" className="mobile-only icon-button" onClick={closePanel} aria-label="Close systems"><X size={18}/></Button><Badge variant="secondary" className="desktop-only small-number">{activeSystems.length}</Badge></div>
   <div className="systems-body" id="systems-body" hidden={systemsState==='collapsed'}>
   <div className="layer-presets"><Button variant="ghost" disabled={!atlas} onClick={e=>openLearning(e.currentTarget)}>Study &amp; Spotter</Button><Button variant="ghost" aria-pressed={activeSystems.every(x=>state.visible.includes(x.id))} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:activeSystems.map(x=>x.id),reset:s.reset+1}))}>All</Button><Button variant="ghost" aria-pressed={state.visible.length===1&&state.visible[0]==='skeletal'} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:['skeletal'],reset:s.reset+1}))}>Skeleton</Button><Button variant="ghost" aria-pressed={state.visible.length===organPreset.length&&organPreset.every(id=>state.visible.includes(id))} onClick={()=>setState(s=>({...s,selected:[],isolate:false,visible:[...organPreset],reset:s.reset+1}))}>Organs</Button></div>
   <div className="system-list">{activeSystems.map(s=><div className={`system-row ${state.visible.includes(s.id)?'enabled':''}`} key={s.id}><Button variant="ghost" className="system-name" title={`Show only ${s.name.toLowerCase()}`} onClick={()=>setState(v=>({...v,visible:[s.id],isolate:false,selected:[],reset:v.reset+1}))}><span className="system-dot" style={{background:s.color}}/>{s.name}<span className="system-count">{counts[s.id]}</span></Button><Switch checked={state.visible.includes(s.id)} onCheckedChange={()=>toggle(s.id)} aria-label={`Show ${s.name.toLowerCase()}`} /></div>)}</div>
   <div className="panel-foot"><span>{visibleCount.toLocaleString()} {plane.enabled?'pieces before section':'pieces visible'}</span><Button variant="ghost" onClick={()=>setState(s=>({...s,visible:[],selected:[],isolate:false}))}>Hide all</Button></div>
   </div>
  </section>
  {panel==='dissection'&&<section data-open-panel className="disease-panel glass" aria-label="Labels and dissection"><div className="panel-heading"><span>Labels &amp; dissection</span><Button variant="ghost" className="icon-button" aria-label="Close dissection" onClick={closePanel}><X size={18}/></Button></div><DissectionControls history={history} dispatch={dispatch} parts={parts} selected={state.selected} labels={labels} setLabels={setLabels} plane={plane} setPlane={setPlane}/></section>}
  {panel==='search'&&<section data-open-panel className="search-panel glass" aria-label="Find anatomy"><div className="panel-heading"><span>Find a structure</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close search"><X size={18}/></Button></div><Combobox<Concept> items={results} value={null} onValueChange={value=>{if(value)choose(value);}} inputValue={query} onInputValueChange={setQuery} itemToStringLabel={c=>c.name} filter={null} open onOpenChange={open=>{if(!open)closePanel();}}><ComboboxInput autoFocus placeholder="Heart, femur, cranial nerve…" aria-label="Search named anatomical structures" showTrigger={false}/><ComboboxContent className="anatomy-search-results"><ComboboxEmpty>No structures match your search.</ComboboxEmpty><ComboboxList>{(c:Concept)=><ComboboxItem key={c.id} value={c}><span className="search-result-name">{c.name}</span><span className="small-number">{c.elements.length} {c.elements.length===1?'piece':'pieces'}</span></ComboboxItem>}</ComboboxList></ComboboxContent></Combobox><p className="search-note">{query?'Showing up to 80 matches. Refine your search to find smaller structures.':'Start with a major organ, or search every named structure.'}</p></section>}
  {panel==='remedies'&&<section data-open-panel data-drawer="remedies" className="repertory-panel-wrap clinical-drawer glass" aria-label="Remedy index"><div className="panel-heading"><Pill size={18} aria-hidden="true"/><span>Remedy Index</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close remedy index"><X size={18}/></Button></div><StudyContent><RemedyIndex initialMode={remedyMode}/></StudyContent></section>}
  {panel==='repertory'&&<section data-open-panel data-drawer="repertory" className="repertory-panel-wrap clinical-drawer glass" aria-label="Repertory matcher"><div className="panel-heading"><Sparkles size={18} aria-hidden="true"/><span>Repertory Matcher</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close repertory matcher"><X size={18}/></Button></div><StudyContent><RepertoryMatcher/></StudyContent></section>}
  {panel==='favorites'&&<section data-open-panel data-drawer="favorites" className="disease-panel clinical-drawer glass" aria-label="Exam favorites"><div className="panel-heading"><Star size={18} aria-hidden="true"/><span>Exam Favorites</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close exam favorites"><X size={18}/></Button></div><p className="disease-note">Your starred organs and pathologies, saved on this device for viva revision.</p>{!entries&&studyStatus}{favorites.length===0?<p className="favorites-empty">Nothing starred yet — tap the ☆ next to any pathology or organ in the Clinical tab.</p>:<div className="disease-list">{favorites.map(f=><div className="disease-group fav-row" key={f.key}><Button variant="ghost" disabled={!entries} onClick={()=>openFavorite(f.organ,f.pathology)}><Star size={13} fill="currentColor"/><span>{f.pathology??f.organ}</span><span className="small-number">{f.pathology?f.organ:''}</span></Button><Button variant="ghost" className="icon-button" aria-label={`Remove ${f.pathology??f.organ} from favorites`} onClick={()=>toggleFavorite({key:f.key,organ:f.organ,pathology:f.pathology},profile.id)}><X size={14}/></Button></div>)}</div>}</section>}
  {panel==='diseases'&&<section data-open-panel data-drawer="diseases" className="disease-panel clinical-drawer glass" aria-label="Browse diseases"><div className="panel-heading"><ListTree size={18} aria-hidden="true"/><span>Disease Index</span><Button variant="ghost" className="icon-button" onClick={closePanel} aria-label="Close disease index"><X size={18}/></Button></div><p className="disease-note">Every pathology in the clinical companion — jump straight to its materia medica.</p><div className="disease-list">{!entries&&studyStatus}{entries?.map(entry=><div className="disease-group" key={entry.organ}><h3>{entry.organ}</h3>{entry.pathologies.map(p=><Button variant="ghost" key={p.name} onClick={()=>chooseDisease(entry,p.name)}><span>{p.name}</span><span className="small-number rx-count">{p.remedies.length} rx</span></Button>)}</div>)}</div></section>}
  <div className="scene-caption"><span className="caption-line"/><span>{state.isolate?(chosen?.name??'SELECTED STRUCTURE'):state.explode>.95?'ANATOMICAL INVENTORY':state.explode>.05?'SEPARATED STRUCTURES':`ADULT HUMAN · ${(atlas?.sex??'MALE').toUpperCase()}`}</span><span className="caption-line"/></div>
  <div className="studio-dock">
  {compactControls?<div className="bottom-dock explorer-stack" role="toolbar" aria-label="Model controls" aria-orientation="vertical">
   <Button variant="ghost" className="dock-layers toolbar-icon" aria-expanded={panel==='layers'} onClick={e=>openPanel('layers',e.currentTarget)} aria-label="Open system layers" title="Systems"><Layers3 size={18}/></Button>
   {labelsButton}
   <nav className={`view-controls ${viewsOpen?'open':''}`} aria-label="Camera controls"><Button variant="ghost" className="views-toggle toolbar-icon" aria-expanded={viewsOpen} aria-label={viewsOpen?'Hide camera views':'Show camera views'} title="Camera views and explode" onClick={()=>setViewsOpen(v=>!v)}>{viewsOpen?<X size={18}/>:<Rotate3d size={18}/>}</Button>{viewsOpen&&<div className="views-popover glass"><div className="views-row">{views}</div><div className="views-row">{rotateButton}{dissectionButton}</div>{explodeControl}</div>}</nav>
   {resetButton}{!fullscreen.active&&fullscreenButton}
  </div>:<div className="bottom-dock explorer-toolbar" role="toolbar" aria-label="Model controls">
   <nav className={`view-controls ${viewsOpen?'open':''}`} aria-label="Camera controls"><Button variant="ghost" className="views-toggle toolbar-text" aria-expanded={viewsOpen} aria-label={viewsOpen?'Hide camera views':'Show camera views'} title="Camera views" onClick={()=>setViewsOpen(v=>!v)}><Box size={17}/><span>{viewNames[state.view]}</span><ChevronDown size={14}/></Button>{viewsOpen&&<div className="views-popover glass">{views}</div>}</nav>
   <i className="toolbar-separator"/>
   {rotateButton}{labelsButton}
   {dissectionButton}
   <i className="toolbar-separator"/>
   {explodeControl}
   <i className="toolbar-separator"/>
   {resetButton}{!fullscreen.active&&fullscreenButton}
  </div>}
  </div>
  <footer className="studio-footer"><QualityQuick value={quality} onChange={setQuality} open={qualityOpen} onOpenChange={setQualityOpen}/>{!fullscreen.active&&<span className="stage-hint">{state.explode>.8?'Drag to pan':'Drag to orbit'} <b>·</b> Pinch to zoom <b>·</b> Tap to inspect</span>}<p className="model-credit"><span className="credit-text"><span className="credit-long">Model: </span>BodyParts3D, CC BY 4.0</span><b>·</b><Button variant="ghost" aria-label="Source & credits" onClick={()=>{rememberOpener();closeOverlays();if(!fullscreen.active){setDetails(false);setPanel(null);}setAbout(true);}}><span className="credit-long">Source &amp; credits</span><span className="credit-short">Credits</span> <ArrowUpRight size={12}/></Button></p></footer>
  </>}
  {progress<100&&!error&&<div className="loading glass" role="status"><Activity size={18}/><div><strong>{loadStopped?'Some anatomy did not load':'Preparing the anatomy'}</strong><span>{loadStopped?`${progress}% loaded · Check your connection, then retry.`:`${progress}% · ${chunks.filter(s=>s==='pending').length} chunks pending · Loading ${atlas?.parts.length.toLocaleString()??'2,234'} pieces`}</span>{failedChunks.length>0&&<Button onClick={()=>failedChunks.forEach(i=>retryChunk.current(i))}>{failedChunks.length===1?`Retry chunk ${failedChunks[0]+1}`:'Retry missing anatomy'}</Button>}<div className="loading-track"><i style={{width:`${progress}%`}}/></div></div></div>}
  {error&&<div className="loading glass error" role="alert"><p>{error}</p>{!navigator.onLine&&<p className="offline-hint">You appear to be offline. Reconnect and select “Download for offline” to store the anatomy on this device.</p>}<Button variant="ghost" onClick={()=>location.reload()}>Reload viewer</Button></div>}
  <Sheet open={inspectorOpen} modal={false} disablePointerDismissal onOpenChange={open=>{setDetails(open);if(!open){if(!panel)setSection('Explore');focusTarget()?.focus();}}}><SheetContent finalFocus={()=>learningActive.current||resetClosedDetail.current||document.querySelector('[data-open-panel]')?false:focusTarget()} initialFocus={()=>fullscreen.restoringFocus.current?false:detailTitle.current} container={studio} data-detent={sheetMode?detent:undefined} data-collapsed={sideMode&&inspectorCollapsed||undefined} className={`detail-sheet inspector glass ${state.isolate?'is-isolated':''}`} showCloseButton={true}>{sheetMode&&<div className="sheet-grabber" aria-hidden="true" onPointerDown={e=>startSheetDrag(e,setDetent)}/>}<div className="detail-header" onPointerDown={sheetMode?e=>startSheetDrag(e,setDetent):undefined}><div className="eyebrow"><span className="detail-accent" style={{background:system?.color}}/>{chosen?.conceptIds.length ? system?.name??'ANATOMY' : 'CLINICAL STUDY ONLY'}</div><SheetTitle ref={detailTitle} tabIndex={-1} className="structure-title">{chosen?.name}</SheetTitle><p className="detail-meta">{chosen?.conceptIds.length?`${state.selected.length.toLocaleString()} ${state.selected.length===1?'piece':'pieces'}`:'No 3D target'}</p><div className="detail-actions"><Button className={`primary-action ${state.isolate?'active':''}`} aria-label={isolateLabel} title={isolateLabel} disabled={!selectedParts.some(p=>!history.present.has(p.id))} onClick={()=>setState(s=>({...s,isolate:s.selected.length>0&&!s.isolate,explode:0}))}><Focus size={17}/><span>{state.isolate?'Show surrounding':'Isolate'}</span></Button><Button variant="ghost" className="study-card-action" disabled={!chosen?.conceptIds.length} onClick={e=>openLearning(e.currentTarget,true)}><GraduationCap size={17}/>Study card</Button><Button variant="ghost" className="secondary-action" onClick={()=>{setState(s=>({...s,selected:[],isolate:false}));setDetails(false);}}>Clear selection</Button></div>{sheetMode?<Button variant="ghost" className="inspector-toggle icon-button" aria-label={detent==='full'?'Collapse details':'Expand details'} title={detent==='full'?'Collapse details':'Expand details'} aria-keyshortcuts="ArrowUp ArrowDown" onClick={()=>setDetent(d=>d==='full'?'peek':nextDetent(d,1))} onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();setDetent(d=>nextDetent(d,e.key==='ArrowUp'?1:-1));}}}>{detent==='full'?<ChevronDown size={18}/>:<ChevronUp size={18}/>}</Button>:<Button variant="ghost" className="inspector-toggle icon-button" aria-expanded={!inspectorCollapsed} aria-label={inspectorCollapsed?'Show inspector':'Collapse inspector'} title={inspectorCollapsed?'Show inspector':'Collapse inspector'} onClick={()=>setInspectorCollapsed(c=>!c)}>{inspectorCollapsed?<PanelRightOpen size={18}/>:<PanelRightClose size={18}/>}</Button>}</div><div className="detail-body" inert={(sheetMode&&detent==='peek')||(sideMode&&inspectorCollapsed)}>{selectedParts.some(p=>history.present.has(p.id))&&<p role="status">{selectedParts.filter(p=>history.present.has(p.id)).length} selected pieces removed by dissection</p>}{plane.enabled&&<p>Active section: {plane.orientation}</p>}{selectedParts.some(p=>chunks[p.chunk]!=='resident')&&<p role="status">{selectedParts.filter(p=>chunks[p.chunk]==='resident').length} of {selectedParts.length} selected pieces loaded · {selectedParts.filter(p=>chunks[p.chunk]==='failed').length} unavailable</p>}<Tabs value={detailTab} onValueChange={v=>setDetailTab(v as 'anatomy'|'clinical')} className="detail-tabs"><TabsList className="detail-tab-list"><TabsTrigger value="anatomy" disabled={!chosen?.conceptIds.length}>Anatomy</TabsTrigger><TabsTrigger value="clinical">Clinical &amp; Materia Medica</TabsTrigger></TabsList><TabsContent value="anatomy"><div className="detail-scroll" key={`${chosen?.conceptIds.join(', ')}-${state.isolate}`}><SheetDescription className="structure-description">{chosen&&selected?explanation(chosen.name,selected.system):''}</SheetDescription>{chosen&&!EXPLANATIONS[chosen.name.toLowerCase()]&&<span className="context-note">System overview · structure identified from source anatomy</span>}{chosen&&selected&&(()=>{const record=explanationRecord(chosen.name,selected.system);return record?.sources.length?<p className="context-note anatomy-sources" role="note">Sources: {record.sources.map((source,i)=><span key={source.work}>{i>0&&' · '}{source.url?<a href={source.url} target="_blank" rel="noreferrer">{source.work}</a>:source.work}</span>)}. {ANATOMY_NOTICE}</p>:null;})()}<div className="structure-meta"><span>Atlas reference<strong>{chosen?.conceptIds.join(', ')}</strong></span><span>Selected pieces<strong>{state.selected.length.toLocaleString()}</strong></span></div>{selectedParts.length>1&&<div className="member-list"><h3>Included structures</h3>{selectedParts.slice(0,50).map(p=><Button variant="ghost" key={p.id} onClick={()=>choosePart(p.id)}><span>{p.name}</span><ChevronRight size={14}/></Button>)}{selectedParts.length>50&&<p>And {selectedParts.length-50} more modeled pieces.</p>}</div>}<a className="source-link" href="https://lifesciencedb.jp/bp3d/" target="_blank" rel="noreferrer">View anatomical source <ArrowUpRight size={14}/></a></div></TabsContent><TabsContent value="clinical"><div className="detail-scroll clinical-scroll"><SheetDescription className="sr-only">Clinical pathology and homeopathic materia medica for the selected organ.</SheetDescription>{chosen && !chosen.conceptIds.length && <p className="disease-note">Clinical study only. No verified 3D target is available for this record in this atlas.</p>}{!entries?studyStatus:<StudyContent><ClinicalPanel key={JSON.stringify([chosen?.name,chosen?.pathology])} organName={chosen?.name} clinical={chosen?.clinical??navigation.forConcept(chosen?.conceptIds[0])} pathology={chosen?.pathology} links={clinicalLinks}/></StudyContent>}</div></TabsContent></Tabs></div></SheetContent></Sheet>
  <Sheet open={!learning&&about} onOpenChange={setAbout}><SheetContent finalFocus={()=>document.querySelector('[data-open-panel]')?false:focusTarget()} className="about-sheet glass" containFocus><div className="eyebrow">SOURCE & SCOPE</div><SheetTitle className="structure-title">A body, revealed.</SheetTitle><SheetDescription>Explore the adult male reference anatomy from BodyParts3D.</SheetDescription><div className="about-copy"><label className="graphics-setting">Graphics quality <select value={quality} onChange={e=>setQuality(e.target.value as Quality)}>{qualityModes.map(mode=><option key={mode}>{mode}</option>)}</select></label><GraphicsDetails/><p><strong>Male · BodyParts3D</strong><br/>2,234 individual meshes and 3,432 named concepts from an adult male reference anatomy.</p><p>This reference does not contain every human structure or variation. Named concepts can contain multiple pieces; each source mesh is rendered once.</p><p>Colors and system groupings are designed for exploration. The geometry is simplified for the web, and short explanations provide general educational context. This is an anatomical reference, not a diagnostic or surgical tool.</p><HistoricalNotice/><EducationalUse/><h3>Source</h3><p>BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.</p><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">Dataset license <ArrowUpRight size={14}/></a><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noreferrer">Original geometry & metadata <ArrowUpRight size={14}/></a><a href="https://academic.oup.com/nar/article/37/suppl_1/D782/1000752" target="_blank" rel="noreferrer">Read the source publication <ArrowUpRight size={14}/></a><PrivacySummary/><LicenceNotices/></div></SheetContent></Sheet>
 </main>;
}
