import {useProfile} from './profile-context';
import {readProfileData,writeProfileData} from './profile-store';
import type {ProfileDataKey} from './profile-model';
import {appInactive} from './app-state';
import {exportProgress} from './native-export';
import {useEffect,useImperativeHandle,useMemo,useState,type Ref} from 'react';
import type {Atlas,Part} from './anatomy';
import {available,catalogue,correct,empty,missed,questions,readProgress,readSession,score,source,type Card,type Mode,type Progress,type Question,type Session} from './learning-model';

const progressKey='human-atlas.learning.v1',sessionKey='human-atlas.spotter.v1';
function StudyCard({card,parts}:{card:Card;parts:Map<string,Part>}){
 const members=card.elements.map(id=>parts.get(id)!);
 const bounds=[0,1,2].map(axis=>[Math.min(...members.map(p=>p.bounds[0][axis])),Math.max(...members.map(p=>p.bounds[1][axis]))]);
 return <article aria-label="Study card"><h3>{card.name}</h3><p>{card.system} · {card.id}</p>
 {card.aliases.length>0&&<p>Alternative spelling or name: {card.aliases.join(', ')}</p>}
 <p>Model location (metres): {bounds.map(([min,max],i)=>`${['X','Y','Z'][i]} ${min.toFixed(3)} to ${max.toFixed(3)}`).join('; ')}</p>
 <details><summary>Catalogue members ({card.elements.length})</summary><ul>{card.elements.map(id=><li key={id}>{parts.get(id)?.name} ({id}, {parts.get(id)?.conceptId})</li>)}</ul></details>
 <p>Membership identifies geometry in this catalogue. Individual links do not specify PART-OF, IS-A or physical adjacency.</p>
 <p>Anatomical location, relations, subdivisions, function, supply, innervation and clinical context have no reviewed entry on this card.</p>
 <p>BodyParts3D 4.0 · Database Center for Life Science · CC BY 4.0. Catalogue identity checked; educational review pending.</p>
 <a href={source} target="_blank" rel="noreferrer">Source catalogue</a></article>;
}
interface Props {atlas:Atlas;parts:Map<string,Part>;chunks:readonly string[];visible:string[];removed:Set<string>;isolated:string[]|null;clipped:boolean;
 mayLeave:Ref<()=>boolean>;initialId?:string;onTarget:(ids:string[]|null)=>void;close:()=>void}
export default function Learning({atlas,parts,chunks,visible,removed,isolated,clipped,initialId,onTarget,close,mayLeave}:Props){
 const profile=useProfile();
 function stored(key:ProfileDataKey,_temporary=false){return readProfileData(profile.id,key);}
 const cards=useMemo(()=>catalogue(atlas),[atlas]);
 const byId=useMemo(()=>new Map(cards.map(c=>[c.id,c])),[cards]);
 const concepts=useMemo(()=>new Map(atlas.concepts.map(c=>[c.id,c])),[atlas]);
 const libraryIds=useMemo(()=>new Set([...concepts.keys(),...parts.keys()]),[concepts,parts]);
 function lookup(id:string):Card|undefined{
  const pilot=byId.get(id);
  if(pilot)return pilot;
  const mesh=parts.get(id);
  if(mesh)return {id,name:mesh.name,elements:[id],system:mesh.system,aliases:[]};
  const c=concepts.get(id);
  if(c)return {...c,system:[...new Set(c.elements.map(id=>parts.get(id)!.system))].join(', '),aliases:[]};
 }
 const [progress,save]=useState(()=>readProgress(stored(progressKey),cards,libraryIds));
 const [session,setSession]=useState(()=>readSession(stored(sessionKey,true),cards));
 const [cardId,pick]=useState(initialId??cards[0]?.id);
 const [tab,setTab]=useState<'Study cards'|'Spotter'|'Progress'>(session?'Spotter':'Study cards');
 const [preview,setPreview]=useState(false),[hint,setHint]=useState(false),[showCard,setShowCard]=useState(false);
 const [mode,setMode]=useState<Mode>('Practice'),[system,setSystem]=useState('Mixed'),[typed,setTyped]=useState(false);
 const [count,setCount]=useState(3),[minutes,setMinutes]=useState(0),[now,setNow]=useState(Date.now);
 const [confirm,setConfirm]=useState(false),[notice,setNotice]=useState('');
 const systems=[...new Set(cards.map(c=>c.system))];
 const eligible=cards.filter(c=>available(c,parts,chunks,visible,removed,isolated,clipped));
 const q=session?.questions[session.index],target=q&&byId.get(q.target),card=lookup(cardId);
 const canAnswer=!!target&&eligible.includes(target);
 const displayed=session&&!session.finished&&canAnswer?target:tab==='Study cards'&&preview?card:null;
 useEffect(()=>{onTarget(displayed?.elements??null);},[displayed?.id,onTarget]);
 useEffect(()=>{try{writeProfileData(profile.id,sessionKey,session?JSON.stringify({version:1,session}):null);}catch{setNotice('Session recovery is unavailable on this device.');}},[session]);
 function write(transform:(p:Progress)=>Progress){
  const raw=stored(progressKey);
  const next=transform(raw?readProgress(raw,cards,libraryIds):progress);
  save(next);try{writeProfileData(profile.id,progressKey,JSON.stringify(next));}catch{setNotice('Progress is available for this visit. Device storage is unavailable.');}
 }
 function finish(s:Session){
  if(s.finished)return;
  if(s.mode==='Examination'){
   const result=score(s,cards);
   write(p=>({...p,history:[...p.history.filter(r=>r.id!==s.id),result].slice(-200)}));
  }
  setSession({...s,finished:true});setShowCard(false);setHint(false);
 }
 useEffect(()=>{
  if(!session?.deadline||session.finished)return;
  const tick=()=>{const t=Date.now();setNow(t);if(t>=session.deadline!)finish(session);};
  let timer:ReturnType<typeof setInterval>|undefined;
  const resume=()=>{clearInterval(timer);if(appInactive())return;tick();timer=setInterval(tick,500);};
  resume();document.addEventListener('visibilitychange',resume);document.addEventListener('atlas-app-state',resume);window.addEventListener('pageshow',resume);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',resume);document.removeEventListener('atlas-app-state',resume);window.removeEventListener('pageshow',resume);};
 },[session]);
 const confirmDeparture=()=>!session||session.finished||window.confirm('Pause this examination and return to anatomy? Your answers and deadline will be saved.');
 useImperativeHandle(mayLeave,()=>confirmDeparture,[session]);
 useEffect(()=>{
  const back=(event:Event)=>{
   event.preventDefault();event.stopImmediatePropagation();
   if(!confirmDeparture())return;
   close();
  };
  document.addEventListener('atlas-back',back,true);
  return ()=>document.removeEventListener('atlas-back',back,true);
 },[session,close]);
 function start(){
  const list=questions(cards,eligible,count,system,progress,mode,typed);
  if(!list.length){setNotice('No eligible targets. Check systems, dissection, plane, loading, or missed-question history.');return;}
  setNotice(list.length<count?`Using all ${list.length} eligible questions.`:'');setHint(false);setShowCard(false);setNow(Date.now());
  setSession({id:crypto.randomUUID(),mode,typed,questions:list,index:0,deadline:mode==='Examination'&&minutes?Date.now()+minutes*60000:null,finished:false});
 }
 function update(patch:Partial<Question>){if(session?.deadline&&Date.now()>=session.deadline){finish(session);return;}setSession(s=>s&&({...s,questions:s.questions.map((item,i)=>i===s.index?{...item,...patch}:item)}));}
 function check(){
  if(!session||!q||!canAnswer||q.checked||!q.answer.trim())return;
  const result=score({...session,questions:[{...q,checked:true}]},cards);result.id=crypto.randomUUID();
  write(p=>({...p,history:[...p.history,result].slice(-200)}));update({checked:true});
 }
 function mark(field:'bookmarks'|'favorites',id:string){write(p=>({...p,[field]:p[field].includes(id)?p[field].filter(x=>x!==id):[...p[field],id]}));}
 function move(i:number){if(session)setSession({...session,index:i});setHint(false);setShowCard(false);}
 const totals=progress.history.flatMap(r=>r.items);
 const breakdown=(items:typeof totals)=>systems.map(s=>{const group=items.filter(i=>byId.get(i.target)?.system===s);const attempted=group.filter(i=>i.outcome!=='unanswered');return group.length?<li key={s}>{s}: {group.filter(i=>i.outcome==='correct').length}/{attempted.length} attempted correct ({attempted.length?Math.round(100*attempted.filter(i=>i.outcome==='correct').length/attempted.length)+'%':'—'}) · {group.length-attempted.length} unanswered</li>:null;});
 async function exportFile(){try{await exportProgress(progress);}catch{setNotice('Progress could not be exported. Please retry.');}}

 return <section className="learning-panel glass" aria-label="Anatomy learning">
 <header className="panel-heading"><strong>{session&&!session.finished?session.mode:'Anatomy learning'}</strong><button autoFocus onClick={close}>{session&&!session.finished?'Pause and exit':'Close learning'}</button></header>
 {!session&&<nav aria-label="Learning sections">{(['Study cards','Spotter','Progress'] as const).map(t=><button aria-pressed={tab===t} key={t} onClick={()=>{setTab(t);setNotice('');setPreview(false);}}>{t}</button>)}</nav>}
 {notice&&<p role="status">{notice}</p>}
 {!session&&tab==='Study cards'&&<>
 <label>Structure <select aria-label="Structure" value={cardId} onChange={e=>{pick(e.target.value);setPreview(false);}}>{card&&!byId.has(card.id)&&<option value={card.id}>{card.name}</option>}{cards.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 {card&&<StudyCard card={card} parts={parts}/>}
 {card&&<><button aria-pressed={preview} disabled={!card.elements.some(id=>!removed.has(id)&&chunks[parts.get(id)!.chunk]==='resident')} onClick={()=>setPreview(!preview)}>Isolate and highlight</button>
 {(['favorites','bookmarks'] as const).map((field,i)=><button key={field} aria-pressed={progress[field].includes(card.id)} onClick={()=>mark(field,card.id)}>{i?'Revision bookmark':'Favorite card'}</button>)}</>}
 </>}
 {!session&&tab==='Spotter'&&<><label>Mode <select aria-label="Mode" value={mode} onChange={e=>setMode(e.target.value as Mode)}>{['Practice','Examination','Revision'].map(m=><option key={m}>{m}</option>)}</select></label>
 <label>System <select aria-label="System" value={system} onChange={e=>setSystem(e.target.value)}>{['Mixed',...systems].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Identification <select aria-label="Identification" value={typed?'Typed':'Multiple choice'} onChange={e=>setTyped(e.target.value==='Typed')}><option>Multiple choice</option><option>Typed</option></select></label>
 <label>Questions <input type="number" min="1" max={cards.length} value={count} onChange={e=>setCount(Number(e.target.value))}/></label>
 {mode==='Examination'&&<label>Minutes (0 for untimed) <input type="number" min="0" max="180" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label>}
 <p>{eligible.length} resident, visible pilot concepts. {clipped?'Disable the section plane to start.':''} Multiple choice requires two distinct same-system distractors.</p>
 <button disabled={count<1||count>cards.length||!Number.isInteger(count)||minutes<0||minutes>180} onClick={start}>Start session</button></>}
 {session&&!session.finished&&q&&target&&<>
 <h3>Identify the highlighted structure</h3><p>Question {session.index+1} of {session.questions.length}</p>
 {session.deadline&&<p role="timer">Time remaining: {Math.max(0,Math.ceil((session.deadline-now)/1000))} seconds · timer continues on exit</p>}
 {!canAnswer&&<p role="status">Target unavailable. Wait for geometry, retry a failed chunk, or pause and restore viewer visibility.</p>}
 <fieldset disabled={!canAnswer||q.checked}><legend>Your answer</legend>{session.typed?<input autoComplete="off" spellCheck={false} aria-label="Anatomical identification" value={q.answer} onChange={e=>update({answer:e.target.value})}/>:q.options.map(id=><label key={id}><input name="identification" type="radio" checked={q.answer===byId.get(id)!.name} onChange={()=>update({answer:byId.get(id)!.name})}/> {byId.get(id)!.name}</label>)}</fieldset>
 {session.mode!=='Examination'?<><button onClick={()=>setHint(!hint)}>Hint</button>{hint&&<p>System: {target.system}. Modelled pieces: {target.elements.length}.</p>}
 {!q.checked?<button disabled={!q.answer.trim()||!canAnswer} onClick={check}>Check answer</button>:<><p role="status">{correct(q,target)?'Correct':'Incorrect'} · {target.name}</p>
 {!correct(q,target)&&<button onClick={()=>{update({checked:false,answer:''});setShowCard(false);}}>Retry question</button>}<button onClick={()=>setShowCard(!showCard)}>Review study card</button>{showCard&&<StudyCard card={target} parts={parts}/>}</>}</>:<button aria-pressed={q.flag} onClick={()=>update({flag:!q.flag})}>Flag for review</button>}
 <nav aria-label="Questions">{session.questions.map((item,i)=><button key={item.target} aria-current={i===session.index?'step':undefined} onClick={()=>move(i)}>{i+1}{item.flag?' ⚑':''}</button>)}</nav>
 <button onClick={()=>finish(session)}>{session.mode==='Examination'?'Submit examination':'Finish practice'}</button></>}
 {session?.finished&&<><h3>Results</h3>{(['correct','incorrect','unanswered'] as const).map(outcome=><span key={outcome}>{outcome}: {score(session,cards).items.filter(i=>i.outcome===outcome).length} </span>)}
 <ul>{breakdown(score(session,cards).items)}</ul><ol>{session.questions.map(item=><li key={item.target}><details><summary>{byId.get(item.target)?.name} · {item.answer||'Unanswered'} {item.flag?'· Flagged':''}</summary><StudyCard card={byId.get(item.target)!} parts={parts}/></details></li>)}</ol>
 <button onClick={()=>{setSession(null);setTab('Spotter');setNotice('');}}>New session</button></>}
 {!session&&tab==='Progress'&&<><h3>Revision history</h3><p>{progress.history.filter(r=>r.mode==='Examination').length} completed examinations · {totals.filter(i=>i.outcome!=='unanswered').length} attempts</p><ul>{breakdown(totals)}</ul>
 <h4>Frequently missed</h4><ul>{cards.filter(c=>missed(progress,c.id)).sort((a,b)=>missed(progress,b.id)-missed(progress,a.id)).map(c=><li key={c.id}>{c.name}: {missed(progress,c.id)}</li>)}</ul>
 {(['bookmarks','favorites'] as const).map(field=><div key={field}><h4>{field}</h4>{progress[field].map(id=><button key={id} onClick={()=>{pick(id);setTab('Study cards');}}>{lookup(id)?.name}</button>)}</div>)}
 <details><summary>Recent activity</summary><ol>{progress.history.slice(-20).reverse().map(r=><li key={r.id}>{new Date(r.date).toLocaleString()} · {r.mode} · {r.items.length} questions</li>)}</ol></details>
 <button onClick={exportFile}>Export progress JSON</button><button onClick={()=>setConfirm(true)}>Reset learning history</button>{confirm&&<div role="group" aria-label="Confirm reset"><p>Erase learning history, card favorites and bookmarks on this device?</p><button onClick={()=>{write(empty);setConfirm(false);}}>Confirm reset</button><button onClick={()=>setConfirm(false)}>Cancel</button></div>}</>}
 </section>;
}
