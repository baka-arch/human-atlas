// Check the actual static files a production worker will cache.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
const hash = data => createHash('sha256').update(data).digest('hex');
const dir = 'public/models/';
const version = hash(readdirSync(dir).sort().map(name => hash(readFileSync(dir+name))).join('')).slice(0,20);
const prefix = '/models/' + version;
const metadata = prefix + '/atlas.json';
const worker = readFileSync('dist/sw.js','utf8').split('\n')[0];
const release = JSON.parse(worker.slice('const release = '.length,-1));
const read = url => readFileSync('dist'+url);
assert.ok(release.shell.includes(metadata), 'shell must load current catalogue');
const catalogue = JSON.parse(read(metadata));
const source = JSON.parse(readFileSync(dir+'atlas.json'));
for (const [index, chunk] of source.chunks.entries()) {
  for (const [key, group] of [['url','raw'],['gzip','compressed']]) {
    const original = chunk[key];
    chunk[key] = original.replace('/models',prefix);
    assert.equal(release[group][index],chunk[key]);
    assert.equal(release.hashes[chunk[key]],hash(read(chunk[key])));
    assert.ok(read(chunk[key]).equals(readFileSync('public'+original)));
  }
}
assert.deepEqual(catalogue,source);
assert.equal(release.hashes[metadata],hash(read(metadata)));
console.log('Verified versioned production catalogue and raw/compressed worker assets for '+version);
