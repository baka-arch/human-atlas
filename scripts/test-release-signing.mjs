// Release signing safety checks (see ANDROID-BUILD.md, "Release signing").
//   node scripts/test-release-signing.mjs           static checks: version, application ID, ignore rules,
//                                                   tracked files, workflows and the Gradle wiring
//   node scripts/test-release-signing.mjs --gradle  also runs Gradle (JDK 21 and Android SDK needed) with
//                                                   throwaway keystores in a temporary directory outside the
//                                                   repository: missing, wrong and complete credentials,
//                                                   a keystore inside the checkout, and the task graph.
// The throwaway keys are random, never the release key, and are deleted afterwards. Their passwords are
// passed through the environment only and must never appear in Gradle output.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {copyFileSync, mkdirSync, mkdtempSync, openSync, readSync, closeSync, readFileSync, readdirSync, rmSync, writeFileSync, lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const read=file=>readFileSync(join(root,file),'utf8');
const gradle=read('android/app/build.gradle');
const signing=read('android/app/release-signing.gradle');

// Version and identity: 0.1.0-alpha / 2, and the application ID that every future signed update must keep.
assert.match(gradle,/\bversionCode 2\n/,'versionCode must be 2 for the second private alpha candidate');
assert.match(gradle,/\bversionName "0\.1\.0-alpha"/,'versionName must be 0.1.0-alpha');
assert.match(gradle,/namespace = "com\.drriya\.bhmsatlas"/);
assert.match(gradle,/applicationId "com\.drriya\.bhmsatlas"/,'the application ID must stay stable for signed updates');
assert.equal(JSON.parse(read('capacitor.config.json')).appId,'com.drriya.bhmsatlas');
assert.doesNotMatch(gradle,/applicationIdSuffix|versionNameSuffix/,'release and debug keep one application ID');

// Wiring: every release task depends on the signing gate as well as both release gates.
assert.match(gradle,/apply from: 'release-signing\.gradle'/);
assert.match(gradle,/task\.dependsOn\(provenanceGate, channelGate\)/);
assert.match(gradle,/releaseChannel == .candidate. \? candidateAuthorizationGate : releaseAuthorizationGate/,"public Gradle release tasks keep the public gate");
assert.match(gradle,/task\.dependsOn\(releaseSigningGate\)/);
assert.match(gradle,/releaseGates = \[[^\]]*'validateReleaseSigning'/);
assert.match(signing,/if \(releaseSigningReady\) signingConfig signingConfigs\.release/,'release uses the release key only');
assert.doesNotMatch(gradle+signing,/signingConfigs\.debug/,'release must never fall back to the debug key');
// Credentials: environment or properties file only; never -P properties, never printed.
assert.doesNotMatch(signing,/findProperty|project\.property|hasProperty|providers\.gradleProperty/,'signing must not read -P properties');
for(const line of signing.split('\n'))
  if(/println|logger\.|GradleException/.test(line))
    assert.doesNotMatch(line,/\$\{?(values\.(storePassword|keyPassword)|storePasswordValue|keyPasswordValue)/,'a password value reaches a log line: '+line.trim());

// Ignore rules cover keystores and credential files anywhere in the tree.
const samples=['release.jks','android/app/upload.keystore','keys/release.p12','android/key.pfx','android/release-signing.properties',
  'release-signing.properties','android/keystore.properties','android/app/signing.properties','output.pepk','cert.der'];
const ignored=spawnSync('git',['check-ignore','--no-index','--stdin'],{cwd:root,input:samples.join('\n'),encoding:'utf8'}).stdout.split('\n').filter(Boolean);
for(const sample of samples)assert.ok(ignored.includes(sample),sample+' must be gitignored');

// Nothing tracked looks like a keystore or a credential file, by name or by keystore magic bytes.
const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of tracked){
  assert.doesNotMatch(file,/\.(jks|keystore|p12|pfx|pepk)$|(^|\/)(release-signing|keystore|signing)\.properties$/i,'tracked credential file '+file);
  let info;try{info=lstatSync(join(root,file));}catch{continue;}
  if(!info.isFile()||info.size<4)continue;
  const fd=openSync(join(root,file),'r');const head=Buffer.alloc(4);readSync(fd,head,0,4,0);closeSync(fd);
  assert.ok(!['feedfeed','cececece'].includes(head.toString('hex')),'tracked file is a Java keystore: '+file);
}

// CI never holds release credentials and never publishes build outputs.
for(const name of readdirSync(join(root,'.github/workflows'))){
  const text=read('.github/workflows/'+name);
  assert.doesNotMatch(text,/upload-artifact|upload-release-asset|action-gh-release/,name+' must not publish build outputs (the repository is public)');
  assert.doesNotMatch(text,/ATLAS_RELEASE_(STORE|KEY)_|ATLAS_RELEASE_SIGNING_PROPERTIES/,name+' must not hold release signing credentials');
  assert.doesNotMatch(text,/assembleRelease(?![^\n]*--dry-run)|bundleRelease|packageRelease/,name+' must not package a release');
}
console.log('Release signing static checks passed: 0.1.0-alpha (2), com.drriya.bhmsatlas, ignore rules, tracked files, workflows, gate wiring.');

if(process.argv.includes('--gradle')){
  const javaHome=process.env.JAVA_HOME;
  assert.ok(javaHome,'JAVA_HOME must point to JDK 21');
  const keytool=join(javaHome,'bin','keytool');
  const work=mkdtempSync(join(tmpdir(),'atlas-signing-test-'));
  const inRepo=join(root,'android','app','build','signing-test-inside-repo.p12');
  const secret=()=>randomBytes(18).toString('base64url');
  const storePassword=secret(), keyPassword=storePassword, alias='atlas-throwaway';
  const keystore=join(work,'throwaway.p12');
  const clean={...process.env};
  for(const key of Object.keys(clean))if(key.startsWith('ATLAS_RELEASE_'))delete clean[key];
  const run=(args,env)=>{
    const level=args.includes('--info')?[]:['-q'];
    const result=spawnSync('./gradlew',[...args,'--console=plain',...level],{cwd:join(root,'android'),env:{...clean,...env},encoding:'utf8'});
    const output=(result.stdout||'')+(result.stderr||'');
    for(const value of [storePassword,keyPassword])assert.ok(!output.includes(value),'Gradle output contains a password');
    return {status:result.status,output};
  };
  try{
    // PKCS12 keystore with a random password through the environment (-storepass:env), never argv.
    execFileSync(keytool,['-genkeypair','-v','-keystore',keystore,'-storetype','PKCS12','-alias',alias,'-keyalg','RSA','-keysize','4096',
      '-validity','10000','-dname','CN=Human Atlas throwaway signing test','-storepass:env','ATLAS_TEST_PASS','-keypass:env','ATLAS_TEST_PASS'],
      {env:{...clean,ATLAS_TEST_PASS:storePassword},stdio:'ignore'});
    const emptyProperties=join(work,'empty.properties');writeFileSync(emptyProperties,'');
    const env={ATLAS_RELEASE_STORE_FILE:keystore,ATLAS_RELEASE_STORE_PASSWORD:storePassword,ATLAS_RELEASE_KEY_ALIAS:alias,ATLAS_RELEASE_KEY_PASSWORD:keyPassword};
    const cases=[];

    let r=run([':app:validateReleaseSigning'],{ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.notEqual(r.status,0);assert.match(r.output,/Release signing is not configured/);
    for(const name of ['ATLAS_RELEASE_STORE_FILE','ATLAS_RELEASE_STORE_PASSWORD','ATLAS_RELEASE_KEY_ALIAS','ATLAS_RELEASE_KEY_PASSWORD'])assert.match(r.output,new RegExp(name));
    cases.push('missing credentials fail and name each setting');

    r=run([':app:validateReleaseSigning'],{ATLAS_RELEASE_SIGNING_PROPERTIES:join(work,'absent.properties')});
    assert.notEqual(r.status,0);assert.match(r.output,/names a file that does not exist/);
    cases.push('absent properties file fails');

    r=run([':app:validateReleaseSigning'],{...env,ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.equal(r.status,0,r.output);
    cases.push('complete environment passes');

    const props=join(work,'release-signing.properties');
    writeFileSync(props,`storeFile=${keystore}\nstorePassword=${storePassword}\nkeyAlias=${alias}\nkeyPassword=${keyPassword}\n`);
    r=run([':app:validateReleaseSigning','--info'],{ATLAS_RELEASE_SIGNING_PROPERTIES:props});
    assert.equal(r.status,0,'properties file outside the repository passes');
    cases.push('properties file outside the repository passes, nothing leaked at --info');

    r=run([':app:validateReleaseSigning'],{...env,ATLAS_RELEASE_STORE_PASSWORD:secret(),ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.notEqual(r.status,0);assert.match(r.output,/keystore could not be opened/);
    cases.push('wrong store password fails');

    r=run([':app:validateReleaseSigning'],{...env,ATLAS_RELEASE_KEY_ALIAS:'absent',ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.notEqual(r.status,0);assert.match(r.output,/no private key under ATLAS_RELEASE_KEY_ALIAS/);
    cases.push('unknown alias fails');

    mkdirSync(join(root,'android','app','build'),{recursive:true});
    copyFileSync(keystore,inRepo);
    r=run([':app:validateReleaseSigning'],{...env,ATLAS_RELEASE_STORE_FILE:inRepo,ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.notEqual(r.status,0);assert.match(r.output,/inside the repository checkout/);
    cases.push('keystore inside the checkout fails');

    r=run([':app:validateReleaseSigning'],{...env,ATLAS_RELEASE_STORE_FILE:'relative/key.p12',ATLAS_RELEASE_SIGNING_PROPERTIES:emptyProperties});
    assert.notEqual(r.status,0);assert.match(r.output,/must be an absolute path/);
    cases.push('relative keystore path fails');

    // Task graph: release packaging runs all three gates first; debug builds run none.
    r=spawnSync('./gradlew',[':app:assembleRelease','--dry-run','--console=plain'],{cwd:join(root,'android'),env:clean,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    const plan=r.stdout.split('\n');
    const at=name=>plan.findIndex(line=>line.startsWith(name+' SKIPPED'));
    for(const gate of [':app:validateContentProvenance',':app:validateReleaseAuthorization',':app:validateReleaseSigning'])
      assert.ok(at(gate)>=0&&at(gate)<at(':app:packageRelease'),gate+' must run before :app:packageRelease');
    cases.push('assembleRelease dry run orders provenance, authorization and signing before packaging');
    r=spawnSync('./gradlew',[':app:assembleDebug','--dry-run','--console=plain'],{cwd:join(root,'android'),env:clean,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    assert.doesNotMatch(r.stdout,/validateReleaseSigning|validateReleaseAuthorization|validateContentProvenance/,'debug builds stay ungated');
    cases.push('assembleDebug dry run needs no signing or release gate');

    console.log('Release signing Gradle checks passed ('+cases.length+'):\n  '+cases.join('\n  '));
  }finally{
    spawnSync('./gradlew',['--stop'],{cwd:join(root,'android'),env:clean,stdio:'ignore'});
    rmSync(work,{recursive:true,force:true});
    rmSync(inRepo,{force:true});
  }
}
