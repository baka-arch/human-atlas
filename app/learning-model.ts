import type {Atlas,Concept,Part} from './anatomy';

// Deliberately disjoint concepts. A concept with members in several systems is
// excluded from the question bank. Names and mesh memberships come from the atlas.
const pilot = ['FMA9611','FMA24485','FMA9708','FMA24476','FMA24479','FMA13303','FMA23463','FMA23466',
 'FMA7148','FMA7198','FMA7131','FMA14544','FMA7206','FMA7394','FMA15900','FMA7196'];
const spellings:Record<string,string[]>={FMA7131:['oesophagus'],FMA24485:['kneecap']};
export const source='https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html';
export interface Card extends Concept {system:string;aliases:string[]}
export function catalogue(atlas:Atlas):Card[]{
 if(atlas.version!=='BodyParts3D 4.0')return [];
 const parts=new Map(atlas.parts.map(p=>[p.id,p]));
 return pilot.flatMap(id=>{
  const c=atlas.concepts.find(c=>c.id===id);
  if(!c||!c.elements.length||!c.elements.every(id=>parts.has(id)))return [];
  const systems=new Set(c.elements.map(id=>parts.get(id)!.system));
  return systems.size===1?[{...c,system:[...systems][0],aliases:spellings[id]??[]}]:[];
 });
}
export type Mode='Practice'|'Examination'|'Revision';
export interface Question {target:string;options:string[];answer:string;flag:boolean;checked:boolean}
export interface Session {id:string;mode:Mode;typed:boolean;questions:Question[];index:number;deadline:number|null;finished:boolean}
export interface Result {id:string;date:number;mode:Mode;items:{target:string;outcome:'correct'|'incorrect'|'unanswered'}[]}
export interface Progress {version:1;bookmarks:string[];favorites:string[];history:Result[]}
export const empty=():Progress=>({version:1,bookmarks:[],favorites:[],history:[]});
const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
export const correct=(q:Question,card:Card)=>[card.name,...card.aliases].some(s=>normalize(s)===normalize(q.answer));
export function shuffle<T>(input:T[]):T[]{
 const out=[...input];
 for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
 return out;
}
export function available(c:Card,parts:Map<string,Part>,chunks:readonly string[],visible:readonly string[],removed:Set<string>,isolated:string[]|null,plane:boolean){
 return !plane&&c.elements.every(id=>{const p=parts.get(id);return p&&chunks[p.chunk]==='resident'&&!removed.has(id)&&visible.includes(p.system)&&(!isolated||isolated.includes(id));});
}
export function missed(progress:Progress,id:string){return progress.history.reduce((n,r)=>n+r.items.filter(i=>i.target===id&&i.outcome==='incorrect').length,0);}
export function questions(cards:Card[],eligible:Card[],count:number,system:string,progress:Progress,mode:Mode,typed:boolean){
 if(!Number.isInteger(count)||count<1)return [];
 const pool=shuffle(eligible.filter(c=>system==='Mixed'||c.system===system));
 if(mode==='Revision')pool.sort((a,b)=>missed(progress,b.id)-missed(progress,a.id));
 const result:Question[]=[];
 for(const card of pool){
  if(mode==='Revision'&&!missed(progress,card.id))continue;
  const seen=new Set([card.name,...card.aliases].map(normalize));
  const options=[card.id];
  for(const d of shuffle(cards)){
   const names=[d.name,...d.aliases].map(normalize);
   if(d.system!==card.system||names.some(n=>seen.has(n))||d.elements.some(id=>card.elements.includes(id)))continue;
   names.forEach(n=>seen.add(n));options.push(d.id);
   if(options.length===4)break;
  }
  if(!typed&&options.length<3)continue;
  result.push({target:card.id,options:shuffle(options),answer:'',flag:false,checked:false});
  if(result.length===count)break;
 }
 return result;
}
export function score(session:Session,cards:Card[]):Result{
 return {id:session.id,date:Date.now(),mode:session.mode,items:session.questions.map(q=>({target:q.target,
  outcome:(!q.answer.trim()||(session.mode!=='Examination'&&!q.checked))?'unanswered':correct(q,cards.find(c=>c.id===q.target)!)?'correct':'incorrect'}))};
}
const modes=['Practice','Examination','Revision'];
export function readProgress(raw:string|null,cards:Card[],libraryIds=new Set(cards.map(c=>c.id))):Progress{
 const ids=new Set(cards.map(c=>c.id));
 try{
  const p=JSON.parse(raw??'null');
  if(p?.version!==1)return empty();
  const list=(v:unknown)=>Array.isArray(v)?[...new Set<string>(v.filter(id=>libraryIds.has(id)))]:[];
  const history:Result[]=Array.isArray(p.history)?p.history.filter((r:Result)=>r&&typeof r.id==='string'&&Number.isSafeInteger(r.date)&&modes.includes(r.mode)&&Array.isArray(r.items)&&r.items.length>0&&r.items.length<=cards.length&&r.items.every(i=>i&&ids.has(i.target)&&['correct','incorrect','unanswered'].includes(i.outcome))).slice(-200):[];
  return {version:1,favorites:list(p.favorites),bookmarks:list(p.bookmarks),history};
 }catch{return empty();}
}
export function readSession(raw:string|null,cards:Card[]):Session|null{
 try{
  const data=JSON.parse(raw??'null'),s:Session=data?.session;
  if(data?.version!==1||!s||typeof s.id!=='string'||!modes.includes(s.mode)||typeof s.typed!=='boolean'||typeof s.finished!=='boolean'||
    !(s.deadline===null||Number.isSafeInteger(s.deadline))||!Array.isArray(s.questions)||!s.questions.length||s.questions.length>cards.length||
    !Number.isInteger(s.index)||s.index<0||s.index>=s.questions.length)return null;
  const ids=new Set(cards.map(c=>c.id));
  if(new Set(s.questions.map(q=>q.target)).size!==s.questions.length||!s.questions.every(q=>ids.has(q.target)&&Array.isArray(q.options)&&q.options.includes(q.target)&&new Set(q.options).size===q.options.length&&q.options.every(id=>ids.has(id))&&typeof q.answer==='string'&&typeof q.flag==='boolean'&&typeof q.checked==='boolean'))return null;
  return s;
 }catch{return null;}
}
