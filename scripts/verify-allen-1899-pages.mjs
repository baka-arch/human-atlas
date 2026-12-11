#!/usr/bin/env node
// Checks every page cited in the Allen 1899 corpus against the scan PDF.
//
//   node scripts/verify-allen-1899-pages.mjs <path/to/keynotescharacte00alle.pdf>
//
// The PDF (Internet Archive item keynotescharacte00alle) is never committed. Its text layer is
// read with pdftotext, one PDF leaf per page; printed page N is leaf N + 6, which the folios
// confirm. Each record is checked in its raw OCR form (before the listed OCR corrections) so
// that corrections do not count against it: characteristic lines, footnotes, every
// Aggravation, Amelioration and Relation paragraph, and each remedy's heading descriptor.
//
// Outcome per record:
//   verified    at least 85% (75% is listed as low agreement) of its content words are on its cited page (with the next page,
//               for text that runs over a page break), more than on any neighbouring page
//   ambiguous   verified on its page, but a neighbouring page holds as many of its words
//   unverified  fewer than 3 content words, and not all of them are on the cited page
//   rejected    under 75% of its words on the cited page (including no match at all), or a
//               neighbouring page matches better by both words and word pairs.
//               Any rejected record fails the run.
// The full list of ambiguous, unverified and rejected records is written to
// sources/allen-1899/PAGE-VERIFICATION.md.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {build} from './build-allen-1899.mjs';

const OFFSET=6,MIN_AGREEMENT=0.75,LOW_AGREEMENT=0.85,OUT='sources/allen-1899/PAGE-VERIFICATION.md';
const pdf=process.argv[2];
if(!pdf){console.error('usage: node scripts/verify-allen-1899-pages.mjs <keynotescharacte00alle.pdf>');process.exit(2);}

const words=t=>(t.toLowerCase().match(/[a-z]{3,}/g)??[]);
const pairs=t=>{const w=words(t);return new Set(w.slice(1).map((x,i)=>w[i]+' '+x));};
const leaves=execFileSync('pdftotext',[pdf,'-'],{maxBuffer:64<<20}).toString().split('\f');
const page=n=>leaves[n+OFFSET-1]??'';
const PAIRS=new Map(),VOCAB=new Map();
for(let n=1;n<=leaves.length-OFFSET;n++){PAIRS.set(n,pairs(page(n)));VOCAB.set(n,new Set(words(page(n))));}
const folios=leaves.filter((leaf,i)=>{const last=leaf.trim().split('\n').at(-1)?.trim();return last===String(i+1-OFFSET);}).length;

const {remedies}=build(readFileSync('sources/allen-1899/keynotescharacte00alle_djvu.txt','utf8'));
const records=[];
for(const r of remedies){
 // descriptor: the common name only; formulas and ligature family names differ between OCR layers
 if(r.rawDescriptor)records.push({remedy:r.name,kind:'descriptor',page:r.page,raw:r.rawDescriptor.split(/\.\s/)[0]});
 for(const x of r.symptoms)records.push({remedy:r.name,kind:x.footnote?'footnote':'line',page:x.page,raw:x.raw});
 for(const [kind,list] of [['aggravation',r.worse],['amelioration',r.better],['relation',r.relation]])
  for(const x of list)records.push({remedy:r.name,kind,page:x.page,raw:x.raw});
}

// Content words: three or more letters, leaving out remedy abbreviations such as "Puls." whose
// OCR differs between the two text layers.
const content=t=>(t.replace(/\b[A-Z][a-z]{0,6}\.(?: ?[a-z]{1,4}\.)?/g,' ').toLowerCase().match(/[a-z]{3,}/g)??[]);
const agree=(w,pages)=>w.length?w.filter(x=>pages.some(n=>VOCAB.get(n)?.has(x))).length/w.length:0;
const result={verified:[],low:[],ambiguous:[],unverified:[],rejected:[]};
for(const rec of records){
 const p=rec.page,w=content(rec.raw),b=pairs(rec.raw);
 const here=Math.max(agree(w,[p]),agree(w,[p,p+1]));
 const herePairs=[...b].filter(x=>PAIRS.get(p)?.has(x)||PAIRS.get(p+1)?.has(x)).length;
 const others=[p-2,p-1,p+2,p+3].map(n=>({n,a:agree(w,[n]),pairs:[...b].filter(x=>PAIRS.get(n)?.has(x)).length}));
 const rival=others.reduce((m,o)=>o.a>m.a||o.a===m.a&&o.pairs>m.pairs?o:m);
 Object.assign(rec,{agreement:here,rival:rival.n,rivalAgreement:rival.a});
 if(w.length<3){(w.length&&here===1?result.verified:result.unverified).push(rec);continue;}
 if(here<MIN_AGREEMENT||rival.a>here&&rival.pairs>herePairs)result.rejected.push(rec);
 else if(rival.a>=here)result.ambiguous.push(rec);
 else (here<LOW_AGREEMENT?result.low:result.verified).push(rec);
}

const byKind=list=>Object.entries(list.reduce((m,r)=>(m[r.kind]=(m[r.kind]??0)+1,m),{})).map(([k,n])=>`${k} ${n}`).join(', ')||'none';
const row=r=>`| ${r.remedy} | ${r.kind} | ${r.page} | ${(r.agreement*100).toFixed(0)}% | p. ${r.rival}: ${(r.rivalAgreement*100).toFixed(0)}% | ${r.raw.slice(0,80).replace(/\|/g,'/')} |`;
const table=(title,list,note)=>`## ${title} (${list.length})\n\n${note}\n\n${list.length?`| Remedy | Record | Page | Words on page | Best other page | OCR text (start) |\n| --- | --- | --- | --- | --- | --- |\n${list.map(row).join('\n')}`:'None.'}\n`;
const summary=`Records: ${records.length}. Verified: ${result.verified.length}. Verified with low agreement: ${result.low.length}. Ambiguous: ${result.ambiguous.length}. Unverified: ${result.unverified.length}. Rejected: ${result.rejected.length}.`;
writeFileSync(OUT,`# Allen 1899 page verification

Generated by \`node scripts/verify-allen-1899-pages.mjs <pdf>\` against the scan PDF of Internet Archive item keynotescharacte00alle (sha256 dde7a28e…a0). Printed page = PDF leaf − ${OFFSET}; folios matching that rule: ${folios}.

${summary}

- Verified by kind: ${byKind(result.verified)}.
- Ambiguous by kind: ${byKind(result.ambiguous)}.

The check compares OCR with OCR of the same scan, so it confirms where each record sits, not that its wording was proofread.

${table('Rejected',result.rejected,'Under 75% of words on the cited page, or a better match on a neighbouring page. The run fails while any remain.')}
${table('Verified with low agreement',result.low,'On the cited page and on no neighbouring page as well, but only 75–85% of words match: OCR noise in short lines. Proofread first.')}
${table('Ambiguous',result.ambiguous,'Matched on the cited page, but a neighbouring page holds as many of its words, usually because the wording is short or repeats.')}
${table('Unverified',result.unverified,'Fewer than 3 content words, and not all of them are on the cited page in the PDF text layer.')}`);
console.log(summary);
console.log(`Folios matching leaf-${OFFSET}: ${folios}. Details: ${OUT}`);
for(const r of result.rejected.slice(0,20))console.log(`  rejected p. ${r.page} (${(r.agreement*100).toFixed(0)}%, p. ${r.rival} ${(r.rivalAgreement*100).toFixed(0)}%) ${r.remedy} ${r.kind}: ${r.raw.slice(0,70)}`);
process.exit(result.rejected.length?1:0);
