import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createExplosionLayout} from '../app/explosion-layout.ts';
import {PointerTap} from '../app/pointer-tap.ts';
import {atlasTools} from '../app/agent-tools.ts';

for (const file of ['atlas.json']) {
  const atlas=JSON.parse(await readFile(new URL(`../public/models/${file}`,import.meta.url)));
  const groups=[atlas.parts,...[...new Set(atlas.parts.map(p=>p.system))].map(system=>atlas.parts.filter(p=>p.system===system))];
  for(const group of groups) for(const aspect of [.46,1,1.7]) {
    const layout=createExplosionLayout(group,aspect),cells=[...layout.cells.values()];
    assert.equal(cells.length,group.length);
    for(let i=0;i<cells.length;i++) {
      const a=cells[i];
      assert.ok(Math.abs(a.x)+a.width/2<=layout.width/2+1e-8);
      assert.ok(Math.abs(a.y)+a.height/2<=layout.height/2+1e-8);
      for(let j=i+1;j<cells.length;j++) {
        const b=cells[j];
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2-1e-8 || Math.abs(a.y-b.y)>=(a.height+b.height)/2-1e-8,'Exploded pieces overlap');
      }
    }
  }
  let selected=null;
  const [find,inspect]=atlasTools(atlas,c=>{selected=c;});
  const results=find.execute({query:'femur'});
  assert.ok(results.length>0);
  inspect.execute({id:results[0].id});
  const previous=selected;
  assert.throws(()=>inspect.execute({id:'nonexistent-structure'}));
  assert.equal(selected,previous);
  assert.throws(()=>find.execute({query:' '}));
  console.log(`${file}: packing at desktop/mobile aspect ratios and search/inspection contracts passed.`);
}
const tap=new PointerTap();
tap.down(1,10,10,5);assert.equal(tap.up(1,12,11),true);
tap.down(1,10,10,5);tap.move(1,40,10);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,12);tap.down(2,20,20,12);assert.equal(tap.up(2,20,20),false);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);tap.cancel(1);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);assert.equal(tap.up(1,10,10),true);
// Gesture tracking (labels pass touches through while pending) must clear on every exit path.
assert.equal(tap.pending,false);
tap.down(3,0,0,12);tap.down(4,9,9,12);assert.equal(tap.pending,true);tap.up(3,0,0);assert.equal(tap.pending,true);tap.up(4,9,9);assert.equal(tap.pending,false);
tap.down(3,0,0,12);tap.cancel(3);assert.equal(tap.pending,false);
tap.down(3,0,0,12);tap.lost(3);assert.equal(tap.pending,false);
tap.down(3,0,0,12);tap.up(3,0,0);tap.lost(3);tap.down(5,0,0,12);assert.equal(tap.up(5,0,0),true,'late lostpointercapture must not block the next tap');
tap.down(3,0,0,12);tap.down(4,9,9,12);tap.reset();assert.equal(tap.pending,false,'background, orientation and blur reset');
assert.equal(createExplosionLayout([]).cells.size,0);
console.log('Tap, drag, multitouch, cancellation, gesture reset and empty-view checks passed.');

// Header greeting salutation boundaries (device clock, local time).
{
  const {salutation}=await import('../app/greeting.ts');
  const at=(h,m=0)=>new Date(2026,11,8,h,m);
  for(const [h,m,expected] of [[0,0,'Good evening'],[4,59,'Good evening'],[5,0,'Good morning'],[11,59,'Good morning'],[12,0,'Good afternoon'],[16,59,'Good afternoon'],[17,0,'Good evening'],[23,59,'Good evening']])
    assert.equal(salutation(at(h,m)),expected,`salutation at ${h}:${m}`);
  console.log('Header greeting salutation boundaries passed.');
}

// Study search: phone keyboards add trailing spaces and curly apostrophes.
{
  const {foldText,addPhrase}=await import('../app/text-search.ts');
  for(const typed of ['pulsatilla ',' Pulsatilla','PULSATILLA'])assert.equal(foldText(typed),'pulsatilla',JSON.stringify(typed));
  assert.equal(foldText('Allen\u2019s  Keynotes'),"allen's keynotes");
  const one=addPhrase([],' Burning  pains ');
  assert.deepEqual(one,['Burning pains']);
  assert.equal(addPhrase(one,'burning pains'),one,'repeat differing only in case');
  assert.equal(addPhrase(one,'  '),one,'blank phrase');
  assert.deepEqual(addPhrase(one,'thirst'),['Burning pains','thirst']);
  console.log('Study search text checks passed.');
}
