import assert from 'node:assert/strict';
import fs from 'node:fs';
import {available,catalogue,correct,empty,questions,readProgress,readSession,score} from '../app/learning-model.ts';
const atlas=JSON.parse(fs.readFileSync('public/models/atlas.json'));
const cards=catalogue(atlas),parts=new Map(atlas.parts.map(p=>[p.id,p]));
assert.equal(cards.length,16);
assert.deepEqual(catalogue({...atlas,version:'unknown'}),[]);
for(const card of cards){
 assert.deepEqual(card.elements,atlas.concepts.find(c=>c.id===card.id).elements);
 const chunks=atlas.chunks.map(()=>'resident');
 const ok=(removed=new Set(),isolated=null,plane=false)=>available(card,parts,chunks,[card.system],removed,isolated,plane);
 assert.ok(ok());assert.ok(!ok(new Set(card.elements)));assert.ok(!ok(new Set(),[],false));assert.ok(!ok(new Set(),null,true));
 const chunk=parts.get(card.elements[0]).chunk;
 for(const status of ['pending','failed']){chunks[chunk]=status;assert.ok(!ok());}
}
const exam=questions(cards,cards,4,'skeletal',empty(),'Examination',false);
assert.equal(exam.length,4);assert.equal(new Set(exam.map(q=>q.target)).size,4);
for(const q of exam){
 const target=cards.find(c=>c.id===q.target);
 assert.equal(target.system,'skeletal');assert.equal(new Set(q.options).size,q.options.length);
 for(const id of q.options.filter(id=>id!==q.target)){
  const d=cards.find(c=>c.id===id);
  assert.equal(d.system,target.system);assert.ok(!target.elements.some(id=>d.elements.includes(id)));
 }
}
assert.deepEqual(questions(cards,[],3,'Mixed',empty(),'Practice',false),[]);
assert.deepEqual(questions(cards,cards,-1,'Mixed',empty(),'Practice',false),[]);
assert.deepEqual(questions(cards,cards,4,'urinary',empty(),'Practice',false),[]);
const card=cards.find(c=>c.id==='FMA7131');
assert.ok(correct({answer:'  OESOPHAGUS '},card));
assert.ok(!correct({answer:'stomach'},card));
const session={id:'demo',mode:'Examination',typed:false,index:0,deadline:null,finished:false,questions:exam};
exam[0].answer=cards.find(c=>c.id===exam[0].target).name;
exam[1].answer='wrong';exam[2].flag=true;
const result=score(session,cards);assert.deepEqual(result.items.map(i=>i.outcome),['correct','incorrect','unanswered','unanswered']);
const progress={...empty(),history:[result]};
assert.equal(questions(cards,cards,3,'Mixed',progress,'Revision',true)[0].target,exam[1].target);
assert.deepEqual(readProgress(JSON.stringify(progress),cards),progress);
for(const raw of ['null','{','{"version":1,"history":[null,12]}'])assert.deepEqual(readProgress(raw,cards),empty());
assert.deepEqual(readSession(JSON.stringify({version:1,session}),cards),session);
assert.equal(readSession('{"version":1,"session":{}}',cards),null);
console.log('Validated 16 pilot concepts, eligibility, scoring, options, revision and saved records.');
