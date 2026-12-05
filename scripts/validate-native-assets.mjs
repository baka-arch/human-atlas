import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root='android/app/src/main/assets/public';
const manifest=JSON.parse(readFileSync(root+'/native-release.json'));
const web=JSON.parse(readFileSync('dist/sw.js','utf8').split('\n')[0].slice('const release = '.length,-1));
assert.equal(manifest.release,web.release);
for(const fontAsset of ['/fonts/InterVariable-latin.woff2','/fonts/Inter-LICENSE.txt']){
 assert.ok(web.shell.includes(fontAsset),fontAsset+' missing from the offline shell');
 assert.equal(manifest.hashes[fontAsset],web.hashes[fontAsset]);
}
for(const [path,digest] of Object.entries(manifest.hashes)){
 assert.equal(createHash('sha256').update(readFileSync(root+(manifest.aliases[path]??path))).digest('hex'),digest,path);
}
function all(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(f=>f.isDirectory()?all(dir+'/'+f.name):[dir+'/'+f.name]);}
const files=all(root);
assert.equal(files.filter(f=>f.endsWith('.bin.gz.atlas')).length,web.compressed.length);
assert.equal(files.filter(f=>f.endsWith('.bin')).length,0);
assert.ok(!files.some(f=>f.endsWith('/sw.js')));
console.log('Native release hashes, compressed geometry count and duplicate exclusion passed.');
