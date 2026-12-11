import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {validate} from './validate-atlas.mjs';

// A single packed triangle, including the converter's two padding bytes.
function fixture() {
  const raw = Buffer.alloc(68);
  raw.writeFloatLE(1, 12);
  raw.writeFloatLE(1, 28);
  for (const offset of [40, 46, 52]) raw.writeInt16LE(32767, offset);
  raw.writeUInt32LE(1, 60);
  raw.writeUInt32LE(2, 64);
  const part = {id:'FJ1', name:'Fixture', conceptId:'FMA1', system:'skeletal', chunk:0,
    vertexCount:3, indexCount:3, positions:0, normals:36, indices:56, bounds:[[0,0,0],[1,1,0]]};
  const chunk = {url:'/models/body-0.bin', gzip:'/models/body-0.bin.gz', bytes:68};
  const atlas = {source:'BodyParts3D', version:'BodyParts3D 4.0', parts:[part], chunks:[chunk],
    concepts:[{id:'FMA1', elements:['FJ1']}], triangles:1};
  return {raw, part, chunk, atlas};
}

function run(mutate, mismatch=false) {
  const data = fixture();
  mutate(data);
  const gz = gzipSync(mismatch ? Buffer.alloc(68) : data.raw);
  data.chunk.gzipBytes = gz.length;
  validate(data.atlas, url => url.endsWith('.gz') ? gz : data.raw);
}
run(()=>{});
const invalid = [
  [/normals span/, ({part})=>part.normals=64],
  [/positions span/, ({part})=>part.positions=2],
  [/normal magnitude/, ({raw})=>raw.writeInt16LE(0,40)],
  [/coordinate/, ({raw})=>raw.writeFloatLE(Infinity,0)],
  [/bounds/, ({part})=>part.bounds[0][1]=3],
  [/coordinate/, ({part})=>part.bounds[1][0]=0.5],
  [/system/, ({part})=>part.system='unknown'],
  [/vertex index/, ({raw})=>raw.writeUInt32LE(4,56)],
  [/buffer span/, ({part,raw})=>{part.indices=52;raw.writeUInt32LE(0,52);raw.writeInt16LE(32767,50);}],
  [/duplicate mesh/, ({atlas,part})=>atlas.parts.push(part)],
  [/duplicate concept/, ({atlas})=>atlas.concepts.push(atlas.concepts[0])],
  [/dangling mesh/, ({atlas})=>atlas.concepts[0].elements.push('FJ2')],
  [/primary membership/, ({part})=>part.conceptId='FMA2'],
  [/membership/, ({atlas})=>atlas.concepts[0].elements.push('FJ1')],
  [/dataset version/, ({atlas})=>atlas.version='other'],
  [/chunk identity/, ({chunk})=>chunk.url='/models/body-1.bin'],
];
for (const [message, mutate] of invalid) assert.throws(()=>run(mutate), message);
assert.throws(()=>run(()=>{}, true), /gzip content differs/);
console.log(`Valid control accepted and ${invalid.length+1} malformed fixtures rejected.`);
