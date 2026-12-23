import {useProfile} from './profile-context';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {BookOpen,Pill,Stethoscope,Star,Brain,Check,X,Eye,Lightbulb} from 'lucide-react';
import {Accordion,AccordionContent,AccordionItem,AccordionTrigger} from '@/components/ui/accordion';
import {Badge} from '@/components/ui/badge';
import {REMEDY_RELATIONSHIPS,type OrganClinical,type Pathology,type Remedy} from './bhms-pathology-data';
import {allenRemedy} from './allen-remedies';
import {MASK,buildQuiz} from './clinical-quiz';
import {isFavorite,toggleFavorite} from './favorites';
import {HistoricalNotice,KeynoteList,PageMark,ProvenanceBadge,SummarySources} from './provenance-badge';

function Relationships({remedy}:{remedy:Remedy}){
 const r=REMEDY_RELATIONSHIPS[remedy.name];
 const allen=allenRemedy(remedy.name);
 if(!r&&!allen)return null;
 return <div className="allen-block">
  {r&&<div className="remedy-relationships"><ProvenanceBadge record={r} kind="historical-homeopathy"/>{([['Complementary',r.complementary],['Inimical',r.inimical],['Antidotes',r.antidotes]] as const).filter(([,list])=>list&&list.length>0).map(([label,list])=><p key={label}><span>{label}</span>{list!.join(' · ')}</p>)}</div>}
  {allen&&<details className="allen-details"><summary>Allen's Keynotes ({allen.symptoms.length} symptoms)</summary><ProvenanceBadge record={allen} kind="historical-homeopathy"/><ul className="remedy-keynotes">{allen.symptoms.map((s,i)=><li key={i}>{new Set(allen.symptoms.map(x=>x.region)).size>1&&<b>{s.region}: </b>}{s.symptom}<PageMark record={s}/></li>)}</ul></details>}
 </div>;
}

function StarButton({organ,pathology}:{organ:string;pathology?:string}){
 const key=`${organ}::${pathology??''}`;
 const profile=useProfile();
 const active=isFavorite(key,profile.id);
 return <button type="button" className={`fav-star ${active?'active':''}`} aria-label={`Favorite ${pathology??organ}`} aria-pressed={active} title={`Favorite ${pathology??organ}`} onClick={()=>toggleFavorite({key,organ,pathology},profile.id)}><Star size={16} fill={active?'currentColor':'none'} aria-hidden="true"/></button>;
}

function QuizMode({pathologies}:{pathologies:Pathology[]}){
 const questions=useMemo(()=>buildQuiz(pathologies,allenRemedy),[pathologies]);
 const [i,setI]=useState(0),[revealed,setRevealed]=useState(false),[hint,setHint]=useState(false),[score,setScore]=useState({right:0,wrong:0});
 // Each step removes the button that was pressed; move focus to what replaced it.
 const card=useRef<HTMLDivElement>(null),focusNext=useRef('');
 useEffect(()=>{
  if(!focusNext.current)return;
  card.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
  focusNext.current='';
 });
 const q=questions[i];
 const answer=(ok:boolean)=>{focusNext.current='.quiz-question';setScore(s=>({right:s.right+ +ok,wrong:s.wrong+ +!ok}));setRevealed(false);setHint(false);setI(n=>(n+1)%questions.length);};
 if(!q)return null;
 const total=score.right+score.wrong;
 return <div className="quiz-mode">
  <div className="quiz-score"><Brain size={15}/><span>Score {score.right}/{total||0}</span>{total>0&&<em>{Math.round(score.right/total*100)}% · {total<=questions.length?`${total}/${questions.length} done`:`${total} answered`}</em>}</div>
  <div className="quiz-card" ref={card}>
   <p className="quiz-pathology">{q.pathology}</p>
   <h4 className="quiz-question" tabIndex={-1}>{q.prompt}</h4>
   <ul className="remedy-keynotes">{q.clues.map(c=><li key={c.text}>{c.text}<PageMark record={c}/></li>)}</ul>
   {q.clues.some(c=>c.text.includes(MASK))&&<p className="quiz-mask-note">{MASK} replaces the remedy's name where the 1927 text prints it.</p>}
   {hint?<p className="quiz-hint" tabIndex={-1}><span>Hint</span>{q.hint.text}<PageMark record={q.hint}/></p>:!revealed&&<button type="button" className="quiz-reveal quiz-hint-toggle" onClick={()=>{focusNext.current='.quiz-hint';setHint(true);}}><Lightbulb size={14}/>Show hint</button>}
   {revealed?<div className="remedy-card quiz-answer" tabIndex={-1} role="group" aria-label="Answer">
    <div className="remedy-head"><Pill size={14}/><h4>{q.answer.name}</h4></div>
    <ProvenanceBadge record={q.answer} kind="historical-homeopathy"/>
    {q.answer.modalities&&<p className="remedy-modalities"><span>Modalities</span>{q.answer.modalities}<PageMark record={{source:q.answer.modalitiesSource}}/></p>}
   </div>:<button type="button" className="quiz-reveal" onClick={()=>{focusNext.current='.quiz-answer';setRevealed(true);}}><Eye size={14}/>Reveal answer</button>}
   {revealed&&<div className="quiz-actions">
    <button type="button" className="got-it" onClick={()=>answer(true)}><Check size={14}/>Got it</button>
    <button type="button" className="missed-it" onClick={()=>answer(false)}><X size={14}/>Missed it</button>
   </div>}
   <p className="quiz-progress">Question {i+1} of {questions.length} · self-scored recall practice from the historical text, not an assessment</p>
  </div>
 </div>;
}

export default function ClinicalPanel({organName,clinical,pathology,links}:{organName?:string;clinical?:OrganClinical;pathology?:string;links?:ReactNode}){
 const [quiz,setQuiz]=useState(false);
 if(!clinical)return <div className="clinical-empty"><Stethoscope size={22}/><p>No BHMS clinical data mapped to <strong>{organName??'this structure'}</strong> yet.</p><p>Try the heart, lungs, stomach, liver, kidneys, intestines, brain, bladder, pancreas or skin.</p>{links}</div>;
 return <div className="clinical-panel">
  <div className="clinical-intro">
   <div className="clinical-intro-row"><Badge variant="secondary" className="clinical-grade">2nd Year BHMS</Badge><div className="clinical-intro-actions"><button type="button" className={`quiz-toggle ${quiz?'active':''}`} aria-pressed={quiz} onClick={()=>setQuiz(q=>!q)}><Brain size={14} aria-hidden="true"/>{quiz?'Exit Quiz Mode':'Quiz Mode'}</button><StarButton organ={clinical.organ}/></div></div>
   <p>Pathology &amp; indicated remedies for the <strong>{clinical.organ.toLowerCase()}</strong>, with keynotes quoted from Boericke's Pocket Manual (9th ed., 1927) and Allen's Keynotes (2nd ed., 1899). These remedy associations do not establish clinical efficacy.</p>
   <HistoricalNotice/>
  </div>
  {quiz?<QuizMode pathologies={clinical.pathologies}/>:<Accordion multiple defaultValue={pathology ? [pathology] : []}>
   {clinical.pathologies.map((p,i)=><AccordionItem key={p.name} value={p.name}>
    <div className="clinical-disclosure"><AccordionTrigger><span className="clinical-disease"><span className="clinical-index">{String(i+1).padStart(2,'0')}</span>{p.name}</span></AccordionTrigger><StarButton organ={clinical.organ} pathology={p.name}/></div>
    <AccordionContent>
     <h4 className="clinical-section-label">Modern medical summary</h4>
     <p className="clinical-summary">{p.summary}</p>
     <ProvenanceBadge record={p} kind="modern-medical"/>
     <SummarySources sources={p.summarySources}/>
     {p.remedies.length>0&&<h4 className="clinical-section-label historical">Historical homeopathic teaching</h4>}
     <div className="remedy-list">
      {p.remedies.map(r=><div className="remedy-card" key={r.name}>
       <div className="remedy-head"><Pill size={14} aria-hidden="true"/><h4>{r.name}</h4></div>
       <ProvenanceBadge record={r} kind="historical-homeopathy"/>
       <KeynoteList remedy={r}/>
       <Relationships remedy={r}/>
      </div>)}
     </div>
    </AccordionContent>
   </AccordionItem>)}
  </Accordion>}
  {links}
  <p className="clinical-foot"><BookOpen size={12} aria-hidden="true"/> Sources: W. Boericke, Pocket Manual of Homoeopathic Materia Medica, 9th ed., 1927 · H. C. Allen, Keynotes and Characteristics, 2nd ed., 1899. Pathology summaries: modern medical explanations from MedlinePlus, NIDDK, CDC and HHS Office on Women's Health pages, not yet medically reviewed.</p>
 </div>;
}
