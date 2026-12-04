// Self-scored clinical quiz items, generated at run time from the documented corpora only:
// clues are William Boericke's 1927 keynotes (app/bhms-pathology-data.ts) with their printed
// pages, hints come from H. C. Allen's 1899 remedy headings (app/allen-remedies.ts) or from
// Boericke's 1927 Modalities paragraph, each cited. The prompt and hint templates below were
// written for this project on 2026-12-04 (AI-assisted, see CONTENT-PROVENANCE.md) and replace
// the former prompt of unknown authorship. Historical homeopathic teaching for BHMS study:
// a correct answer reflects the historical text, not clinical efficacy.

import type {ContentProvenance,SourceCitation} from './content-provenance';
import type {Pathology,Remedy} from './bhms-pathology-data';
import type {AllenRemedy} from './allen-remedies';

export interface QuizClue extends ContentProvenance{text:string}
export interface QuizHint extends ContentProvenance{text:string}
export interface QuizItem{
 id:string;
 pathology:string;
 prompt:string;
 clues:QuizClue[];
 hint:QuizHint;
 answer:Remedy;
}

/** Placeholder that stands for the remedy's own name inside a quoted clue. */
export const MASK='[remedy]';

const PROMPTS=[
 (p:string)=>`Boericke's 1927 manual is drawn on here for ${p}. Which remedy's section contains these lines?`,
 (p:string)=>`These lines are quoted from one remedy's section in Boericke (1927), listed in this atlas under ${p}. Name the remedy.`,
 (p:string)=>`Under ${p}, which remedy does Boericke's 1927 text describe in the lines below?`,
];

/** Hide the remedy's name (and its leading word) where a clue quotes it, so the clue stays fair. */
export function maskName(text:string,name:string):string{
 const words=name.replace(/\(.*?\)/g,' ').split(/\s+/).filter(w=>w.length>=4);
 let out=text;
 for(const w of words)out=out.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`,'gi'),MASK);
 return out;
}

function firstClause(text:string):string{
 const clause=text.split(/;\s*/)[0].trim();
 return clause.length>110?clause.slice(0,107).replace(/\s+\S*$/,'')+'…':clause;
}

/** Builds the hint, preferring cited historical facts over a project-generated letter clue. */
/** True when a common name would give the answer away (shares a name word's first five letters). */
function revealsName(common:string,name:string):boolean{
 const c=common.toLowerCase();
 return name.split(/[\s()]+/).some(w=>w.length>=5&&c.includes(w.slice(0,5).toLowerCase()));
}

export function quizHint(remedy:Remedy,allen?:AllenRemedy):QuizHint{
 if(allen?.common&&!revealsName(allen.common,remedy.name)&&!revealsName(allen.common,allen.name)){
  const page=allen.source?.page?.split('–')[0];
  const source:SourceCitation|undefined=allen.source&&{...allen.source,page};
  const family=allen.family?`, family ${allen.family}`:'';
  return {text:`Allen (1899) heads this remedy with the common name ${allen.common}${family}.`,source,kind:'historical-homeopathy'};
 }
 if(remedy.modalities&&remedy.modalitiesSource)
  return {text:`Its 1927 Modalities paragraph opens: “${maskName(firstClause(remedy.modalities),remedy.name)}”.`,source:remedy.modalitiesSource,kind:'historical-homeopathy'};
 const words=remedy.name.replace(/\(.*?\)/g,'').trim().split(/\s+/);
 return {text:`The answer has ${words.length} word${words.length===1?'':'s'} and begins with “${words[0][0]}”.`};
}

export function buildQuiz(pathologies:Pathology[],allenLookup:(name:string)=>AllenRemedy|undefined):QuizItem[]{
 let n=0;
 return pathologies.flatMap(p=>p.remedies.map(r=>{
  const clues=r.keynotes.slice(0,3).map((k,i)=>({text:maskName(k,r.name),source:r.keynoteSources?.[i],kind:'historical-homeopathy' as const}));
  return {id:`${p.name}::${r.name}`,pathology:p.name,prompt:PROMPTS[n++%PROMPTS.length](p.name),clues,hint:quizHint(r,allenLookup(r.name)),answer:r};
 }));
}
