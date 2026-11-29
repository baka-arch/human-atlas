import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {SYSTEMS} from '../app/anatomy.ts';

const systems = new Set(SYSTEMS.map(system => system.id));
const natural = value => Number.isSafeInteger(value) && value >= 0;

export function validate(atlas, read) {
  assert.equal(atlas.version, 'BodyParts3D 4.0', 'dataset version');
  assert.equal(atlas.source, 'BodyParts3D', 'dataset source');
  const chunks = atlas.chunks.map((chunk, i) => {
    assert.equal(chunk.url, `/models/body-${i}.bin`, 'chunk identity');
    assert.equal(chunk.gzip, chunk.url + '.gz', 'gzip identity');
    const buffer = read(chunk.url);
    const compressed = read(chunk.gzip);
    assert.equal(buffer.length, chunk.bytes, 'raw byte count');
    assert.equal(compressed.length, chunk.gzipBytes, 'gzip byte count');
    assert.ok(buffer.equals(gunzipSync(compressed)), 'gzip content differs');
    return {buffer, spans: []};
  });
  const ids = new Set();
  const concepts = new Map();
  let triangles = 0;
  for (const concept of atlas.concepts) {
    assert.ok(/^FMA\d+$/.test(concept.id) && !concepts.has(concept.id), 'invalid or duplicate concept ID');
    assert.ok(concept.elements.length && new Set(concept.elements).size === concept.elements.length, 'invalid membership');
    concepts.set(concept.id, new Set(concept.elements));
  }
  for (const part of atlas.parts) {
    const {id, name, system, vertexCount, indexCount, bounds} = part;
    assert.ok(/^FJ\d+[A-Z]*$/.test(id) && !ids.has(id), 'invalid or duplicate mesh ID');
    ids.add(id);
    assert.ok(name.trim() && name !== '-' && !name.includes('Bounds('), id + ' name');
    assert.ok(concepts.get(part.conceptId)?.has(id), id + ' missing primary membership');
    assert.ok(systems.has(system), id + ' system');
    assert.ok(natural(part.chunk) && chunks[part.chunk], id + ' chunk');
    assert.ok(natural(vertexCount) && vertexCount > 0 && natural(indexCount) && indexCount >= 3 && indexCount % 3 === 0, id + ' counts');
    const {buffer, spans} = chunks[part.chunk];
    for (const [field, length] of [['positions', vertexCount*12], ['normals', vertexCount*6], ['indices', indexCount*4]]) {
      const start = part[field];
      assert.ok(natural(start) && start % 4 === 0 && start + length <= buffer.length, id + ' ' + field + ' span');
      spans.push([start, start + length, id]);
    }
    assert.ok(bounds.length === 2 && bounds.every(v => v.length === 3 && v.every(Number.isFinite))
      && bounds[0].every((v, axis) => v <= bounds[1][axis]), id + ' bounds');
    for (let i=0; i<vertexCount; i++) {
      let lengthSquared = 0;
      for (let axis=0; axis<3; axis++) {
        const component = 3*i + axis;
        const value = buffer.readFloatLE(part.positions + 4*component);
        // Manifest bounds precede simplification and float32 packing (metres).
        assert.ok(Number.isFinite(value) && value >= bounds[0][axis]-1e-6 && value <= bounds[1][axis]+1e-6, id + ' coordinate');
        lengthSquared += buffer.readInt16LE(part.normals + 2*component) ** 2;
      }
      assert.ok(Math.abs(Math.sqrt(lengthSquared)-32767) <= 1, id + ' normal magnitude');
    }
    for (let i=0; i<indexCount; i++) assert.ok(buffer.readUInt32LE(part.indices + 4*i) < vertexCount, id + ' vertex index');
    triangles += indexCount/3;
  }
  for (const {buffer, spans} of chunks) {
    let end = 0;
    for (const [start, next, id] of spans.sort((a,b) => a[0]-b[0])) {
      assert.equal(start, Math.ceil(end/4)*4, id + ' overlapping or missing buffer span');
      end = next;
    }
    assert.equal(end, buffer.length, 'unclaimed geometry');
  }
  for (const [id, members] of concepts) for (const mesh of members) assert.ok(ids.has(mesh), id + ' dangling mesh');
  assert.equal(triangles, atlas.triangles, 'triangle count');
}

if (import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const base = new URL('../public/models/', import.meta.url);
  const atlas = JSON.parse(fs.readFileSync(new URL(process.argv[2] ?? 'atlas.json', base)));
  validate(atlas, url => fs.readFileSync(new URL(path.basename(url), base)));
  assert.equal(atlas.parts.length, 2234);
  assert.equal(atlas.concepts.length, 3432);
  console.log(`Verified 2,234 meshes, 3,432 concepts and ${atlas.triangles} triangles.`);
}
