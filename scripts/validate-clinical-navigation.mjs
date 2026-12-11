import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BHMS_PATHOLOGY} from '../app/bhms-pathology-data.ts';
import {bodyParts3dTargets, clinicalNavigation} from '../app/clinical-navigation.ts';
import {atlasTools} from '../app/agent-tools.ts';

const atlas = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url)));
const navigation = clinicalNavigation(atlas, BHMS_PATHOLOGY);
const concepts = new Map(atlas.concepts.map(c => [c.id, c]));
const parts = new Map(atlas.parts.map(p => [p.id, p]));
const entry = name => BHMS_PATHOLOGY.find(e => e.organ === name);

assert.deepEqual(Object.keys(bodyParts3dTargets).sort(), BHMS_PATHOLOGY.map(e => e.organ).sort());
for (const record of BHMS_PATHOLOGY) {
  for (const p of record.pathologies) {
    const target = navigation.disease(record, p.name);
    assert.equal(target.clinical, record);
    assert.equal(target.pathology, p.name);
    assert.deepEqual(target.conceptIds, bodyParts3dTargets[record.organ]);
    const members = target.conceptIds.flatMap(id => {
      const c = concepts.get(id);
      assert.equal(navigation.concept(c).clinical, record);
      return c.elements;
    });
    assert.deepEqual(target.elements, [...new Set(members)]);
    assert.ok(target.elements.every(id => parts.has(id)));
  }
}
const ear = navigation.disease(entry('Ear'), 'Otitis Media & Ear Conditions');
assert.deepEqual(ear.elements, []);
assert.equal(ear.pathology, 'Otitis Media & Ear Conditions');
assert.deepEqual(navigation.disease(entry('Urinary Bladder')).conceptIds, ['FMA15900']);
const eyes = navigation.disease(entry('Eye'));
assert.deepEqual(eyes.conceptIds.map(id => concepts.get(id).name), ['right eyeball', 'left eyeball']);
assert.equal(eyes.elements.length, 17);
for (const id of ['FMA23706', 'FMA14539', 'FMA24491']) {
  assert.equal(navigation.concept(concepts.get(id)).clinical, undefined);
}
for (const invalid of [
  {...atlas, source: 'other'},
  {...atlas, concepts: atlas.concepts.filter(c => c.id !== 'FMA12514')},
  {...atlas, parts: atlas.parts.filter(p => p.id !== eyes.elements[0])},
]) {
  assert.deepEqual(clinicalNavigation(invalid, BHMS_PATHOLOGY).disease(entry('Eye')).elements, []);
}
const [find, inspect] = atlasTools(atlas, concept => {
  const target = navigation.concept(concept);
  assert.deepEqual(target.elements, concept.elements);
  assert.equal(target.elements.length, 2);
  const mesh = parts.get(target.elements[0]);
  assert.deepEqual(navigation.mesh(mesh).elements, [mesh.id]);
});
const femur = find.execute({query: 'femur'}).find(hit => hit.name === 'femur');
assert.equal(inspect.execute({id: femur.id}).selectedPieces, 2);
console.log('All clinical categories and pathologies, identity boundaries, compound concepts, mesh and tool selection passed.');
