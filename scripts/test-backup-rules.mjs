// Android backup privacy: allowBackup stays false, every app-data domain is excluded from cloud backup and
// device-to-device transfer (Android 12+) and from legacy full backup (Android 11 and earlier), no section
// includes data or names a cross-platform recipient, user-initiated JSON export remains, and the privacy
// notices describe the rules. The checks also run against mutated copies to prove each one can fail.
// The packaged APK is checked separately by scripts/validate-apk-backup.py.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export const DOMAINS=['root','file','database','sharedpref','external','device_root','device_file','device_database','device_sharedpref'];
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const stripComments=xml=>xml.replace(/<!--[\s\S]*?-->/g,'');

function excludesEverything(body,label){
  assert.ok(!/<include\b/.test(body),label+' must not include any data');
  const excluded=[...body.matchAll(/<exclude\s+domain="([a-z_]+)"\s+path="([^"]*)"\s*\/>/g)];
  const other=body.replace(/<exclude\s+domain="[a-z_]+"\s+path="[^"]*"\s*\/>/g,'').trim();
  assert.equal(other,'',label+' contains elements other than whole-domain excludes');
  for(const domain of DOMAINS)
    assert.ok(excluded.some(([,d,p])=>d===domain&&(p==='.'||p==='./')),`${label} must exclude the whole ${domain} domain`);
  for(const [,d,p] of excluded){
    assert.ok(DOMAINS.includes(d),`${label} has unknown domain ${d}`);
    assert.ok(p==='.'||p==='./',`${label} must exclude whole domains, not ${d}/${p}`);
  }
}

export function checkExtractionRules(xml){
  const body=stripComments(xml);
  const root=body.match(/<data-extraction-rules>([\s\S]*)<\/data-extraction-rules>/);
  assert.ok(root,'data_extraction_rules.xml must have a <data-extraction-rules> root');
  assert.ok(!/<cross-platform-transfer\b|<platform-specific-params\b/.test(body),'no cross-platform transfer recipient may be declared');
  const cloud=[...root[1].matchAll(/<cloud-backup([^>]*)>([\s\S]*?)<\/cloud-backup>/g)];
  const device=[...root[1].matchAll(/<device-transfer>([\s\S]*?)<\/device-transfer>/g)];
  assert.equal(cloud.length,1,'exactly one <cloud-backup> section');
  assert.equal(device.length,1,'exactly one <device-transfer> section');
  assert.match(cloud[0][1],/disableIfNoEncryptionCapabilities="true"/,'cloud backup must require encryption');
  excludesEverything(cloud[0][2],'cloud-backup');
  excludesEverything(device[0][1],'device-transfer');
  const rest=root[1].replace(cloud[0][0],'').replace(device[0][0],'').trim();
  assert.equal(rest,'','unexpected sections in data_extraction_rules.xml');
}

export function checkLegacyRules(xml){
  const root=stripComments(xml).match(/<full-backup-content>([\s\S]*)<\/full-backup-content>/);
  assert.ok(root,'backup_rules.xml must have a <full-backup-content> root');
  excludesEverything(root[1],'full-backup-content');
}

export function checkManifest(xml){
  const app=xml.match(/<application\b([^>]*)>/);
  assert.ok(app,'manifest has no <application>');
  const attr=name=>[...app[1].matchAll(new RegExp(`android:${name}="([^"]*)"`,'g'))].map(m=>m[1]);
  assert.deepEqual(attr('allowBackup'),['false'],'android:allowBackup must stay "false"');
  assert.deepEqual(attr('dataExtractionRules'),['@xml/data_extraction_rules'],'android:dataExtractionRules must point to @xml/data_extraction_rules');
  assert.deepEqual(attr('fullBackupContent'),['@xml/backup_rules'],'android:fullBackupContent must point to @xml/backup_rules');
  assert.deepEqual(attr('backupAgent'),[],'no custom backup agent');
  assert.ok(!/android:debuggable="true"/.test(xml),'the manifest must not force a debuggable build');
}

const manifest=read('android/app/src/main/AndroidManifest.xml');
const rules=read('android/app/src/main/res/xml/data_extraction_rules.xml');
const legacy=read('android/app/src/main/res/xml/backup_rules.xml');
checkManifest(manifest);
checkExtractionRules(rules);
checkLegacyRules(legacy);

// Intentional, user-initiated JSON export stays available.
assert.match(read('android/app/src/main/java/com/drriya/bhmsatlas/AtlasFilesPlugin.java'),/Intent\.ACTION_CREATE_DOCUMENT/,'Android export must keep using ACTION_CREATE_DOCUMENT');

// Notices describe the rules and keep the manufacturer limitation.
const privacy=read('PRIVACY.md'),about=read('app/about-notices.tsx');
assert.match(privacy,/data_extraction_rules\.xml/);
assert.match(privacy,/backup_rules\.xml/);
assert.match(privacy,/manufacturer/i);
assert.ok(!/no `dataExtractionRules` file yet/.test(privacy),'PRIVACY.md still describes the missing rules');
assert.match(about,/phone-cloning apps/);
assert.match(about,/Export progress JSON/);

// Each check must reject a weakened configuration.
let rejected=0;
const rejects=(fn,text,why)=>{assert.throws(()=>fn(text),undefined,'not rejected: '+why);rejected++;};
rejects(checkManifest,manifest.replace('android:allowBackup="false"','android:allowBackup="true"'),'allowBackup true');
rejects(checkManifest,manifest.replace(/\s*android:dataExtractionRules="[^"]*"/,''),'missing dataExtractionRules');
rejects(checkManifest,manifest.replace(/\s*android:fullBackupContent="[^"]*"/,''),'missing fullBackupContent');
rejects(checkManifest,manifest.replace('<application','<application android:backupAgent=".Agent"'),'custom backup agent');
for(const section of ['cloud-backup','device-transfer']){
  const start=rules.indexOf('<'+section);
  for(const domain of DOMAINS){
    const i=rules.indexOf(`<exclude domain="${domain}" path="." />`,start);
    rejects(checkExtractionRules,rules.slice(0,i)+rules.slice(i+`<exclude domain="${domain}" path="." />`.length),`${section} without ${domain}`);
  }
  const close=rules.indexOf('</'+section+'>');
  rejects(checkExtractionRules,rules.slice(0,close)+'<include domain="sharedpref" path="." />'+rules.slice(close),`${section} with an include`);
  rejects(checkExtractionRules,rules.replace(`<exclude domain="file" path="." />`,`<exclude domain="file" path="profiles" />`),'partial exclude');
}
rejects(checkExtractionRules,rules.replace(/<device-transfer>[\s\S]*<\/device-transfer>/,''),'missing device-transfer');
rejects(checkExtractionRules,rules.replace('disableIfNoEncryptionCapabilities="true"','disableIfNoEncryptionCapabilities="false"'),'unencrypted cloud backup');
rejects(checkExtractionRules,rules.replace('</data-extraction-rules>','<cross-platform-transfer platform="ios"></cross-platform-transfer></data-extraction-rules>'),'cross-platform transfer');
for(const domain of DOMAINS)
  rejects(checkLegacyRules,legacy.replace(`<exclude domain="${domain}" path="." />`,''),`legacy without ${domain}`);
rejects(checkLegacyRules,legacy.replace('</full-backup-content>','<include domain="file" path="." /></full-backup-content>'),'legacy include');

console.log(`Android backup rules passed: allowBackup=false, ${DOMAINS.length} domains excluded from cloud backup, device transfer and legacy backup; export kept; ${rejected} weakened variants rejected.`);
