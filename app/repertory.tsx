import {useMemo,useState} from 'react';
import {Check,X,Plus,Search,SlidersHorizontal} from 'lucide-react';
import {Badge} from '@/components/ui/badge';
import {BHMS_PATHOLOGY,type Remedy} from './bhms-pathology-data';
import {ALLEN_REMEDIES} from './allen-remedies';
import {REPERTORY_SUGGESTIONS,suggestionCitation} from './repertory-suggestions';
import {addPhrase,foldText} from './text-search';
import {HistoricalNotice,KeynoteList,ProvenanceBadge} from './provenance-badge';


interface Hit{organ:string;pathology:string;remedy:Remedy;score:number}

function search(term:string):Hit[]{
 const words=foldText(term).split(/[^a-z0-9']+/).filter(w=>w.length>2);
 if(!words.length)return[];
 const hits:Hit[]=[];
 for(const entry of BHMS_PATHOLOGY)for(const p of entry.pathologies)for(const r of p.remedies){
  const haystack=foldText([r.name,r.modalities,...r.keynotes].join(' '));
  let score=0;
  for(const w of words){const n=haystack.split(w).length-1;if(n)score+=n;}
  if(score>0)hits.push({organ:entry.organ,pathology:p.name,remedy:r,score});
 }
 return hits.sort((a,b)=>b.score-a.score).slice(0,24);
}

interface MultiHit{organ:string;pathology:string;remedy:Remedy;covered:boolean[];source:'BHMS dictionary'|'Allen\'s Keynotes';symptoms?:string[]}

// Multi-symptom search: a remedy qualifies only if EVERY selected symptom
// phrase is found in its keynotes or modalities — first across the curated
// BHMS dictionary, then the full Allen's Keynotes materia medica.
function searchMulti(symptoms:string[]):MultiHit[]{
 const phrases=symptoms.map(foldText).filter(Boolean);
 if(!phrases.length)return[];
 const hits:MultiHit[]=[];
 for(const entry of BHMS_PATHOLOGY)for(const p of entry.pathologies)for(const r of p.remedies){
  const haystack=foldText([r.name,r.modalities,...r.keynotes].join(' '));
  const covered=phrases.map(ph=>haystack.includes(ph));
  if(covered.every(Boolean))hits.push({organ:entry.organ,pathology:p.name,remedy:r,covered,source:'BHMS dictionary'});
 }
 for(const a of ALLEN_REMEDIES){
  const haystack=foldText([a.name,a.common,a.modalities,...a.symptoms.map(s=>s.symptom)].join(' '));
  const covered=phrases.map(ph=>haystack.includes(ph));
  if(covered.every(Boolean))hits.push({organ:'Materia Medica',pathology:a.common||'Keynotes',remedy:{name:a.name,keynotes:a.symptoms.map(s=>s.symptom),modalities:a.modalities,source:a.source,kind:a.kind},covered,source:'Allen\'s Keynotes',symptoms:a.symptoms.map(s=>s.symptom)});
 }
 return hits;
}

const STOP=new Set(['pain','worse','better','with','from','the','and','for','after','before','much','very']);
function autocomplete(term:string,symptoms:string[]):string[]{
 const words=foldText(term).split(/[^a-z0-9']+/).filter(w=>w.length>2&&!STOP.has(w));
 if(!words.length)return[];
 const pool=new Set<string>();
 const collect=(keys:string[],extra:string[])=>{
  for(const k of keys)for(const w of words)if(k.toLowerCase().includes(w)){pool.add(w);pool.add(k.length<=70?k.trim():k.trim());}
 };
 for(const entry of BHMS_PATHOLOGY)for(const p of entry.pathologies)for(const r of p.remedies)collect([...r.keynotes,r.modalities,r.name],[]);
 for(const a of ALLEN_REMEDIES)collect([a.name,a.common,a.modalities],[]),a.symptoms.forEach(s=>collect([s.symptom],[]));
 return [...pool].filter(p=>!symptoms.includes(p)).slice(0,10);
}

export default function RepertoryMatcher(){
 const [mode,setMode]=useState<'keywords'|'multi'>('multi');
 const [query,setQuery]=useState('');
 const hits=useMemo(()=>search(query),[query]);
 // Multi-symptom state
 const [symptoms,setSymptoms]=useState<string[]>([]);
 const [draft,setDraft]=useState('');
 const [requireAll,setRequireAll]=useState(true);
 const multiHits=useMemo(()=>searchMulti(symptoms),[symptoms]);
 const suggestions=useMemo(()=>autocomplete(draft,symptoms),[draft,symptoms]);
 const addSymptom=(s:string)=>{
  if(!s.trim())return;
  setSymptoms(list=>addPhrase(list,s));
  setDraft('');
 };
 return <div className="repertory-panel">
  <HistoricalNotice/>
  <div className="remedy-index-mode" role="group" aria-label="Matching mode">
   <button type="button" className={mode==='multi'?'active':''} aria-pressed={mode==='multi'} onClick={()=>setMode('multi')}><SlidersHorizontal size={14} aria-hidden="true"/>Multi-Symptom</button>
   <button type="button" className={mode==='keywords'?'active':''} aria-pressed={mode==='keywords'} onClick={()=>setMode('keywords')}><Search size={14} aria-hidden="true"/>Keywords</button>
  </div>
  {mode==='keywords'?<div className="repertory-panel">
   <div className="repertory-input-wrap"><Search size={16} aria-hidden="true"/><input autoFocus className="repertory-input" value={query} placeholder='e.g. "burning relieved by heat"…' onChange={e=>setQuery(e.target.value)} aria-label="Repertory keywords"/></div>
   <div className="repertory-chips">{REPERTORY_SUGGESTIONS.map(({phrase},n)=><button key={phrase} type="button" title={suggestionCitation(REPERTORY_SUGGESTIONS[n])} className={query===phrase?'active':''} onClick={()=>setQuery(query===phrase?'':phrase)}>{phrase}</button>)}</div>
   {query&&<p className="repertory-count">{hits.length?`${hits.length} matching remed${hits.length===1?'y':'ies'}`:'No remedies match those keywords — try fewer or broader terms.'}</p>}
   <div className="repertory-results">
    {hits.map(h=><div className="remedy-card" key={`${h.organ}-${h.pathology}-${h.remedy.name}`}>
     <div className="remedy-head"><h4>{h.remedy.name}</h4><Badge variant="secondary" className="clinical-grade">{h.pathology}</Badge></div>
     <p className="repertory-organ">{h.organ} · match score {h.score}</p>
     <ProvenanceBadge record={h.remedy} kind="historical-homeopathy"/>
     <KeynoteList remedy={h.remedy} limit={4}/>
    </div>)}
   </div>
  </div>:<div className="repertory-panel">
   <div className="symptom-builder">
    <div className="repertory-input-wrap"><Plus size={16} aria-hidden="true"/><input className="repertory-input" value={draft} placeholder="Add a symptom — e.g. burning relieved by heat" onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addSymptom(draft);}}} aria-label="Add a symptom to match"/></div>
    {suggestions.length>0&&<div className="symptom-suggest">{suggestions.map(s=><button type="button" key={s} onClick={()=>addSymptom(s)}>{s}</button>)}</div>}
    {symptoms.length>0&&<div className="symptom-chips">{symptoms.map(s=><span key={s} className="symptom-chip"><button type="button" className="symptom-chip-x" aria-label={`Remove ${s}`} title={`Remove ${s}`} onClick={()=>setSymptoms(list=>list.filter(x=>x!==s))}><X size={14} aria-hidden="true"/></button><span>{s}</span></span>)}</div>}
    {symptoms.length>0&&<p className="repertory-count">{multiHits.length?`${multiHits.length} remed${multiHits.length===1?'y covers':'ies cover'} ${symptoms.length===1?'this symptom':`ALL ${symptoms.length} symptoms`} — searched Boericke 1927 + Allen's Keynotes 1899 (${ALLEN_REMEDIES.length} remedies)`:symptoms.length===1?'No remedy covers this symptom — try a broader phrase.':`No remedy covers all ${symptoms.length} symptoms — try removing one chip.`}</p>}
   </div>
   <div className="repertory-results">
    {multiHits.map(h=><div className="remedy-card" key={`${h.source}-${h.organ}-${h.pathology}-${h.remedy.name}`}>
     <div className="remedy-head"><h4>{h.remedy.name}</h4><Badge variant="secondary" className="clinical-grade">{h.source}</Badge></div>
     <p className="repertory-organ">{h.organ} · covers {h.covered.filter(Boolean).length}/{h.covered.length} symptoms</p>
     <ProvenanceBadge record={h.remedy} kind="historical-homeopathy"/>
     <KeynoteList remedy={h.remedy}/>
    </div>)}
    {symptoms.length>0&&multiHits.length===0&&<p className="favorites-empty">Try a broader phrasing — e.g. “stitching pains” instead of a long phrase with location and time. The Keywords tab ranks by best partial match if nothing covers every symptom.</p>}
   </div>
  </div>}
 </div>;
}
