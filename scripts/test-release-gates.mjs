// Release gates: strict provenance must pass now, an unresolved row must still block release packaging,
// public release must stay blocked until the maintainer authorizes it, and every public path must run both
// gates. Fixtures run in temporary directories; the repository's own files are never modified.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const repo=resolve('.');
const node=(script,args,cwd=repo,env={})=>spawnSync(process.execPath,[join(repo,'scripts',script),...args],{cwd,encoding:'utf8',env:{...process.env,VERCEL_ENV:'',...env}});
const scratch=[];
// A directory that mirrors the checkout through symlinks, with some files replaced by fixtures.
function fixture(files){
  const dir=mkdtempSync(join(tmpdir(),'release-gates-'));scratch.push(dir);
  for(const entry of readdirSync(repo))if(!(entry in files))symlinkSync(join(repo,entry),join(dir,entry));
  for(const [name,text] of Object.entries(files))writeFileSync(join(dir,name),text);
  return dir;
}
try{
  // 1. Strict provenance passes on this checkout.
  const strict=node('validate-provenance.mjs',['--release']);
  assert.equal(strict.status,0,'strict provenance must pass:\n'+strict.stdout+strict.stderr);
  assert.match(strict.stdout,/Unresolved: none/);

  // 2. Any unresolved row still blocks release (and production Vercel builds), but not review runs.
  const inventory=readFileSync('CONTENT-PROVENANCE.md','utf8');
  const rows=inventory.split('\n').filter(l=>/^\| .* \| documented \|$/.test(l));
  assert.ok(rows.length>=10,'expected documented rows');
  for(const row of [rows[0],rows.find(r=>r.startsWith('| Application artwork |')),rows.find(r=>r.startsWith('| Repository screenshot |'))]){
    const dir=fixture({'CONTENT-PROVENANCE.md':inventory.replace(row,row.replace(/\| documented \|$/,'| unresolved |'))});
    assert.notEqual(node('validate-provenance.mjs',['--release'],dir).status,0,'unresolved row must block release: '+row.slice(0,40));
    assert.notEqual(node('validate-provenance.mjs',[],dir,{VERCEL_ENV:'production'}).status,0,'unresolved row must block production builds');
    assert.equal(node('validate-provenance.mjs',[],dir).status,0,'review run reports without failing');
  }

  // 3. Public release authorization: blocked by default for every target, no environment override.
  const recorded=JSON.parse(readFileSync('RELEASE-AUTHORIZATION.json','utf8'));
  for(const target of ['web','android','ios']){
    assert.equal(recorded.targets[target]?.status,'blocked',target+' must stay blocked until the maintainer authorizes it');
    const run=node('validate-release-authorization.mjs',[target],repo,{RELEASE_AUTHORIZED:'1',CI:'true',VERCEL_ENV:'production'});
    assert.equal(run.status,1,target+' release must be refused');
  }
  assert.equal(node('validate-release-authorization.mjs',['desktop']).status,2,'unknown targets are refused');
  assert.equal(node('validate-release-authorization.mjs',['android-candidate']).status,2,'private candidates are not a public target (RELEASE-CANDIDATES.json, scripts/test-candidate-gate.mjs)');
  assert.deepEqual(JSON.parse(readFileSync('RELEASE-CANDIDATES.json','utf8')).approvals.map(a=>[a.commit,a.target,a.versionCode]),[
    ['fc4c0e2dbe012e65a427f1cf7a29ec9dcd3b9736','android-candidate',1],
    ['3bef3343436925ff429883cc4ebe99f4350250a2','android-candidate',2],
  ],'only the maintainer-approved private candidates are listed (scripts/test-candidate-gate.mjs holds the full expected entries)');
  // Private web candidates (WEB-CANDIDATES.json, scripts/test-web-candidate-gate.mjs) are not a public target either.
  assert.equal(node('validate-release-authorization.mjs',['web-candidate']).status,2,'private web candidates are not a public target');
  const webLedger=JSON.parse(readFileSync('WEB-CANDIDATES.json','utf8'));
  assert.deepEqual(webLedger.approvals,[],'private web candidates stay blocked by default');
  assert.equal(webLedger.approvalBranch,'main','web candidate approvals are read only from main');
  const approve=targets=>fixture({'RELEASE-AUTHORIZATION.json':JSON.stringify({policy:'fixture',targets})});
  const partial=approve({web:{status:'authorized',approvedBy:'Maintainer',approvedOn:'2030-01-01',scope:'fixture'},android:{status:'blocked'},ios:{status:'blocked'}});
  assert.equal(node('validate-release-authorization.mjs',['web'],partial).status,0,'an explicit, complete authorization passes');
  assert.equal(node('validate-release-authorization.mjs',['android'],partial).status,1,'authorization is per target');
  for(const incomplete of [{status:'authorized'},{status:'authorized',approvedBy:'Maintainer',approvedOn:'soon',scope:'x'},{status:'approved',approvedBy:'M',approvedOn:'2030-01-01',scope:'x'}])
    assert.equal(node('validate-release-authorization.mjs',['web'],approve({web:incomplete})).status,1,'incomplete authorization refused: '+JSON.stringify(incomplete));

  // 4. Every public path runs both gates; private engineering paths run neither.
  const pkg=JSON.parse(readFileSync('package.json','utf8')).scripts;
  const gated=(cmd,target)=>cmd.indexOf('validate-provenance.mjs --release')>-1&&cmd.indexOf('validate-release-authorization.mjs '+target)>-1&&
    cmd.indexOf('validate-release-authorization.mjs')<cmd.search(/vite build|gradlew/);
  assert.ok(gated(pkg['build:release'],'web'),'build:release must run both gates before building');
  assert.equal(pkg['build:vercel'],'npm run build:release');
  assert.ok(gated(pkg['android:release'],'android'),'android:release must run both gates before building');
  for(const [name,command] of Object.entries(pkg))
    assert.ok(!/web-candidate|vercel\s|--prebuilt/.test(command),name+': no npm script deploys a web candidate (W3 tooling is maintainer-run through scripts/web-candidate.mjs only)');
  // The gate, packaging and sweep never call Vercel. Only scripts/web-candidate-deploy.mjs (W3, maintainer on BAKA)
  // does, and it never writes project settings, promotes, or uses --prod except for the placeholder anchor.
  for(const file of ['scripts/web-candidate.mjs','scripts/web-candidate-package.mjs','scripts/web-candidate-sweep.mjs'])
    assert.doesNotMatch(readFileSync(file,'utf8'),/api\.vercel\.com|--prebuilt|'--prod'|['"]vercel['"]\s*,/,file+': no Vercel API or CLI call outside the W3 module');
  const w3=readFileSync('scripts/web-candidate-deploy.mjs','utf8').split('\n').filter(line=>!/^\s*\/\//.test(line)).join('\n');
  assert.doesNotMatch(w3,/'(POST|PUT|PATCH)'|promote|redeploy|rollback|protection-bypass|VERCEL_AUTOMATION_BYPASS_SECRET/,'W3 never writes settings, promotes or creates a bypass');
  assert.equal((w3.match(/'--prod'/g)||[]).length,2,"--prod only in the anchor's fixed arguments and the check that refuses it elsewhere");
  assert.match(w3,/kind === 'anchor' \? \['--prod'\] : \['--environment', 'preview'\]/,'candidates and sentinels deploy as previews');
  assert.doesNotMatch(pkg['build:release'],/WEB-CANDIDATES|web-candidate/,'the public web build never reads the web candidate ledger');
  for(const name of ['build','android:sync','android:debug'])assert.ok(!/validate-(provenance|release-authorization)/.test(pkg[name]),name+' stays a private engineering command');
  const vercel=JSON.parse(readFileSync('vercel.json','utf8'));
  assert.equal(vercel.buildCommand,'npm run build:release');
  assert.equal(vercel.git?.deploymentEnabled,false,'Vercel Git deployments must be off for every branch');
  const gradle=readFileSync('android/app/build.gradle','utf8');
  assert.match(gradle,/register\('validateReleaseAuthorization', Exec\)[\s\S]*?'scripts\/validate-release-authorization\.mjs', 'android'/);
  assert.match(gradle,/task\.dependsOn\(provenanceGate, channelGate\)/);
  assert.match(gradle,/releaseChannel == .candidate. \? candidateAuthorizationGate : releaseAuthorizationGate/,"public Gradle release tasks keep the public gate");
  for(const file of ['scripts/native-copy-before.mjs','scripts/package-native.mjs'])
    assert.match(readFileSync(file,'utf8'),/validate-provenance\.mjs','--release'[\s\S]*validate-release-authorization\.mjs','ios'/,file+' must gate iOS on both');
  console.log(`Release gates: strict provenance passes; ${3} unresolved fixtures block release; web, android and ios public release blocked pending maintainer authorization; only the two maintainer-approved private Android candidates listed, no web candidate approved; Vercel Git deployments off.`);
}finally{for(const dir of scratch)rmSync(dir,{recursive:true,force:true});}
