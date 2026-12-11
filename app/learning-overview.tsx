import {ArrowRight,BookOpen,ClipboardCheck,Focus,RotateCcw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import type {Mode,Progress,Session} from './learning-model';

const modes=[
 {name:'Study cards',icon:BookOpen,description:'Read structure cards and isolate them in the atlas.'},
 {name:'Practice',icon:Focus,description:'Identify structures with hints and immediate feedback.'},
 {name:'Examination',icon:ClipboardCheck,description:'Take a timed or untimed assessment.'},
 {name:'Revision',icon:RotateCcw,description:'Practise structures you answered incorrectly.'},
] as const;

interface Props {
 name:string;
 session:Session|null;
 progress:Progress;
 mostMissed:{id:string;name:string;count:number}[];
 clinicalFavorites:number;
 resume:()=>void;
 select:(mode:Mode|'Study cards')=>void;
 openProgress:()=>void;
}

export default function LearningOverview({name,session,progress,mostMissed,clinicalFavorites,resume,select,openProgress}:Props){
 const recent=[...progress.history].sort((a,b)=>b.date-a.date).slice(0,3);
 return <div className="study-overview">
  <p className="study-muted">{name || 'Guest profile'} · Progress is saved on this device.</p>
  {session&&<section className="study-resume" aria-labelledby="study-resume-title">
   <div>
    <h3 id="study-resume-title">{session.finished?'Completed':'Resume'} {session.mode.toLowerCase()}</h3>
    <p>Question {session.index+1} of {session.questions.length} · {session.questions.filter(q=>q.answer.trim()).length} answered</p>
   </div>
   <Button onClick={resume}>{session.finished?'Review results':'Resume session'} <ArrowRight aria-hidden="true"/></Button>
  </section>}
  <section aria-labelledby="study-modes-title">
   <h3 id="study-modes-title">Study modes</h3>
   <div className="study-modes">{modes.map(({name,icon:Icon,description})=>
    <Button key={name} variant="outline" className="study-mode" aria-label={name} onClick={()=>select(name)}>
     <Icon size={20} aria-hidden="true"/><span><strong>{name}</strong><span>{description}</span></span>
    </Button>
   )}</div>
  </section>
  <div className="study-summary">
   <section aria-labelledby="study-results-title">
    <h3 id="study-results-title">Recent results</h3>
    {recent.length?<ul className="study-list">{recent.map(result=>{
     const correct=result.items.filter(item=>item.outcome==='correct').length;
     return <li key={result.id}><span><strong>{result.mode}</strong><time>{new Date(result.date).toLocaleDateString()}</time></span>
      <Badge variant="secondary">{correct} / {result.items.length} correct</Badge></li>;
    })}</ul>:<p className="study-muted">Complete an assessment or check a practice answer to see your results here.</p>}
   </section>
   <section aria-labelledby="study-missed-title">
    <h3 id="study-missed-title">Most-missed structures</h3>
    {mostMissed.length?<ol className="study-list">{mostMissed.slice(0,5).map(item=>
     <li key={item.id}><strong>{item.name}</strong><span>{item.count} {item.count===1?'miss':'misses'}</span></li>
    )}</ol>:<p className="study-muted">Structures you answer incorrectly will appear here for revision.</p>}
   </section>
   <section aria-labelledby="study-saved-title">
    <h3 id="study-saved-title">Saved</h3>
    <dl className="study-saved">
     <div><dt>Revision bookmarks</dt><dd>{progress.bookmarks.length}</dd></div>
     <div><dt>Favorite cards</dt><dd>{progress.favorites.length}</dd></div>
     <div><dt>Clinical exam favorites</dt><dd>{clinicalFavorites}</dd></div>
    </dl>
    <Button variant="ghost" onClick={openProgress}>Progress <ArrowRight aria-hidden="true"/></Button>
   </section>
  </div>
 </div>;
}
