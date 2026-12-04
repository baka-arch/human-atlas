// Capacitor copy hook: derive native assets exclusively from the verified web release.
import {readFileSync,writeFileSync,readdirSync,rmSync,renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const platform=process.env.CAPACITOR_PLATFORM_NAME;
if(!['android','ios'].includes(platform))throw Error('Expected a Capacitor platform');
if(platform==='ios'){
  execFileSync(process.execPath,['scripts/validate-provenance.mjs','--release'],{stdio:'inherit'});
  execFileSync(process.execPath,['scripts/validate-release-authorization.mjs','ios'],{stdio:'inherit'});
}
const root=platform==='android'?'android/app/src/main/assets/public':'ios/App/App/public';
const release=JSON.parse(readFileSync('dist/sw.js','utf8').split('\n')[0].slice('const release = '.length,-1));
const paths=[...new Set([...release.shell,...release.assets,...release.compressed])];
const retained=new Set(paths.map(path=>path==='/'?'/index.html':path));
for(const path of retained){
 const data=readFileSync(join(root,path));
 const digest=createHash('sha256').update(data).digest('hex');
 if(digest!==release.hashes[path==='/index.html'?'/':path])throw Error('Native release mismatch '+path);
}
function prune(directory){
 for(const file of readdirSync(directory,{withFileTypes:true})){
  const path=join(directory,file.name);
  if(file.isDirectory()){prune(path);continue;}
  const relative='/'+resolve(path).slice(resolve(root).length+1);
  if(!retained.has(relative))rmSync(path);
 }
}
prune(root);
const aliases={};
for(const path of retained){
 if(path.endsWith('.gz')){
  const alias=path+'.atlas';
  renameSync(join(root,path),join(root,alias));
  aliases[path]=alias;
 }
}
writeFileSync(join(root,'native-release.json'),JSON.stringify({release:release.release,aliases,hashes:Object.fromEntries([...retained].map(p=>[p,release.hashes[p==='/index.html'?'/':p]]))}));
console.log('Native assets verified and compressed-only for release '+release.release);
