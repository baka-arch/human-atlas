// Licence compliance gate: the upstream MIT notice, attribution and generated third-party
// notices must exist, stay verbatim and ship in every build. Usage:
//   node scripts/validate-licenses.mjs [--built] [--native] [--root <dir>]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {NOTICES_FILE, REQUIRED_NOTICES, UPSTREAM_LICENSE_SHA256, packageRecord, readNativeInventory, section} from '../build/third-party-notices.mjs';

const args = process.argv.slice(2);
const root = args.includes('--root') ? args[args.indexOf('--root') + 1] : process.cwd();
const file = path => join(root, path);
const read = path => { assert.ok(existsSync(file(path)), 'missing ' + path); return readFileSync(file(path)); };
const sha = data => createHash('sha256').update(data).digest('hex');

// 1. Upstream MIT licence, verbatim, and its shipped copy.
const license = read('LICENSE');
assert.equal(sha(license), UPSTREAM_LICENSE_SHA256, 'LICENSE must remain the upstream ashemag MIT text verbatim');
assert.ok(license.toString().includes('Copyright (c) 2026 ashemag'), 'upstream copyright line missing');
assert.ok(read('public/LICENSE.txt').equals(license), 'public/LICENSE.txt must be a byte-identical copy of LICENSE');

// 2. Attribution keeps the upstream credit and every existing notice.
const attribution = read('public/ATTRIBUTION.md').toString();
for (const marker of ['ashemag', 'https://github.com/ashemag/human-atlas', 'MIT License', 'BodyParts3D, © The Database Center for Life Science',
  'creativecommons.org/licenses/by/4.0', 'Uberon (CC BY 3.0 Unported)', 'SEER Training Modules', 'scripts/build-brand-assets.mjs',
  'Inter v4.1 © 2016 The Inter Project Authors', 'Lucide', '(LICENSE.txt)', '(THIRD-PARTY-NOTICES.txt)', '(fonts/Inter-LICENSE.txt)', '(ICON-LICENSE.txt)'])
  assert.ok(attribution.includes(marker), 'ATTRIBUTION.md lost required credit: ' + marker);
for (const path of REQUIRED_NOTICES) read('public' + path);
assert.ok(read('public/ICON-LICENSE.txt').toString().startsWith('ISC License\n\nCopyright (c) 2026 Lucide Icons and Contributors'), 'Lucide notice changed');
assert.ok(read('public/fonts/Inter-LICENSE.txt').toString().includes('SIL OPEN FONT LICENSE Version 1.1'), 'Inter licence changed');

// 3. Third-party notices: every listed package matches its installed licence files verbatim,
// and every native library in the verified inventory is covered with its full licence text.
const notices = read(NOTICES_FILE).toString();
const part1 = notices.split('PART 1. Web application code')[1]?.split('PART 2. Android native libraries')[0];
assert.ok(part1, 'notices missing the web application part');
const listed = [...part1.matchAll(/^- (\S+) (\S+), /gm)];
assert.ok(listed.length >= 10, 'notices list too few web packages');
const native = readNativeInventory(root);
for (const [, name, version] of listed) {
  const record = packageRecord(root, join(root, 'node_modules', name));
  assert.equal(record.version, version, `${name}: notices list ${version} but ${record.version} is installed`);
  for (const t of record.texts)
    assert.ok(notices.includes(section(`${name} ${version} (${record.license})`, t.source, t.text)), `${name}: licence text missing or altered`);
}
for (const p of native.packages) for (const t of p.texts)
  assert.ok(notices.includes(section(`${p.name} ${p.version} native Android library (${p.license})`, t.source, t.text)), `${p.name}: native licence text missing or altered`);
for (const m of native.modules) {
  assert.ok(notices.includes(`- ${m.coordinate}, ${m.license}`), `${m.coordinate}: native library missing from notices`);
  assert.ok(notices.includes(native.texts[m.license].trimEnd()), `${m.license}: full licence text missing`);
}
assert.equal(sha(readFileSync(file(native.licenseTexts['Apache-2.0']))), 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30', 'Apache-2.0 text must match apache.org/licenses/LICENSE-2.0.txt');

// 4. Shipped copies.
const shipped = (dir, label) => {
  for (const path of REQUIRED_NOTICES) assert.ok(read(dir + path).equals(read('public' + path)), `${path} must ship unchanged in ${label}`);
};
if (args.includes('--built')) {
  shipped('dist', 'dist');
  const release = JSON.parse(read('dist/sw.js').toString().split('\n')[0].slice('const release = '.length, -1));
  for (const path of REQUIRED_NOTICES) {
    assert.ok(release.shell.includes(path), path + ' missing from the offline shell');
    assert.equal(release.hashes[path], sha(read('public' + path)), path + ' offline hash');
  }
}
if (args.includes('--native')) {
  const dir = 'android/app/src/main/assets/public';
  shipped(dir, 'the Android assets');
  const manifest = JSON.parse(read(dir + '/native-release.json'));
  for (const path of REQUIRED_NOTICES) assert.equal(manifest.hashes[path], sha(read('public' + path)), path + ' native hash');
}
console.log(`Licences: upstream MIT notice verbatim, attribution intact, ${listed.length} web packages and ${native.modules.length + native.packages.length} native libraries with verbatim licence texts${args.includes('--built') ? ', shipped in dist and offline shell' : ''}${args.includes('--native') ? ', shipped in Android assets' : ''}.`);
