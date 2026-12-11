// Regression: every missing or altered licence notice must fail validation.
// Runs the real validators against temporary copies, so the checkout is never modified.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bundledPackages, packageRecord, thirdPartyNotices} from '../build/third-party-notices.mjs';

const repo = process.cwd();
const work = mkdtempSync(join(tmpdir(), 'atlas-licences-'));
let passed = 0;
const fixture = name => {
  const dir = join(work, name);
  for (const path of ['LICENSE', 'public/ATTRIBUTION.md', 'public/LICENSE.txt', 'public/THIRD-PARTY-NOTICES.txt', 'public/ICON-LICENSE.txt',
    'public/fonts/Inter-LICENSE.txt', 'build/native-licenses.json', 'build/licenses'])
    cpSync(join(repo, path), join(dir, path), {recursive: true});
  execFileSync('ln', ['-s', join(repo, 'node_modules'), join(dir, 'node_modules')]);
  return dir;
};
const validate = (dir, ...args) => spawnSync(process.execPath, [join(repo, 'scripts/validate-licenses.mjs'), '--root', dir, ...args], {encoding: 'utf8'});
const edit = (dir, path, change) => writeFileSync(join(dir, path), change(readFileSync(join(dir, path), 'utf8')));
const fails = (name, mutate, pattern) => {
  const dir = fixture(name);
  mutate(dir);
  const result = validate(dir);
  assert.notEqual(result.status, 0, name + ' should fail validation');
  assert.match(result.stderr, pattern, name);
  passed++;
};

try {
  assert.equal(validate(fixture('baseline')).status, 0, 'the committed notices must validate');
  fails('missing upstream licence copy', dir => rmSync(join(dir, 'public/LICENSE.txt')), /missing public\/LICENSE\.txt/);
  fails('altered upstream copyright', dir => edit(dir, 'LICENSE', t => t.replace('ashemag', 'someone else')), /upstream ashemag MIT text verbatim/);
  fails('shipped licence differs', dir => edit(dir, 'public/LICENSE.txt', t => t + '\nExtra'), /byte-identical copy of LICENSE/);
  fails('attribution without upstream credit', dir => edit(dir, 'public/ATTRIBUTION.md', t => t.replaceAll('ashemag', 'upstream')), /lost required credit: ashemag/);
  fails('attribution without BodyParts3D', dir => edit(dir, 'public/ATTRIBUTION.md', t => t.replace('BodyParts3D, © The Database Center for Life Science', 'BodyParts3D')), /lost required credit/);
  fails('missing third-party notices', dir => rmSync(join(dir, 'public/THIRD-PARTY-NOTICES.txt')), /missing public\/THIRD-PARTY-NOTICES\.txt/);
  fails('missing Inter licence', dir => rmSync(join(dir, 'public/fonts/Inter-LICENSE.txt')), /missing public\/fonts\/Inter-LICENSE\.txt/);
  fails('missing Lucide licence', dir => rmSync(join(dir, 'public/ICON-LICENSE.txt')), /missing public\/ICON-LICENSE\.txt/);
  fails('web licence text replaced by a summary', dir => edit(dir, 'public/THIRD-PARTY-NOTICES.txt', t => t.replace(/(Source: node_modules\/three\/LICENSE\n-+\n\n)[\s\S]*?\n(-{78})/, '$1MIT licence, see upstream.\n\n$2')), /three: licence text missing or altered/);
  fails('stale web package version', dir => edit(dir, 'public/THIRD-PARTY-NOTICES.txt', t => t.replace('- three 0.159.0,', '- three 0.158.0,')), /three: notices list 0\.158\.0/);
  fails('native library missing', dir => edit(dir, 'public/THIRD-PARTY-NOTICES.txt', t => t.replace('- androidx.webkit:webkit:1.14.0, ', '- ')), /androidx\.webkit:webkit:1\.14\.0: native library missing/);
  fails('Apache text missing', dir => edit(dir, 'public/THIRD-PARTY-NOTICES.txt', t => { const at = t.lastIndexOf('TERMS AND CONDITIONS FOR USE'); return t.slice(0, at) + 'TERMS' + t.slice(at + 28); }), /Apache-2\.0: full licence text missing/);
  fails('Capacitor native licence missing', dir => edit(dir, 'public/THIRD-PARTY-NOTICES.txt', t => t.replace('@capacitor/android 8.6.3 native Android library (MIT)', '@capacitor/android')), /@capacitor\/android: native licence text missing/);
  fails('Apache source text altered', dir => edit(dir, 'build/licenses/Apache-2.0.txt', t => t.replace('Version 2.0', 'Version 2')), /./);
  fails('native entry without a licence', dir => edit(dir, 'build/native-licenses.json', t => t.replace('"declared": "Apache License, Version 2.0"', '"declared": ""')), /Incomplete native licence entry/);

  // Shipped copies: dist, offline shell and native assets.
  const built = fixture('built');
  mkdirSync(join(built, 'dist/fonts'), {recursive: true});
  for (const path of ['/ATTRIBUTION.md', '/LICENSE.txt', '/THIRD-PARTY-NOTICES.txt', '/ICON-LICENSE.txt', '/fonts/Inter-LICENSE.txt'])
    cpSync(join(built, 'public' + path), join(built, 'dist' + path));
  const hash = path => execFileSync('sha256sum', [join(built, 'public' + path)], {encoding: 'utf8'}).split(' ')[0];
  const shell = ['/ATTRIBUTION.md', '/LICENSE.txt', '/THIRD-PARTY-NOTICES.txt', '/ICON-LICENSE.txt', '/fonts/Inter-LICENSE.txt'];
  const sw = drop => writeFileSync(join(built, 'dist/sw.js'), 'const release = ' + JSON.stringify({shell: shell.filter(p => p !== drop), hashes: Object.fromEntries(shell.map(p => [p, hash(p)]))}) + ';\n');
  sw();
  assert.equal(validate(built, '--built').status, 0, 'complete built fixture must pass');
  sw('/THIRD-PARTY-NOTICES.txt');
  assert.match(validate(built, '--built').stderr, /THIRD-PARTY-NOTICES\.txt missing from the offline shell/); passed++;
  sw(); rmSync(join(built, 'dist/LICENSE.txt'));
  assert.match(validate(built, '--built').stderr, /missing dist\/LICENSE\.txt/); passed++;

  // Build check: a bundled package that the notices do not cover, or that ships no licence file, fails.
  const error = message => { throw new Error(message); };
  const chunk = ids => ({'index.js': {type: 'chunk', moduleIds: ids}});
  const current = readFileSync(join(repo, 'public/THIRD-PARTY-NOTICES.txt'), 'utf8');
  const ids = [...current.split('PART 1.')[1].split('PART 2.')[0].matchAll(/^- (\S+) \S+, /gm)].map(m => join(repo, 'node_modules', m[1], 'index.js'));
  assert.doesNotThrow(() => thirdPartyNotices(repo).generateBundle.call({error}, {}, chunk(ids)), 'current bundle packages must match');
  assert.throws(() => thirdPartyNotices(repo).generateBundle.call({error}, {}, chunk([...ids, join(repo, 'node_modules/meshoptimizer/index.js')])), /does not match the bundled packages/); passed++;
  assert.throws(() => thirdPartyNotices(repo).generateBundle.call({error}, {}, chunk(ids.slice(1))), /does not match the bundled packages/); passed++;
  assert.throws(() => bundledPackages(repo, ['\0unknown/helper.js']), /Unattributed virtual module/); passed++;
  const bare = join(work, 'node_modules/unlicensed');
  mkdirSync(bare, {recursive: true});
  writeFileSync(join(bare, 'package.json'), JSON.stringify({name: 'unlicensed', version: '1.0.0', license: 'MIT'}));
  assert.throws(() => packageRecord(work, bare), /no licence file in the package/); passed++;
  writeFileSync(join(bare, 'package.json'), JSON.stringify({name: 'unlicensed', version: '1.0.0'}));
  writeFileSync(join(bare, 'LICENSE'), 'text');
  assert.throws(() => packageRecord(work, bare), /no SPDX licence declared/); passed++;

  // Native asset validator: run against a synthetic Capacitor output in a temporary working directory.
  const nativeRun = (name, mutate) => {
    const dir = join(work, name), assets = join(dir, 'android/app/src/main/assets/public');
    const files = ['/fonts/InterVariable-latin.woff2', ...shell];
    for (const p of files) cpSync(join(repo, 'public' + p), join(assets + p));
    cpSync(join(repo, 'LICENSE'), join(dir, 'LICENSE'));
    const hashes = Object.fromEntries(files.map(p => [p, execFileSync('sha256sum', [join(repo, 'public' + p)], {encoding: 'utf8'}).split(' ')[0]]));
    const web = {release: 'r', shell: files, hashes, compressed: []};
    const native = {release: 'r', aliases: {}, hashes: {...hashes}};
    mutate({web, native, assets});
    mkdirSync(join(dir, 'dist'), {recursive: true});
    writeFileSync(join(dir, 'dist/sw.js'), 'const release = ' + JSON.stringify(web) + ';\n');
    writeFileSync(join(assets, 'native-release.json'), JSON.stringify(native));
    return spawnSync(process.execPath, [join(repo, 'scripts/validate-native-assets.mjs')], {cwd: dir, encoding: 'utf8'});
  };
  assert.equal(nativeRun('native-ok', () => {}).status, 0, 'complete native fixture must pass');
  assert.match(nativeRun('native-no-notices', ({native}) => delete native.hashes['/THIRD-PARTY-NOTICES.txt']).stderr, /THIRD-PARTY-NOTICES\.txt missing from the native assets/); passed++;
  assert.match(nativeRun('native-no-shell', ({web}) => { web.shell = web.shell.filter(p => p !== '/LICENSE.txt'); }).stderr, /LICENSE\.txt missing from the offline shell/); passed++;
  assert.match(nativeRun('native-altered', ({assets}) => writeFileSync(join(assets, 'LICENSE.txt'), 'MIT')).stderr, /LICENSE\.txt/); passed++;

  // APK validator.
  const python = spawnSync('python3', ['-c', 'import zipfile'], {encoding: 'utf8'});
  if (python.status === 0) {
    const apk = (name, omit) => {
      const path = join(work, name + '.apk');
      const manifest = {release: 'test', aliases: {}, hashes: Object.fromEntries(['/fonts/InterVariable-latin.woff2', ...shell].filter(p => p !== omit).map(p => [p, p === '/fonts/InterVariable-latin.woff2' ? execFileSync('sha256sum', [join(repo, 'public' + p)], {encoding: 'utf8'}).split(' ')[0] : hash(p)]))};
      // Markers as found in the real debug APK: a plain version, an unresolved Gradle placeholder
      // (AndroidX lifecycle and arch.core) and the kotlinx naming scheme.
      const markers = {
        'META-INF/androidx.webkit_webkit.version': '1.14.0\n',
        'META-INF/androidx.lifecycle_lifecycle-runtime.version': "task ':lifecycle:lifecycle-runtime:writeVersionFile' property 'version'",
        'META-INF/kotlinx_coroutines_core.version': '1.8.1',
        ...({androidx: {'META-INF/androidx.example_missing.version': '9.9.9\n'},
          placeholder: {'META-INF/androidx.example_other.version': "task ':x' property 'version'"},
          unknown: {'META-INF/okhttp.version': '4.0.0'}}[omit] ?? {}),
      };
      const script = "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1],'w')\nm=json.loads(sys.argv[2])\nz.writestr('assets/public/native-release.json',json.dumps(m))\nfor p in m['hashes']:\n  z.write(sys.argv[3]+p,'assets/public'+p)\nfor k,v in json.loads(sys.argv[4]).items():\n  z.writestr(k,v)\nz.close()";
      const pub = join(work, 'apk-public');
      if (!existsSync(pub)) { cpSync(join(built, 'public'), pub, {recursive: true}); cpSync(join(repo, 'public/fonts/InterVariable-latin.woff2'), join(pub, 'fonts/InterVariable-latin.woff2')); }
      execFileSync('python3', ['-c', script, path, JSON.stringify(manifest), pub, JSON.stringify(markers)]);
      return spawnSync('python3', [join(repo, 'scripts/validate-apk.py'), path], {encoding: 'utf8'});
    };
    assert.equal(apk('complete').status, 0, apk('complete').stderr);
    assert.match(apk('no-licence', '/LICENSE.txt').stderr, /LICENSE\.txt missing from the APK/); passed++;
    assert.match(apk('no-notices', '/THIRD-PARTY-NOTICES.txt').stderr, /THIRD-PARTY-NOTICES\.txt missing from the APK/); passed++;
    assert.match(apk('unlisted-library', 'androidx').stderr, /androidx\.example:missing:9\.9\.9 is in the APK but missing/); passed++;
    assert.match(apk('unlisted-placeholder', 'placeholder').stderr, /androidx\.example:other:task .* is in the APK but missing/); passed++;
    assert.match(apk('unknown-marker', 'unknown').stderr, /unrecognized library version marker META-INF\/okhttp\.version/); passed++;
  } else console.warn('python3 unavailable: APK validator cases skipped');
  console.log(`Licence notice regression: ${passed} failure cases rejected, complete fixtures accepted.`);
} finally {
  rmSync(work, {recursive: true, force: true});
}
