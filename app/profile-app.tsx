import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {ArrowRight,Check,Moon,Plus,Sun,UserRound} from 'lucide-react';
import Home from './page';
import {ProfileContext} from './profile-context';
import {createProfile,readProfiles,readProfileData,renameProfile,selectProfile} from './profile-store';
import {profileRegistryKey,type LocalProfile,type ProfileRegistry} from './profile-model';
import {useNightTheme} from './night-theme';
import {hasStorageWarning} from './native-storage';
import {Button} from '@/components/ui/button';
import {Sheet,SheetContent,SheetTitle,SheetDescription} from '@/components/ui/sheet';

import {pilot} from './auth/config';
const Account=lazy(()=>import('./auth/account'));

export default function ProfileApp(){
 const [registry,setRegistry]=useState<ProfileRegistry|null>(readProfiles);
 const [activeId,setActiveId]=useState(()=>registry?.activeId);
 const [visitor,setVisitor]=useState<LocalProfile|null>(null);
 const [managing,setManaging]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [name,setName]=useState(''),[newName,setNewName]=useState('');
 const [storageWarning,setStorageWarning]=useState(hasStorageWarning);
 const opener=useRef<HTMLElement|null>(null);
 const theme=useNightTheme();
 useEffect(()=>{
  const viewport=window.visualViewport;
  const update=()=>document.documentElement.style.setProperty('--keyboard-inset',
   Math.max(0,innerHeight-(viewport?.height??innerHeight)-(viewport?.offsetTop??0))+'px');
  update();viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);
  return ()=>{viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);document.documentElement.style.removeProperty('--keyboard-inset');};
 },[]);

 const profile=registry?.profiles.find(p=>p.id===activeId)??visitor;
 useEffect(()=>{
  const changed=(event:StorageEvent)=>{if(event.key===profileRegistryKey){const next=readProfiles();if(next)setRegistry(next);}};
  const warning=()=>setStorageWarning(true);
  window.addEventListener('storage',changed);window.addEventListener('atlas-profile-storage-error',warning);
  return ()=>{window.removeEventListener('storage',changed);window.removeEventListener('atlas-profile-storage-error',warning);};
 },[]);
 useEffect(()=>{
  const back=(event:Event)=>{if(managing){event.preventDefault();event.stopImmediatePropagation();setManaging(false);}};
  document.addEventListener('atlas-back',back,true);
  return ()=>document.removeEventListener('atlas-back',back,true);
 },[managing]);
 async function perform(action:()=>Promise<ProfileRegistry>,switching=false){
  if(busy)return;
  if(switching&&profile){
   try{
    const draft=JSON.parse(readProfileData(profile.id,'human-atlas.spotter.v1')??'null');
    if(draft?.session&&!draft.session.finished){
     const timed=draft.session.mode==='Examination'&&Number.isSafeInteger(draft.session.deadline);
     const message='Switch local profile? This session will stay saved.'+(timed?' The examination timer will keep running until its deadline.':'');
     if(!window.confirm(message))return;
    }
   }catch{/* The learning reader handles malformed draft records. */}
  }
  setBusy(true);setError('');
  try{const next=await action();setRegistry(next);setActiveId(next.activeId);setVisitor(null);setManaging(false);setNewName('');}
  catch(problem){setError(problem instanceof DOMException?'Device storage is unavailable. Retry saving or continue for this visit.':problem instanceof Error?problem.message:'The local profile could not be saved. Please retry.');}
  finally{setBusy(false);}
 }
 function manage(){const active=document.activeElement as HTMLElement;opener.current=active?.closest('.tools-menu')?document.querySelector('.menu-trigger'):active;setName(profile?.displayName??'');setError('');setManaging(true);}
 const errorMessage=error&&<p className="profile-error" id="profile-error" role="alert">{error}</p>;
 const described=error?'profile-error':undefined;
 const storageNotice=storageWarning&&<p className="profile-storage-warning" role="status">{visitor?'Device storage is unavailable. Changes will last only for this visit.':'Some device storage writes failed. Check available storage and retry saving. Some changes may last only for this visit.'}</p>;
 if(!profile)return <main className="profile-welcome" data-atlas-entry="welcome">
  {storageNotice}
  <header className="welcome-bar">
   <a className="welcome-brand" href="/ATTRIBUTION.md" aria-label="Human Atlas source and attribution"><img src="/favicon-180.png" width="40" height="40" alt=""/><span>Human Atlas</span></a>
   <button type="button" className="welcome-theme" aria-label={theme.night?'Switch to day theme':'Switch to night-study theme'} onClick={theme.toggle}>{theme.night?<Sun size={18} aria-hidden="true"/>:<Moon size={18} aria-hidden="true"/>}<span>{theme.night?'Day theme':'Night theme'}</span></button>
  </header>
  <div className="welcome-layout">
   <section className="welcome-intro">
    <h1>Welcome to Human Atlas</h1>
    <p className="welcome-lead">Make room for discovery.</p>
    <p>Explore anatomy in 3D, work through a dissection and build your study practice.</p>
   </section>
   <section className="welcome-form" aria-label="Create your local profile">
    <span className="profile-icon" aria-hidden="true"><UserRound size={20}/></span>
    <h2>Your study space</h2>
    <p>Local profiles keep favorites, study history and exam drafts separate on this device. They are not signed-in accounts.</p>
    <form onSubmit={event=>{event.preventDefault();void perform(()=>createProfile(name));}} aria-busy={busy}>
     <label htmlFor="welcome-name">Preferred display name <span>(optional)</span></label>
     <input id="welcome-name" autoComplete="nickname" maxLength={40} value={name} onChange={event=>setName(event.target.value)} placeholder="How would you like to be called?" aria-describedby={described} aria-invalid={!!error||undefined}/>
     {errorMessage}
     <Button className="profile-primary" type="submit" disabled={busy}>Start exploring <ArrowRight size={18} aria-hidden="true"/></Button>
     <Button className="profile-guest" variant="outline" type="button" disabled={busy} onClick={()=>void perform(()=>createProfile(''))}>Continue as guest</Button>
    </form>
    {error&&<Button className="profile-visit" variant="ghost" onClick={()=>{setVisitor({id:crypto.randomUUID(),displayName:'',kind:'local',createdAt:new Date().toISOString()});setStorageWarning(true);}}>Continue for this visit</Button>}
    {registry&&<div className="profile-list" aria-label="Existing local profiles">{registry.profiles.map(p=><Button variant="ghost" key={p.id} onClick={()=>void perform(()=>selectProfile(p.id))}><span className="profile-avatar" aria-hidden="true">{initial(p.displayName)}</span><span className="profile-name">Use {p.displayName||'Guest'}</span></Button>)}</div>}
   </section>
  </div>
 </main>;
 return <div className="profile-app" data-atlas-entry="viewer" data-profile-id={profile.id}>
  <ProfileContext.Provider value={profile}><Home key={profile.id} onManageProfile={manage}/></ProfileContext.Provider>
  {storageNotice}
  <Sheet open={managing} onOpenChange={open=>{if(!busy)setManaging(open);}}>
   <SheetContent className="profile-sheet" containFocus aria-busy={busy} finalFocus={()=>opener.current?.isConnected?opener.current:Array.from(document.querySelectorAll<HTMLElement>('[aria-label="Manage local profiles"],.menu-trigger')).find(element=>element.getClientRects().length)??false}>
    <div className="profile-sheet-head">
     <SheetTitle>Local profiles</SheetTitle>
     <SheetDescription>These profiles belong to this device. They do not sign in or synchronize across devices.</SheetDescription>
    </div>
    <section className="profile-section">
     <div className="profile-identity"><span className="profile-avatar large" aria-hidden="true">{initial(profile.displayName)}</span><strong title={profile.displayName||undefined}>{profile.displayName||'Guest'}</strong></div>
     <form className="profile-field" onSubmit={event=>{event.preventDefault();void perform(()=>renameProfile(profile.id,name));}}>
      <label htmlFor="profile-edit-name">Display name</label>
      <div className="profile-field-row">
       <input id="profile-edit-name" autoComplete="nickname" maxLength={40} value={name} onChange={event=>setName(event.target.value)} aria-describedby={described}/>
       <Button type="submit" disabled={busy||!!visitor}>Save name</Button>
      </div>
     </form>
    </section>
    <section className="profile-section">
     <div className="profile-list" aria-label="Available local profiles">
      {registry?.profiles.map(p=><Button variant="ghost" key={p.id} aria-pressed={p.id===profile.id} disabled={busy||p.id===profile.id} onClick={()=>void perform(()=>selectProfile(p.id),true)}><span className="profile-avatar" aria-hidden="true">{initial(p.displayName)}</span><span className="profile-name" title={p.displayName||undefined}>{p.displayName||'Guest'}</span>{p.id===profile.id&&<span className="profile-current"><Check size={14} aria-hidden="true"/>Current</span>}</Button>)}
     </div>
     <form className="profile-field" onSubmit={event=>{event.preventDefault();void perform(()=>createProfile(newName),true);}}>
      <label htmlFor="profile-new-name">New local profile</label>
      <div className="profile-field-row">
       <input id="profile-new-name" maxLength={40} autoComplete="off" placeholder="Display name (optional)" value={newName} onChange={event=>setNewName(event.target.value)} aria-describedby={described}/>
       <Button type="submit" variant="outline" disabled={busy}><Plus size={16} aria-hidden="true"/>Add local profile</Button>
      </div>
     </form>
    </section>
    {errorMessage}
    {pilot&&<Suspense fallback={<p className="account-loading" role="status">Opening account…</p>}><Account/></Suspense>}
   </SheetContent>
  </Sheet>
 </div>;
}
function initial(name:string){return Array.from(name.trim())[0]?.toLocaleUpperCase()??'G';}
