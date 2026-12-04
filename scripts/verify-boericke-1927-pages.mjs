#!/usr/bin/env node
// Checks every page cited in the Boericke 1927 records of app/bhms-pathology-data.ts against
// the scan PDF of the NLM copy (NLM 34030180R).
//
//   node scripts/verify-boericke-1927-pages.mjs <path/to/pocket-manual-1927.pdf>
//
// The PDF is never committed. The run first checks the scan's identity (sha256, page count and
// the NLM title and edition metadata) and stops on any other file. Its text layer is read with
// pdftotext, one PDF leaf per page; the leaf offset of printed page 1 is found from the folios.
//
// Every keynote, Modalities paragraph and Relationship list is checked in its raw OCR form
// (before the listed OCR corrections). Content words on a page include words the printer split
// with an end-of-line hyphen, rejoined. Outcome per record, as in verify-allen-1899-pages.mjs:
//   verified    at least 85% of its content words are on its cited page (with the next page for
//               text that runs over a page break), more than on any neighbouring page
//   low         as verified, but only 75-85%: OCR noise; proofread first
//   ambiguous   at least 75% on its page, but a neighbouring page holds as many of its words
//   unverified  fewer than 3 content words, and not all of them are on the cited page
//   rejected    under 75% of its words on the cited page, a neighbouring page that matches better
//               by both words and word pairs, or a page outside its remedy's section.
// Section boundaries are derived from the PDF alone: a section runs from the page that prints
// its centred heading to the page that prints the next centred heading. Any rejected record
// fails the run. Results go to sources/boericke-1927/PAGE-VERIFICATION.md.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {build} from './build-boericke-1927.mjs';

const SCAN_SHA256='e1315fa621842a7aec702b6453111125ca32c161461f751674ed34f7b3681f4d',SCAN_PAGES=1064;
const MIN=0.75,LOW=0.85,OUT='sources/boericke-1927/PAGE-VERIFICATION.md';
const pdf=process.argv[2];
if(!pdf){console.error('usage: node scripts/verify-boericke-1927-pages.mjs <pocket-manual-1927.pdf>');process.exit(2);}

// 1. Scan identity.
const hash=createHash('sha256').update(readFileSync(pdf)).digest('hex');
const info=execFileSync('pdfinfo',[pdf]).toString();
const meta=k=>(info.match(new RegExp(`^${k}:\\s*(.*)$`,'m'))?.[1]??'').trim();
const identity=[
 [hash===SCAN_SHA256,`sha256 ${hash}`],
 [+meta('Pages')===SCAN_PAGES,`${meta('Pages')} pages`],
 [/^Pocket manual of homoeopathic materia medica/i.test(meta('Title')),`title "${meta('Title')}"`],
 [/^Ninth edition, revised and enlarged/i.test(meta('Subject')),`edition "${meta('Subject')}"`],
 [/National Library of Medicine/.test(meta('Creator')+meta('Keywords')),'NLM creator'],
];
const bad=identity.filter(([ok])=>!ok);
if(bad.length){console.error('Not the verified NLM 34030180R scan: '+bad.map(([,m])=>m).join('; '));process.exit(1);}

// 2. Text layer and page offset.
const leaves=execFileSync('pdftotext',['-layout',pdf,'-'],{maxBuffer:256<<20}).toString().split('\f');
const votes=new Map();
leaves.forEach((leaf,i)=>{const l=leaf.split('\n').map(x=>x.trim()).filter(Boolean);for(const t of [l[0],l.at(-1)])for(const m of (t??'').matchAll(/(?:^|\s)(\d{1,4})(?:\s|$)/g)){const d=i+1-+m[1];if(d>=0&&d<40)votes.set(d,(votes.get(d)??0)+1);}});
const [offset,folios]=[...votes].sort((a,b)=>b[1]-a[1])[0];
const page=n=>leaves[n+offset-1]??'';
const content=t=>(t.replace(/\b[A-Z][a-z]{0,6}\.(?: ?[a-z]{1,4}\.)?/g,' ').toLowerCase().match(/[a-z]{3,}/g)??[]);
const joined=t=>t.replace(/([A-Za-z])-\s*\n\s*([a-z])/g,'$1$2');
const pairs=t=>{const w=content(t);return new Set(w.slice(1).map((x,i)=>w[i]+' '+x));};
const cache=new Map();
const P=n=>{if(!cache.has(n)){const t=page(n);cache.set(n,{vocab:new Set([...content(t),...content(joined(t))]),pairs:new Set([...pairs(t),...pairs(joined(t))])});}return cache.get(n);};

// 3. Section boundaries from the PDF: centred all-caps heading lines below the running head.
const norm=t=>t.replace(/[^A-Z]/g,'');
const headingAt=[];
for(let n=1;n<=688;n++){
 const lines=page(n).split('\n').filter(l=>l.trim());
 lines.forEach((l,j)=>{
  if(j===0||!/^\s{6,}[A-Z]/.test(l))return; // line 0 is the running head with the folio
  const caps=l.split(/[a-z(]/)[0].trim();
  if(/[a-z]/.test(l)&&caps.length<6||!/^[A-Z][A-Z .,'&=—-]{3,}$/.test(caps)||/\d/.test(caps))return;
  headingAt.push({n,j,key:norm(caps),first:norm(caps.split(/[—=-]/)[0])});
 });
}
const sectionPages=heading=>{
 const key=norm(heading);
 let i=headingAt.findIndex(h=>h.key===key||h.first===key);
 if(i<0)i=headingAt.findIndex(h=>h.key.startsWith(key));
 if(i<0)return null;
 const h=headingAt[i];
 // Skip the heading's own continuation lines (subtitle, wrapped synonym) just below it.
 const next=headingAt.slice(i+1).find(x=>!(x.n===h.n&&x.j<=h.j+3));
 return {first:h.n,last:next?next.n:h.n};
};

// 4. Records.
const {organs,rels}=build();
const records=[];
for(const o of organs)for(const p of o.pathologies)for(const r of p.remedies){
 for(const k of r.keynotes)records.push({remedy:r.name,heading:r.heading,kind:'keynote',page:k.page,raw:k.raw});
 if(r.modalities)records.push({remedy:r.name,heading:r.heading,kind:'modalities',page:r.modalities.page,raw:r.modalities.raw});
}
for(const [name,r] of Object.entries(rels))records.push({remedy:name,heading:r.heading,kind:'relationship',page:r.page,raw:r.raw});
const seen=new Set(),unique=records.filter(r=>{const k=r.kind+r.page+r.raw;return !seen.has(k)&&seen.add(k);});

const agree=(w,ns)=>w.length?w.filter(x=>ns.some(n=>P(n).vocab.has(x))).length/w.length:0;
const res={verified:[],low:[],ambiguous:[],unverified:[],rejected:[]};
const noSection=new Set();
for(const rec of unique){
 const [a,b=a]=rec.page.split('–').map(Number),w=content(rec.raw),bp=pairs(rec.raw);
 const here=Math.max(agree(w,[a]),agree(w,[a,b]),agree(w,[a,a+1]));
 const herePairs=[...bp].filter(x=>[a,b,a+1].some(n=>P(n).pairs.has(x))).length;
 const rival=[a-2,a-1,b+1,b+2].filter(n=>n>0&&(n<a||n>b+(b===a?1:0))).map(n=>({n,a:agree(w,[n]),pairs:[...bp].filter(x=>P(n).pairs.has(x)).length})).reduce((m,o)=>o.a>m.a||o.a===m.a&&o.pairs>m.pairs?o:m,{n:0,a:-1,pairs:0});
 const sec=sectionPages(rec.heading);
 if(!sec)noSection.add(rec.heading);
 const inSection=!!sec&&a>=sec.first&&b<=sec.last;
 Object.assign(rec,{agreement:here,rival:rival.n,rivalAgreement:Math.max(0,rival.a),section:sec?`${sec.first}–${sec.last}`:'not found'});
 if(!inSection){rec.why='outside section';res.rejected.push(rec);continue;}
 if(w.length<3){(w.length&&here===1?res.verified:res.unverified).push(rec);continue;}
 if(here<MIN||rival.a>here&&rival.pairs>herePairs){rec.why=here<MIN?'too few words':'better neighbour';res.rejected.push(rec);}
 else if(rival.a>=here)res.ambiguous.push(rec);
 else (here<LOW?res.low:res.verified).push(rec);
}

const byKind=list=>Object.entries(list.reduce((m,r)=>(m[r.kind]=(m[r.kind]??0)+1,m),{})).map(([k,n])=>`${k} ${n}`).join(', ')||'none';
const row=r=>`| ${r.remedy} | ${r.kind} | ${r.page} | ${r.section} | ${(r.agreement*100).toFixed(0)}% | p. ${r.rival}: ${(r.rivalAgreement*100).toFixed(0)}% | ${r.why??''} | ${r.raw.slice(0,70).replace(/\|/g,'/')} |`;
const table=(t,l,note)=>`## ${t} (${l.length})\n\n${note}\n\n${l.length?`| Remedy | Record | Page | Section (PDF) | Words on page | Best other page | Reason | OCR text (start) |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n${l.map(row).join('\n')}`:'None.'}\n`;
const summary=`Records: ${unique.length}. Verified: ${res.verified.length}. Low agreement: ${res.low.length}. Ambiguous: ${res.ambiguous.length}. Unverified: ${res.unverified.length}. Rejected: ${res.rejected.length}.`;
writeFileSync(OUT,`# Boericke 1927 page verification

Generated by \`node scripts/verify-boericke-1927-pages.mjs <pdf>\` against the scan PDF of NLM 34030180R (sha256 ${SCAN_SHA256.slice(0,8)}…${SCAN_SHA256.slice(-4)}, ${SCAN_PAGES} leaves). Printed page = PDF leaf − ${offset} (${folios} folios agree). Section boundaries come from the centred headings in the PDF text layer${noSection.size?`; headings not found: ${[...noSection].join(', ')}`:''}.

${summary}

- Verified by kind: ${byKind(res.verified)}.

The check compares the OCR text with the PDF's own text layer, so it confirms where each record sits, not that its wording was proofread.

${table('Rejected',res.rejected,'Under 75% of words on the cited page, a better neighbouring page, or a page outside the remedy\'s section. The run fails while any remain.')}
${table('Low agreement',res.low,'On the cited page and no better elsewhere, but only 75–85% of words match: OCR noise. Proofread first.')}
${table('Ambiguous',res.ambiguous,'At least 75% on the cited page, but a neighbouring page holds as many of its words, usually because the wording is short or repeats.')}
${table('Unverified',res.unverified,'Fewer than 3 content words, and not all of them are on the cited page.')}`);
console.log(summary,`Offset ${offset} (${folios} folios). Details: ${OUT}`);
for(const r of res.rejected)console.log(`  rejected ${r.remedy} ${r.kind} p. ${r.page} (section ${r.section}, ${(r.agreement*100).toFixed(0)}%): ${r.why}`);
process.exit(res.rejected.length?1:0);
