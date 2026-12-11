#!/usr/bin/env node
// Rebuilds app/bhms-pathology-data.ts from sources/boericke-1927/pathology-selection.json and
// the OCR text of W. Boericke, Pocket Manual of Homoeopathic Materia Medica, 9th ed.
// (Philadelphia: Boericke & Runyon, 1927), William Boericke's materia medica section only.
//
//   node scripts/build-boericke-1927.mjs            write app/bhms-pathology-data.ts and the report
//   node scripts/build-boericke-1927.mjs --check    fail if the committed output is stale
//
// Rules: every keynote, modality and relationship line is copied from the 1927 section of the
// same remedy, with the printed page it starts on. Selected keynotes must occur verbatim in
// that section (after the mechanical OCR corrections below). Nothing comes from the replaced
// file except organ names, aliases and pathology names. Pathology summaries come from
// sources/pathology-summaries/summaries.json (Phase 4b): original modern medical wording with
// cited US federal sources, kept apart from the historical homeopathic text and not reviewed.
import {readFileSync,writeFileSync} from 'node:fs';
import {EDITION,HEADINGS,SOURCE_SHA256,WORK,beforeRelationship,loadSource,sectionLines,sectionText,sentences} from './boericke-1927-text.mjs';

const SELECTION='sources/boericke-1927/pathology-selection.json';
const OUT='app/bhms-pathology-data.ts';
const REPORT='sources/boericke-1927/BUILD-REPORT.md';
const SUMMARIES='sources/pathology-summaries/summaries.json';

// Mechanical OCR corrections, each checked against the scan. [OCR reading, printed reading].
export const OCR_FIXES=[
 ['[Coust.J','[Caust.]'],          // Nux vomica Modalities, p. 478
 ['[CaZc.]','[Calc.]'],            // Lachesis Modalities, p. 390
 ['(Edema of labia','Œdema of labia'], // Apis Female, p. 63
 ['Dysmenorrhcea','Dysmenorrhœa'], // Apis Female, p. 63
 ['Hydrsemia','Hydræmia'],         // Natrum muriaticum Fever, p. 462
 ['Calcar, and Sulphur. lod.','Calcar. and Sulphur. Iod.'], // Lycopodium Relationship, p. 412
 ['Aeon.','Acon.'],                // Bryonia p. 135, Belladonna p. 115, Sulphur p. 623 Relationship
 ['Calc, fluor.','Calc. fluor.'],  // Rhus toxicodendron Relationship, p. 555
 ['Acet, ac.','Acet. ac.'],        // Lachesis Relationship, p. 390
];
// Checked and kept as printed: "mentsrual" (Argentum nitricum Modalities, p. 75) and "[Mure.]"
// (Lachesis Relationship, p. 390) are misprints in the 1927 book itself.
// Readings that look like OCR slips (ligatures, misread brackets and abbreviations). Listed in
// the report for proofreading against the scan; not changed until checked.
const SUSPECT=/\(Edema|[A-Za-z]*(?:sem|hce|scea)[a-z]*|\bAeon\.|\blod\.|\b(?:Calc|Acet), [a-z]|\.J\b|[a-z][A-Z][a-z]*\.\]/g;
// Relationship rows of the replaced file, kept as keys (they are the remedies the panel shows).
const RELATIONSHIP_KEYS=['Nux Vomica','Arsenicum Album','Antimonium Tartaricum','Pulsatilla','Lycopodium','Bryonia Alba','Belladonna',
 'Hepar Sulphuris','Sulphur','Ipecacuanha','Sepia Officinalis','Phosphorus','China Officinalis','Rhus Toxicodendron','Mercurius Solubilis',
 'Aconitum Napellus','Calcarea Carbonica','Natrum Muriaticum','Ignatia Amara','Lachesis Mutus'];
// Whole words that end a list; any other final "X." is an abbreviation and keeps its stop.
const WHOLE_NAMES=new Set(['Alcohol','Aloe','Apis','Arsenic','Badiaga','Carbo','Cepa','China','Coffea','Cuprum','Ferrum','Graphites','Heat','Hepar','Nux','Opium','Rhus','Salamandra','Salt','Secale','Sepia','Silica','Sulphur','Thuja']);
const LABELS={complementary:/^Complementary/,inimical:/^(?:Inimical|Incompatible)/,antidotes:/^Antidote/};

const fix=t=>OCR_FIXES.reduce((s,[a,b])=>s.split(a).join(b),t);
const pageOf=(pages,a,b)=>{const p=pages[a],q=pages[Math.max(a,b-1)];return p===q?String(p):`${p}–${q}`;};

function section(lines,name){
 const h=HEADINGS[name];
 if(!h)return null;
 const sec=sectionLines(lines,h);
 if(!sec)return null;
 const {text,pages}=sectionText(sec);
 return {heading:h,text,pages,first:sec[0].page,last:sec.at(-1).page};
}

// "Modalities.-Worse, ... Better, ..." up to the next rubric.
function modalities(sec){
 const m=/Modalities\.\s?-+\s?/.exec(sec.text);
 if(!m)return null;
 const a=m.index+m[0].length;
 const rest=sec.text.slice(a);
 const end=rest.search(/\s(?:(?:Relationship|Dose)\.\s?-|(?:Compare|Complementary|Antidotes?|Inimical|Incompatible)\s*:)/);
 const b=a+(end<0?rest.length:end);
 return {text:fix(sec.text.slice(a,b).trim()),raw:sec.text.slice(a,b).trim(),page:pageOf(sec.pages,a,b)};
}

// Complementary, inimical/incompatible and antidote lists from the Relationship paragraph.
// Each list runs to the end of its sentence; items are kept as printed (abbreviations included).
function relationships(sec){
 // The OCR lost some "Relationship.-" labels; then the lists start after the Modalities paragraph.
 const m=/Relationship\.\s?-+\s?/.exec(sec.text)??/Modalities\.\s?-+\s?/.exec(sec.text);
 if(!m)return null;
 const a=m.index+m[0].length;
 // Some sections print their lists after the Dose paragraph (Belladonna), so read to the section end.
 const b=sec.text.length;
 const out={};let lo=Infinity,hi=-1;
 const para=sec.text.slice(a,b);
 const re=/(?<!Chemical )(Complementary(?: to)?\s*:?|Inimical\s*:|Incompatible\s*:|Antidotes?(?: to [A-Z][a-z]+)?\s*:)\s*/g;let x;
 while((x=re.exec(para))){
  const key=Object.entries(LABELS).find(([,r])=>r.test(x[0]))[0];
  const from=x.index+x[0].length;
  // The list ends where a new label starts or at the first full stop that follows a whole word
  // (an abbreviation such as "Coff." continues the list when a ";" follows).
  let end=para.length;
  const stop=/(?:Compare|Complementary|Inimical|Incompatible|(?:Chemical )?Antidotes?(?: to [A-Z][a-z]+)?|Similar|Follows|Non-Homoeopathic|Dose)\b\s*:?|[a-z]{3,}\.(?=\s+[A-Z])(?!\s*;)/g;stop.lastIndex=from;
  const s=stop.exec(para);
  if(s)end=s[0].endsWith('.')?s.index+s[0].length:s.index;
  const items=fix(para.slice(from,end)).trim().split(/;\s*|(?<=\.)\s+(?=\[?[A-Z][a-z]*\.)/).map(t=>t.trim()).filter(Boolean);
  // The list's closing full stop is not part of a whole (unabbreviated) name.
  const last=items.length-1;if(/^[A-Z][a-z]+\.$/.test(items[last])&&WHOLE_NAMES.has(items[last].slice(0,-1)))items[last]=items[last].slice(0,-1);
  if(!items.length)continue;
  (out[key]??=[]).push(...items);
  lo=Math.min(lo,a+x.index);hi=Math.max(hi,a+end);
 }
 if(hi<0)return null;
 return {...out,page:pageOf(sec.pages,lo,hi),raw:sec.text.slice(lo,hi)};
}

export function build(){
 const {hash,lines}=loadSource();
 const selection=JSON.parse(readFileSync(SELECTION,'utf8'));
 const summaries=loadSummaries(selection);
 const sections=new Map(),warnings=[],dropped=[];
 const get=name=>{if(!sections.has(name))sections.set(name,section(lines,name));return sections.get(name);};
 let keynotes=0,entries=0;
 const organs=selection.organs.map(o=>({organ:o.organ,aliases:o.aliases,pathologies:o.pathologies.map(p=>{
  const remedies=[];
  for(const r of p.remedies){
   const sec=get(r.name);
   if(!sec||!r.keynotes.length){dropped.push(`${o.organ} / ${p.name} / ${r.name}${sec?'':' (no section in the 1927 materia medica)'}`);continue;}
   const body=beforeRelationship(sec.text);
   const lines_=r.keynotes.map(k=>{
    const i=body.indexOf(k);
    if(i<0)throw new Error(`${r.name}: selected keynote not found verbatim in its 1927 section: ${k}`);
    return {text:fix(k),raw:k,page:pageOf(sec.pages,i,i+k.length)};
   });
   const mod=modalities(sec);
   remedies.push({name:r.name,heading:sec.heading,keynotes:lines_,modalities:mod,first:sec.first,last:sec.last});
   keynotes+=lines_.length;entries++;
  }
  return {name:p.name,...summaries.get(`${o.organ} / ${p.name}`),remedies};
 })}));
 const rels={};
 for(const name of RELATIONSHIP_KEYS){
  const sec=get(name);
  const r=sec&&relationships(sec);
  if(!r||!(r.complementary||r.inimical||r.antidotes)){warnings.push(`${name}: no complementary, inimical or antidote list in the 1927 Relationship paragraph`);continue;}
  const [a,b=a]=r.page.split('–').map(Number);
  if(a<sec.first||b>sec.last)throw new Error(`${name}: relationship page ${r.page} outside its section ${sec.first}–${sec.last}`);
  rels[name]={...r,heading:sec.heading};
 }
 const suspects=new Map();
 const scan=(t,where)=>{for(const m of t.matchAll(SUSPECT)){if(/^(?:semi|basement)$|resembl/.test(m[0]))continue;const k=m[0];suspects.set(k,[...new Set([...(suspects.get(k)??[]),where])]);}};
 for(const o of organs)for(const p of o.pathologies)for(const r of p.remedies){r.keynotes.forEach(k=>scan(k.text,`${r.name} p. ${k.page}`));if(r.modalities)scan(r.modalities.text,`${r.name} modalities p. ${r.modalities.page}`);}
 for(const [n,r] of Object.entries(rels))for(const k of ['complementary','inimical','antidotes'])(r[k]??[]).forEach(t=>scan(t,`${n} relationships p. ${r.page}`));
 const used=OCR_FIXES.filter(([a])=>[...organs.flatMap(o=>o.pathologies.flatMap(p=>p.remedies.flatMap(r=>[...r.keynotes.map(k=>k.raw),r.modalities?.raw??'']))),...Object.values(rels).map(r=>r.raw)].some(t=>t.includes(a)));
 if(used.length!==OCR_FIXES.length)throw new Error('OCR correction no longer matches: '+OCR_FIXES.filter(f=>!used.includes(f)).map(f=>f[0]).join(', '));
 return {hash,organs,rels,keynotes,entries,dropped,warnings,suspects};
}

// Phase 4b summaries: one per selected pathology, matched by organ and name, each with at least
// one cited source whose licence is recorded. Fails on any missing, extra or uncited entry.
export function loadSummaries(selection){
 const data=JSON.parse(readFileSync(SUMMARIES,'utf8'));
 const keys=selection.organs.flatMap(o=>o.pathologies.map(p=>`${o.organ} / ${p.name}`));
 const out=new Map();
 for(const p of data.pathologies){
  const key=`${p.organ} / ${p.name}`;
  if(!keys.includes(key))throw new Error(`summary for unknown pathology: ${key}`);
  if(out.has(key))throw new Error(`duplicate summary: ${key}`);
  if(!p.summary?.trim()||!p.sources?.length)throw new Error(`summary or sources missing: ${key}`);
  const sources=p.sources.map(id=>{
   const s=data.sources[id];
   if(!s||!data.licences[s.licence])throw new Error(`${key}: source ${id} missing or without a licence record`);
   if(!/^https:\/\/(medlineplus\.gov|www\.niddk\.nih\.gov|www\.cdc\.gov|womenshealth\.gov)\//.test(s.url))throw new Error(`${key}: source ${id} is not on an approved public-domain host`);
   return {work:s.title,edition:`${s.publisher.startsWith('MedlinePlus')?'MedlinePlus (NLM)':s.publisher.replace(/ \(NIH\)$/,'')}, ${s.dated}`,url:s.url};
  });
  out.set(key,{summary:p.summary,summarySources:sources});
 }
 const missing=keys.filter(k=>!out.has(k));
 if(missing.length)throw new Error(`pathologies without a summary: ${missing.join('; ')}`);
 return out;
}

const q=s=>`'${s.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}'`;
const pageRange=(a,b)=>a===b?String(a):`${a}–${b}`;

function render({hash,organs,rels}){
 const relRows=Object.entries(rels).map(([name,r])=>`  ${q(name)}: {${['complementary','inimical','antidotes'].filter(k=>r[k]).map(k=>`${k}: [${r[k].map(q).join(', ')}]`).join(', ')}, source: b(${q(r.page)})},`).join('\n');
 const remedy=r=>`          {
            name: ${q(r.name)},
            kind: H,
            source: b(${q(pageRange(r.first,r.last))}),
            keynotes: [
${r.keynotes.map(k=>`              ${q(k.text)},`).join('\n')}
            ],
            keynoteSources: [${r.keynotes.map(k=>`b(${q(k.page)})`).join(', ')}],
            modalities: ${r.modalities?q(r.modalities.text):"''"},${r.modalities?`\n            modalitiesSource: b(${q(r.modalities.page)}),`:''}
          },`;
 const organ=o=>`  {
    organ: ${q(o.organ)},
    aliases: [${o.aliases.map(q).join(', ')}],
    pathologies: [
${o.pathologies.map(p=>`      {
        name: ${q(p.name)},
        kind: M,
        summary:
          ${q(p.summary)},
        summarySources: [
${p.summarySources.map(s=>`          {work: ${q(s.work)}, edition: ${q(s.edition)}, url: ${q(s.url)}},`).join('\n')}
        ],
        remedies: [${p.remedies.length?'\n'+p.remedies.map(remedy).join('\n')+'\n        ':''}],
      },`).join('\n')}
    ],
  },`;
 return `// GENERATED by scripts/build-boericke-1927.mjs from sources/boericke-1927/pathology-selection.json
// and sources/pathology-summaries/summaries.json.
// Do not edit by hand; change the selection or the script and rebuild.
//
// Remedy keynotes, modalities and relationships: W. Boericke, ${WORK}, ${EDITION}
// (Philadelphia: Boericke & Runyon). William Boericke's materia medica section only; public
// domain. Text: OCR of the US National Library of Medicine scan (NLM 34030180R), file sha256
// ${hash.slice(0,16)}…, copied verbatim with printed pages. OCR errors may remain until proofreading.
// Historical homeopathic teaching for BHMS study only: not medical evidence, diagnosis or
// treatment advice. Medical and editorial review is pending.
//
// Pathology summaries: modern medical explanations written for this project (Phase 4b) from the
// US federal public-domain pages each one cites (see sources/pathology-summaries/). They are
// separate from the historical homeopathic text above and have not been medically reviewed.

import type {ContentProvenance,SourceCitation} from './content-provenance';

/** Source fields are optional and stay empty until a record is traced or reviewed. */
export interface Remedy extends ContentProvenance {
  name: string;
  keynotes: string[];
  /** Page of each keynote, index-aligned with keynotes. */
  keynoteSources?: SourceCitation[];
  modalities: string;
  modalitiesSource?: SourceCitation;
  /** Complementary/inimical/antidote relationships per Boericke. */
  relationships?: {complementary?: string[]; inimical?: string[]; antidotes?: string[]; source?: SourceCitation};
}

const b = (page: string): SourceCitation => ({work: ${q(WORK)}, edition: ${q(EDITION)}, page});
const H = 'historical-homeopathy' as const;
const M = 'modern-medical' as const;

// Relationship lists as printed in the 1927 Relationship paragraphs ("Inimical" includes
// Boericke's "Incompatible"). Remedy names keep Boericke's abbreviations.
export const REMEDY_RELATIONSHIPS: Record<string, NonNullable<Remedy['relationships']>> = {
${relRows}
};

export interface Pathology extends ContentProvenance {
  name: string;
  /** Modern medical explanation, original wording; not medically reviewed. */
  summary: string;
  /** Public-domain sources consulted for the summary. */
  summarySources?: SourceCitation[];
  remedies: Remedy[];
}

export interface OrganClinical {
  organ: string;
  aliases: string[];
  pathologies: Pathology[];
}

export const BHMS_PATHOLOGY: OrganClinical[] = [
${organs.map(organ).join('\n')}
];
`;
}

function report(r){
 const total=r.organs.reduce((s,o)=>s+o.pathologies.length,0);
 const empty=r.organs.flatMap(o=>o.pathologies.filter(p=>!p.remedies.length).map(p=>`${o.organ} / ${p.name}`));
 return `# Boericke 1927 build report

Generated by \`node scripts/build-boericke-1927.mjs\`. Source OCR sha256 \`${SOURCE_SHA256}\`.

- Organs ${r.organs.length}, pathologies ${total}, remedy entries ${r.entries} (previously 155), keynotes ${r.keynotes} (previously 620).
- Relationship rows ${Object.keys(r.rels).length} (previously 20).
- Pathologies left without remedies: ${empty.length?empty.join('; '):'none'}.

## Dropped remedy entries (${r.dropped.length})

No 1927 line matched any of the entry's old keynotes closely enough, or the remedy has no section.

${r.dropped.map(d=>`- ${d}`).join('\n')||'None.'}

## Warnings (${r.warnings.length})

${r.warnings.map(w=>`- ${w}`).join('\n')||'None.'}

## Suspected OCR slips (${r.suspects.size})

Shown as printed in the OCR. Check each against the scan before adding a correction.

${[...r.suspects].map(([k,w])=>`- \`${k}\`: ${w.join('; ')}`).join('\n')||'None.'}

## OCR corrections (${OCR_FIXES.length})

${OCR_FIXES.map(([a,b])=>`- \`${a}\` → \`${b}\``).join('\n')||'None.'}
`;
}

if(import.meta.url===`file://${process.argv[1]}`){
const result=build();
const ts=render(result),md=report(result);
if(process.argv.includes('--check')){
 const stale=[[OUT,ts],[REPORT,md]].filter(([f,t])=>{try{return readFileSync(f,'utf8')!==t;}catch{return true;}}).map(([f])=>f);
 if(stale.length){console.error(`Stale Boericke 1927 output: ${stale.join(', ')}. Run node scripts/build-boericke-1927.mjs`);process.exit(1);}
 console.log(`Boericke 1927 output is current: ${result.entries} remedy entries, ${result.keynotes} keynotes.`);
}else{
 writeFileSync(OUT,ts);writeFileSync(REPORT,md);
 console.log(`Wrote ${OUT}: ${result.entries} remedy entries, ${result.keynotes} keynotes, ${Object.keys(result.rels).length} relationship rows. ${result.warnings.length} warnings.`);
}
}
