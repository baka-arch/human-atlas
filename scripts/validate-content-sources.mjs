// Generated ambience and per-record source fields: pure checks, no browser.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {DRONE_VOICES,LOFI_STEP,SOUNDSCAPES,crackleChannel,lofiEvents,rainChannels,startSoundscape} from '../app/ambient-synth.ts';
import {HISTORICAL_NOTICE,citation,contentKind,pageLabel,provenanceLabel,withoutHistorical} from '../app/content-provenance.ts';
import {ALLEN_ALIASES,ALLEN_REMEDIES,allenRemedy} from '../app/allen-remedies.ts';
import {execFileSync} from 'node:child_process';
import {BHMS_PATHOLOGY,REMEDY_RELATIONSHIPS} from '../app/bhms-pathology-data.ts';
import {REPERTORY_SUGGESTIONS} from '../app/repertory-suggestions.ts';
import {MASK,buildQuiz,maskName} from '../app/clinical-quiz.ts';
import {RASTERS,VECTORS,check as checkBrandAssets} from './build-brand-assets.mjs';
import {ANATOMY_NOTICE,EXPLANATIONS,EXPLANATION_SOURCES,SYSTEMS,explanationRecord} from '../app/anatomy.ts';

// 1. No restricted streams or remote audio anywhere in shipped source.
const shipped=[...readdirSync('app').map(f=>'app/'+f),...readdirSync('public').map(f=>'public/'+f)].filter(f=>/\.(tsx?|js|json|html)$/.test(f));
for(const file of shipped){
 const text=readFileSync(file,'utf8');
 assert.ok(!/somafm|relaxfm|streamafrica/i.test(text),'restricted stream host in '+file);
 assert.ok(!/new Audio\(|\.(mp3|ogg|aac|m4a|wav)\b/i.test(text),'remote or bundled recording in '+file);
}
const audioSource=readFileSync('app/ambient-audio.tsx','utf8')+readFileSync('app/ambient-synth.ts','utf8');
assert.ok(!/https?:\/\//.test(audioSource),'ambient audio must not reference URLs');
assert.deepEqual([...SOUNDSCAPES],['rain','library','lofi']);

// Generated audio only: no decoding of external media, fetches, media elements or imports.
const synth=readFileSync('app/ambient-synth.ts','utf8');
assert.ok(!/decodeAudioData|fetch\(|XMLHttpRequest|MediaElementSource|MediaStreamSource|\bimport\b|createMediaElement|new Audio/.test(synth),'ambient-synth must synthesize every sample itself');
assert.ok(!/fetch\(|decodeAudioData|<audio/.test(readFileSync('app/ambient-audio.tsx','utf8')));

// Built output keeps the historical corpora in their own lazy chunks (offline pack, anatomy-only builds).
// Pass --built after `npm run build` to require the output; otherwise it is checked only when present.
const built=process.argv.includes('--built');
assert.ok(!built||existsSync('dist/assets'),'--built requires dist/assets; run npm run build first');
if(built||existsSync('dist/assets')){
 const chunks=readdirSync('dist/assets');
 for(const name of ['allen-remedies','bhms-pathology-data'])assert.ok(chunks.some(f=>f.startsWith(name+'-')&&f.endsWith('.js')),'missing lazy chunk '+name);
}

// 2. Rain buffer: bounded, audible, deterministic and seamless at the loop point.
const rate=8000,[left,right]=rainChannels(rate);
assert.equal(left.length,rate*4);
const peak=Math.max(...left.map(Math.abs)),rms=Math.sqrt(left.reduce((s,v)=>s+v*v,0)/left.length);
assert.ok(left.every(Number.isFinite)&&peak<=.9001&&rms>.05,`rain level ${peak} ${rms}`);
assert.deepEqual(rainChannels(rate)[0],left,'rain must be deterministic');
assert.notDeepEqual(left,right,'rain should be stereo');
const step=a=>Math.max(...a.slice(1).map((v,i)=>Math.abs(v-a[i])));
assert.ok(Math.abs(left[0]-left.at(-1))<=step(left)*1.01,'loop seam is a discontinuity');
const crackle=crackleChannel(rate);assert.ok(crackle.every(v=>Math.abs(v)<1));

// 3. Lofi pattern: windows tile without gaps or duplicates.
const whole=lofiEvents(0,64),tiled=[...lofiEvents(0,13),...lofiEvents(13,40),...lofiEvents(40,64)];
assert.deepEqual(tiled,whole);
assert.deepEqual(whole.filter(e=>e.kind==='chord').map(e=>e.step),[0,8,16,24,32,40,48,56]);
assert.deepEqual(whole.filter(e=>e.kind==='chord')[4].notes,whole.filter(e=>e.kind==='chord')[0].notes,'four-bar loop');
assert.ok(whole.every(e=>e.offset>=0&&e.offset<LOFI_STEP&&e.velocity>0&&e.velocity<=1));

// 4. Lifecycle against a fake AudioContext: every node is owned and released.
function fakeContext(){
 const created=[],param=v=>({value:v,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}});
 const node=extra=>{const n={connected:0,disconnected:false,connect(){n.connected++;},disconnect(){n.disconnected=true;},...extra};created.push(n);return n;};
 const source=extra=>node({started:0,stopped:0,onended:null,start(){this.started++;},stop(){this.stopped++;},...extra});
 return {created,currentTime:0,sampleRate:rate,
  createGain:()=>node({gain:param(1)}),
  createBiquadFilter:()=>node({type:'',frequency:param(0),Q:param(0)}),
  createOscillator:()=>source({type:'sine',frequency:param(440),detune:param(0)}),
  createBufferSource:()=>source({buffer:null,loop:false}),
  createBuffer:(channels,length)=>{const data=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:i=>data[i]};}};
}
for(const id of SOUNDSCAPES){
 const ctx=fakeContext(),timers={active:new Set(),fns:[],setInterval(fn){this.fns.push(fn);this.active.add(this.fns.length);return this.fns.length;},clearInterval(i){this.active.delete(i);}};
 const scape=startSoundscape(ctx,id,{});
 const sources=ctx.created.filter(n=>'started' in n);
 assert.ok(sources.length&&sources.every(s=>s.started===1),id+' sources start once');
 if(id==='library')assert.equal(sources.filter(s=>s.type!=='sine'||s.frequency.value>1).length>=DRONE_VOICES.length,true);
 const real=startSoundscape(ctx,id,{},timers);
 if(id==='lofi'){
  assert.equal(timers.active.size,1,'lofi scheduler runs');
  const before=ctx.created.length;timers.fns[0]();assert.equal(ctx.created.length,before,'rescheduling at the same time duplicates notes');
  ctx.currentTime=1;timers.fns[0]();assert.ok(ctx.created.length>before,'scheduler advances');
 }else assert.equal(timers.active.size,0);
 real.stop();scape.stop();scape.stop();
 assert.equal(timers.active.size,0,id+' scheduler cleared');
 assert.ok(ctx.created.every(n=>n.disconnected),id+' leaves connected nodes');
 assert.ok(ctx.created.filter(n=>'started' in n&&n.started&&!n.stopped).length===0,id+' leaves running sources');
}

// 5. Source fields: optional, and complete wherever present. No data is invented.
assert.equal(HISTORICAL_NOTICE,'Historical homeopathic teaching for BHMS study. Not medical evidence or treatment advice.');
const allen1899={work:'Keynotes and Characteristics',edition:'2nd ed., 1899',page:'42'};
assert.equal(citation(allen1899),'Keynotes and Characteristics, 2nd ed., 1899, p. 42');
assert.equal(citation({work:'Organon',edition:'tr. Dudgeon',page:'§153'}),'Organon, tr. Dudgeon, §153');
assert.equal(provenanceLabel({source:allen1899},'historical-homeopathy'),'Historical text · Keynotes and Characteristics, 2nd ed., 1899, p. 42');
assert.equal(provenanceLabel(undefined,'historical-homeopathy'),null);
assert.equal(provenanceLabel({},'reviewed-medical'),null);
assert.equal(provenanceLabel({reviewedBy:'A. Reviewer',reviewedOn:'2027-01-02'},'reviewed-medical'),'Reviewed by A. Reviewer, 2027-01-02');
assert.equal(pageLabel({source:allen1899}),'p. 42');assert.equal(pageLabel({}),null);
assert.equal(contentKind({kind:'reviewed-medical'},'historical-homeopathy'),'reviewed-medical');
assert.deepEqual(withoutHistorical([{kind:'reviewed-medical'},{},{kind:'historical-homeopathy'}],'historical-homeopathy'),[{kind:'reviewed-medical'}]);

// 6. Allen dictionary: rebuilt only from the 1899 second edition, every line with its printed page.
execFileSync(process.execPath,['scripts/build-allen-1899.mjs','--check'],{stdio:'inherit'});
assert.ok(ALLEN_REMEDIES.length>=180,'Allen 1899 corpus unexpectedly small');
assert.equal(new Set(ALLEN_REMEDIES.map(r=>r.name)).size,ALLEN_REMEDIES.length,'duplicate Allen remedy name');
const allenText=readFileSync('app/allen-remedies.ts','utf8');
assert.ok(!/B\. ?Jain|New Allen|10th ed|Tenth edition/i.test(allenText),'modern-edition reference in the Allen corpus');
for(const r of ALLEN_REMEDIES){
 for(const rec of [r,...r.symptoms]){
  assert.equal(rec.kind,'historical-homeopathy',r.name);
  assert.equal(rec.source?.edition,'2nd ed., 1899',r.name);
  assert.match(rec.source?.page??'',/^\d{1,3}(–\d{1,3})?$/,r.name);
  const [a,b=a]=rec.source.page.split('–').map(Number);assert.ok(a>=11&&b<=306&&a<=b,r.name+' page out of range');
 }
 assert.ok(r.symptoms.length>0,r.name+' has no lines');
}
const canonical=new Set(ALLEN_REMEDIES.map(r=>r.name));
for(const [alias,name] of Object.entries(ALLEN_ALIASES)){
 assert.ok(canonical.has(name),`alias ${alias} points to ${name}, which is not a remedy in the corpus`);
 assert.ok(!canonical.has(alias),`alias ${alias} shadows a canonical remedy name`);
 assert.equal(allenRemedy(alias)?.name,name,`alias ${alias} does not resolve to ${name}`);
}
for(const r of ALLEN_REMEDIES)assert.equal(allenRemedy(r.name),r,'canonical lookup '+r.name);
const footnotes=ALLEN_REMEDIES.flatMap(r=>r.symptoms.filter(s=>s.region==='Footnote').map(s=>`${r.name} p. ${s.source.page}`));
assert.deepEqual(footnotes,['Calendula Officinalis p. 76','Lyssin p. 172'],'Allen footnotes with their pages');
assert.equal(allenRemedy('pulsatilla')?.name,'Pulsatilla Nigricans');assert.equal(allenRemedy('Arterias Rubens')?.name,'Asterias Rubens');
assert.equal(allenRemedy('X-Ray'),undefined,'modern-edition-only remedy reintroduced');

// 7. Pathology remedies and relationships: rebuilt only from Boericke's 1927 materia medica,
// every keynote, modality and relationship list with its printed page.
execFileSync(process.execPath,['scripts/build-boericke-1927.mjs','--check'],{stdio:'inherit'});
const boericke=src=>src?.work==='Pocket Manual of Homoeopathic Materia Medica'&&src.edition==='9th ed., 1927'&&/^\d{1,3}(–\d{1,3})?$/.test(src.page??'')&&src.page.split('–').every(n=>+n>=1&&+n<=688);
assert.equal(BHMS_PATHOLOGY.length,28,'organ list changed');
assert.equal(BHMS_PATHOLOGY.reduce((n,o)=>n+o.pathologies.length,0),40,'pathology list changed');
for(const o of BHMS_PATHOLOGY)for(const p of o.pathologies)for(const r of p.remedies){
 assert.equal(r.kind,'historical-homeopathy',r.name);assert.ok(boericke(r.source),r.name+' section source');
 assert.ok(r.keynotes.length>0,r.name+' has no keynotes');
 assert.equal(r.keynoteSources?.length,r.keynotes.length,r.name+' keynote pages');
 for(const s of r.keynoteSources)assert.ok(boericke(s),r.name+' keynote page');
 if(r.modalities)assert.ok(boericke(r.modalitiesSource),r.name+' modalities page');
 assert.ok(!r.reviewedBy,'no reviewer is recorded for the 1927 rebuild yet');
}
for(const [name,rel] of Object.entries(REMEDY_RELATIONSHIPS))assert.ok(boericke(rel.source),name+' relationship page');
assert.equal(REMEDY_RELATIONSHIPS['Nux Vomica'].inimical?.join(),'Zinc.','Nux Vomica inimical per Boericke 1927, p. 478');

// 8. Pathology summaries (Phase 4b): modern medical wording with cited US federal sources,
// marked as modern medicine, never as reviewed, and none of the replaced untraced text.
const FEDERAL=/^https:\/\/(medlineplus\.gov|www\.niddk\.nih\.gov|www\.cdc\.gov|womenshealth\.gov)\//;
const REPLACED=/2nd-year (pathology|gynaecology)|pathology staple|Murphy positivity|college notes|Guyton|Chaurasia|Dudgeon/i;
const summaryData=JSON.parse(readFileSync('sources/pathology-summaries/summaries.json','utf8'));
for(const o of BHMS_PATHOLOGY)for(const p of o.pathologies){
 assert.equal(p.kind,'modern-medical',p.name+' summary kind');
 assert.ok(!p.reviewedBy&&!p.reviewedOn,p.name+': no medical reviewer is recorded for the Phase 4b summaries');
 assert.ok(p.summary.length>=120&&!REPLACED.test(p.summary),p.name+' summary');
 assert.ok(p.summarySources?.length,p.name+' summary sources');
 for(const s of p.summarySources)assert.ok(s.work&&/(updated|last reviewed) \d{4}-\d{2}(-\d{2})?$/.test(s.edition)&&FEDERAL.test(s.url??''),p.name+' summary source '+s.work);
}
for(const s of Object.values(summaryData.sources))assert.ok(FEDERAL.test(s.url)&&summaryData.licences[s.licence],'summary source licence '+s.url);
assert.ok(!/statpearls|openstax|wikipedia|ncbi\.nlm\.nih\.gov\/books|\/ency\//i.test(JSON.stringify(summaryData)),'non-commercial or licensed source in pathology summaries');
assert.equal(provenanceLabel({kind:'modern-medical'},'reviewed-medical'),'Modern medicine · not medically reviewed');

// 9. Repertory suggestions and clinical quiz: only traced phrases and cited clues and hints.
const boerickeEntries=name=>BHMS_PATHOLOGY.flatMap(o=>o.pathologies.flatMap(p=>p.remedies.filter(r=>r.name===name)));
assert.equal(REPERTORY_SUGGESTIONS.length,15,'suggestion count changed');
assert.equal(new Set(REPERTORY_SUGGESTIONS.map(s=>s.phrase)).size,15,'duplicate suggestion');
for(const s of REPERTORY_SUGGESTIONS){
 const entries=boerickeEntries(s.remedy);assert.ok(entries.length,s.phrase+': unknown remedy '+s.remedy);
 assert.ok(boericke(s.source),s.phrase+' citation');
 const lines=entries.flatMap(r=>s.field==='keynote'?r.keynotes.map((k,i)=>[k,r.keynoteSources[i]]):[[r.modalities,r.modalitiesSource]]);
 assert.ok(lines.some(([t,src])=>t.toLowerCase().includes(s.phrase.toLowerCase())&&src?.page===s.source.page),`${s.phrase} not printed in ${s.remedy} ${s.field}, p. ${s.source.page}`);
 assert.ok(s.phrase.split(/[^a-z0-9']+/i).some(w=>w.length>2),s.phrase+' has no searchable word');
}
const repertorySource=readFileSync('app/repertory.tsx','utf8');
assert.ok(!/thirst for small sips|sticky discharge|bloating after eating|craves sugar|const SUGGESTIONS/.test(repertorySource),'untraced repertory suggestion phrase');
assert.ok(!/Oscar|REPERTORY_1927/i.test(repertorySource),"Oscar E. Boericke's repertory stays excluded");
assert.ok(!/Which remedy fits these keynotes\?/.test(readFileSync('app/clinical-panel.tsx','utf8')),'former quiz prompt of unknown authorship');
const ALLEN_WORK=ALLEN_REMEDIES[0].source.work;
let quizCount=0,allenHints=0,modalityHints=0;
for(const o of BHMS_PATHOLOGY){
 const items=buildQuiz(o.pathologies,allenRemedy);quizCount+=items.length;
 for(const q of items){
  assert.ok(q.prompt.includes(q.pathology),q.id+' prompt names its pathology');
  assert.ok(q.clues.length>0&&q.clues.every(c=>c.kind==='historical-homeopathy'&&boericke(c.source)),q.id+' clue citations');
  q.clues.forEach((c,i)=>assert.equal(c.text,maskName(q.answer.keynotes[i],q.answer.name),q.id+' clue is the cited 1927 line'));
  const nameWords=q.answer.name.replace(/\(.*?\)/g,' ').split(/\s+/).filter(w=>w.length>=4);
  for(const w of nameWords){
   assert.ok(!q.clues.some(c=>new RegExp(`\\b${w}\\b`,'i').test(c.text)),q.id+' clue reveals the answer');
   assert.ok(!new RegExp(`\\b${w}\\b`,'i').test(q.hint.text),q.id+' hint reveals the answer');
  }
  if(q.hint.source?.work===ALLEN_WORK){allenHints++;assert.equal(q.hint.source.edition,'2nd ed., 1899');assert.match(q.hint.source.page,/^\d{1,3}$/);}
  else if(q.hint.source){modalityHints++;assert.deepEqual(q.hint.source,q.answer.modalitiesSource,q.id+' hint cites the Modalities page');}
  else assert.match(q.hint.text,/^The answer has \d+ words? and begins with/,q.id+' uncited hint must be the project letter clue');
  assert.ok(!q.answer.reviewedBy&&!q.hint.reviewedBy,'no reviewer is recorded for quiz items');
 }
}
assert.equal(quizCount,BHMS_PATHOLOGY.reduce((n,o)=>n+o.pathologies.reduce((m,p)=>m+p.remedies.length,0),0),'one quiz item per pathology remedy');
assert.equal(maskName('The acidity of Robinia is marked.','Robinia Pseudacacia'),`The acidity of ${MASK} is marked.`);

const records=[
 ...ALLEN_REMEDIES.flatMap(r=>[r,...r.symptoms]),
 ...BHMS_PATHOLOGY.flatMap(o=>o.pathologies.flatMap(p=>[p,...p.remedies])),
];
for(const r of records){
 if(r.source)assert.ok(r.source.work&&r.source.edition,'source needs work and edition');
 if(r.source?.url)assert.match(r.source.url,/^https:\/\//,'source url must be https');
 if(r.kind)assert.ok(['historical-homeopathy','modern-medical','reviewed-medical'].includes(r.kind));
 if(r.reviewedBy||r.reviewedOn)assert.ok(r.reviewedBy&&/^\d{4}-\d{2}-\d{2}$/.test(r.reviewedOn??''),'reviewer needs name and ISO date');
 if(r.kind==='reviewed-medical')assert.ok(r.reviewedBy,'reviewed-medical requires a named reviewer');
}
for(const rel of Object.values(REMEDY_RELATIONSHIPS))if(rel.source)assert.ok(rel.source.work&&rel.source.edition);
if(built){
 const bundle=readdirSync('dist/assets').filter(f=>f.endsWith('.js')).map(f=>readFileSync('dist/assets/'+f,'utf8')).join('\n');
 assert.ok(!/somafm|relaxfm|streamafrica/i.test(bundle),'restricted stream host in built bundle');
 assert.ok(!/New Allen|B\. ?Jain|Pabst Malt/.test(bundle),'modern-edition Allen text in built bundle');
}
// 10. Anatomy explanations: original wording from cited US federal pages (or the shipped model
// catalogue for statements about this atlas), never marked reviewed, none of the untraced inherited text.
const ANATOMY_HOSTS=/^https:\/\/(www\.training\.seer\.cancer\.gov|www\.nei\.nih\.gov|www\.nidcd\.nih\.gov|www\.ninds\.nih\.gov)\//;
const INHERITED=/supporting framework of the body|generate movement by pulling|muscular pump with four chambers|contribute to special senses|heart drives blood through|Superficial and deep networks|carry and process signals|airways conduct air|absorbs nutrients and water, and moves|filter blood and regulate fluid|return excess tissue fluid|coordinate processes such as|structures represented here contribute|outer anatomical reference|Cartilage, ligaments, and other connective|concentrated intracranially|large organ beneath the right side|interconnected regions|stores and mixes food|lymphoid organ in the upper left|abdominal organ with digestive and endocrine|muscular reservoir in the pelvis|main airway connecting the larynx|broad muscle separating|A muscular pump in the chest\./;
assert.deepEqual(Object.keys(EXPLANATIONS).sort(),['brain','diaphragm','heart','liver','nervous system','pancreas','spleen','stomach','trachea','urinary bladder'],'explanation keys changed');
assert.deepEqual(Object.keys(EXPLANATION_SOURCES).sort(),Object.keys(EXPLANATIONS).sort(),'every explanation needs sources');
assert.equal(SYSTEMS.length,15,'system count changed');
assert.ok(/Not medically reviewed; not diagnosis or treatment advice\.$/.test(ANATOMY_NOTICE));
const anatomyTexts=[...SYSTEMS.map(s=>[s.id,s.description,s.sources]),...Object.entries(EXPLANATIONS).map(([k,t])=>[k,t,EXPLANATION_SOURCES[k]])];
for(const [id,text,sources] of anatomyTexts){
 assert.ok(text.length>=100&&!INHERITED.test(text),id+': untraced inherited anatomy wording');
 assert.ok(sources?.length,id+' anatomy sources');
 assert.ok(sources.some(s=>s.url),id+': at least one cited public page');
 for(const s of sources){
  assert.ok(s.work&&s.edition,id+' anatomy source fields');
  assert.ok(s.url?ANATOMY_HOSTS.test(s.url)&&/accessed \d{4}-\d{2}-\d{2}$/.test(s.edition):/atlas\.json/.test(s.work)&&/CC BY 4\.0/.test(s.edition),id+' anatomy source '+s.work);
 }
}
assert.ok(!/openstax|wikipedia|statpearls|\/ency\/|ncbi\.nlm\.nih\.gov\/books/i.test(readFileSync('app/anatomy.ts','utf8')),'non-commercial or licensed source in anatomy texts');
assert.equal(explanationRecord('Heart','cardiac')?.sources,EXPLANATION_SOURCES.heart);
assert.equal(explanationRecord('femur','skeletal')?.sources,SYSTEMS[0].sources);
const pageSource=readFileSync('app/page.tsx','utf8');
assert.ok(pageSource.includes('explanationRecord(chosen.name,selected.system)')&&pageSource.includes('{ANATOMY_NOTICE}'),'detail sheet must show anatomy sources and the notice');
console.log(`Anatomy: ${anatomyTexts.length} explanations, each cited, none marked reviewed.`);
// 11. Artwork: every image file shipped or kept in the repository is the generated Human Atlas mark or the
// documented app screenshot, and the built and native payloads carry no other images.
checkBrandAssets();
const SCREENSHOT='docs/screenshots/human-atlas-desktop.png';
const IMAGE=/\.(png|jpe?g|gif|webp|svg|ico|avif|bmp|tiff?)$/i;
const cleared=new Set([...Object.keys(VECTORS),...Object.keys(RASTERS),SCREENSHOT]);
const trackedImages=execFileSync('git',['ls-files'],{encoding:'utf8'}).split('\n').filter(f=>IMAGE.test(f));
for(const f of trackedImages)assert.ok(cleared.has(f)&&existsSync(f),'image without a documented origin: '+f);
for(const f of cleared)assert.ok(existsSync(f),'missing artwork '+f);
assert.ok(!/<text|font-family|<image|href=/i.test(readFileSync('public/favicon.svg','utf8')),'favicon must be the vector mark, without text, fonts or embedded images');
const provenance=readFileSync('CONTENT-PROVENANCE.md','utf8');
for(const [corpus,location] of [['Application artwork','public/favicon.svg'],['Repository screenshot',SCREENSHOT]])
 assert.ok(provenance.includes(`| ${corpus} | ${location} |`),corpus+' row must point at '+location);
const publicImages=readdirSync('public').filter(f=>IMAGE.test(f)).map(f=>'public/'+f);
for(const f of publicImages)assert.ok(cleared.has(f),'public image without a documented origin: '+f);
const walk=dir=>existsSync(dir)?readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+'/'+e.name):[dir+'/'+e.name]):[];
for(const root of ['dist','android/app/src/main/assets/public'])for(const f of walk(root).filter(f=>IMAGE.test(f))){
 const rel=f.slice(root.length+1);
 assert.ok(publicImages.includes('public/'+rel)&&readFileSync(f).equals(readFileSync('public/'+rel)),'unrecognized image in '+root+': '+rel);
}
const res='android/app/src/main/res';
for(const f of walk(res).filter(f=>IMAGE.test(f)||/drawable.*\.xml$|mipmap.*\.xml$/.test(f)))
 assert.ok(cleared.has(f)||/(atlas_splash|ic_launcher(_round)?)\.xml$/.test(f),'Android resource without a documented origin: '+f);
console.log(`Artwork: ${trackedImages.length} tracked images, all generated by scripts/build-brand-assets.mjs or the documented screenshot.`);
const sourced=records.filter(r=>r.source||r.reviewedBy).length;
console.log(`Repertory: ${REPERTORY_SUGGESTIONS.length} traced suggestions. Quiz: ${quizCount} items, ${allenHints} Allen 1899 hints, ${modalityHints} Boericke 1927 hints.`);
console.log(`${built?'Built output checked. ':''}Ambient audio: ${SOUNDSCAPES.length} generated soundscapes, no remote audio. Provenance: ${records.length} records checked, ${sourced} carry source or review fields.`);


// The licensed subset and its upstream notice must ship together.
for(const [name,expected] of Object.entries({
 'InterVariable-latin.woff2':'4e59a5039c147b99136e726a8871a6a14791e43cc7fe19891df88b1aac7cbe4b',
 'Inter-LICENSE.txt':'262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a'
})){
 const source=readFileSync('public/fonts/'+name);
 assert.equal(createHash('sha256').update(source).digest('hex'),expected,name);
 if(built)assert.ok(readFileSync('dist/fonts/'+name).equals(source),name+' must ship unchanged');
}
