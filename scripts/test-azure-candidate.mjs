// Offline tests only. All identities are fixtures and HTTP stays on loopback.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {archive, bindTarget, LEDGER, parseAzureApprovals, selectAzureApproval, sentinel} from './azure-candidate.mjs';
import {createCandidateServer, FIXTURE_HOST, FIXTURE_PRINCIPAL, FIXTURE_TENANT, parseManifest, sha256} from './azure-candidate-server.mjs';
import {makeZip, readZip} from './azure-candidate-zip.mjs';
import {parseLedger as parseVercel} from './web-candidate.mjs';
import {parseLedger as parseAndroid} from './release-candidate.mjs';

const root = mkdtempSync(join(tmpdir(), 'atlas-azure-a1-test-'));
const repo = resolve(import.meta.dirname, '..');
const serverBytes = readFileSync(join(repo, 'scripts/azure-candidate-server.mjs'));
const fakeId = FIXTURE_TENANT.replace(/1$/, '3');
const config = {schema: 'atlas-azure-candidate-target/1', tenantId: FIXTURE_TENANT, subscriptionId: fakeId,
  resourceId: `/subscriptions/${fakeId}/resourceGroups/Fixture/providers/Microsoft.Web/sites/atlas-a1-fixture`, hostname: FIXTURE_HOST};
const binding = bindTarget(config);
const commit = 'a'.repeat(40);
const expiresAt = '2026-12-24T00:00:00Z';
const from = Date.parse('2026-12-20T00:00:00Z');
const options = {kind: 'placeholder', commit, binding, expiresAt, server: serverBytes};

try {
  for (const target of [
    {...config, hostname: 'atlas.scm.azurewebsites.net'}, {...config, hostname: FIXTURE_HOST + '.example.org'},
    {...config, subscriptionId: FIXTURE_PRINCIPAL}, {...config, resourceId: config.resourceId + '/slots/test'},
    {...config, tenantId: [FIXTURE_TENANT]}, {...config, extra: 'fixture'},
  ]) assert.throws(() => bindTarget(target), /Azure target/);
  assert.equal(bindTarget({...config, resourceId: config.resourceId.toUpperCase()}).targetSha256, binding.targetSha256);
  assert.equal(bindTarget({hostname: config.hostname, ...config}).targetSha256, binding.targetSha256, 'binding ignores JSON key order');
  assert.notEqual(bindTarget({...config, hostname: 'other.azurewebsites.net'}).targetSha256, binding.targetSha256);

  const raw = readFileSync(join(repo, LEDGER), 'utf8');
  const own = parseAzureApprovals(raw);
  assert.deepEqual(own.approvals, []);
  assert.throws(() => parseVercel(raw, 'fixture'), /WEB-CANDIDATES|keys|branch/i);
  assert.throws(() => parseAndroid(raw, 'fixture'), /RELEASE-CANDIDATES|keys|branch/i);
  for (const name of ['WEB-CANDIDATES.json', 'RELEASE-CANDIDATES.json'])
    assert.throws(() => parseAzureApprovals(readFileSync(join(repo, name), 'utf8')), /invalid Azure approval/);
  const entry = {commit, target: 'azure-web-candidate', scope: 'private', targetSha256: binding.targetSha256,
    approvedBy: own.approvers[0], approvedOn: '2026-12-20', expiresOn: '2026-12-24'};
  const approval = approvals => parseAzureApprovals(JSON.stringify({...own, approvals}));
  const lookup = (main, over = {}) => selectAzureApproval(own, main, {head: commit, targetSha256: binding.targetSha256, now: from, ...over});
  for (const wrong of [
    {...entry, target: 'web-candidate'}, {...entry, scope: 'public'}, {...entry, commit: 'abcd'},
    {...entry, approvedBy: 'Unlisted'}, {...entry, approvedOn: '2026-02-30'}, {...entry, expiresOn: '2027-01-20'},
    {...entry, expiresOn: '2026-12-20'}, {...entry, targetSha256: ['f'.repeat(64)]}, {...entry, extra: true},
  ]) assert.throws(() => approval([wrong]), /invalid/);
  assert.throws(() => approval([entry, entry]), /duplicate/);
  assert.throws(() => lookup(own), /no Azure approval/);
  assert.throws(() => lookup(approval([entry]), {now: from - 1}), /UTC lifetime/);
  assert.throws(() => lookup(approval([entry]), {now: Date.parse(expiresAt)}), /UTC lifetime/);
  assert.throws(() => lookup(approval([entry]), {head: 'b'.repeat(40)}), /no Azure approval/);
  assert.throws(() => lookup(approval([entry]), {targetSha256: 'b'.repeat(64)}), /no Azure approval/);
  assert.deepEqual(lookup(approval([entry])), entry);

  const placeholder = archive(options);
  assert.deepEqual(archive(options).zip, placeholder.zip);
  assert.throws(() => archive({...options, kind: 'content'}), /harmless fixtures/);
  const entries = readZip(placeholder.zip);
  assert.deepEqual([...entries.keys()], ['manifest.json', 'server.mjs', 'static/index.html', 'static/robots.txt']);
  assert.doesNotMatch(entries.get('static/index.html').toString(), /atlas|anatomy|clinical/i);
  for (const path of ['../outside', 'static/../index.html', './hidden', '/absolute', 'a\\b', 'a//b', 'a/%2e%2e/b', '.git/config', 'file\0']) {
    assert.throws(() => makeZip([[path, Buffer.from('fixture')]]), /invalid/);
  }
  assert.throws(() => makeZip([['a', Buffer.alloc(0)], ['a', Buffer.alloc(0)]]), /duplicate/);
  const corrupt = (offset, value) => {
    const bytes = Buffer.from(placeholder.zip);
    bytes[offset] ^= value;
    return bytes;
  };
  for (const malformed of [
    Buffer.alloc(0), placeholder.zip.subarray(0, -1), Buffer.concat([placeholder.zip, Buffer.from('extra')]),
    corrupt(8, 8), corrupt(14, 1), corrupt(30, 128), corrupt(placeholder.zip.length - 12, 1),
  ]) assert.throws(() => readZip(malformed), /ZIP/);
  assert.deepEqual(makeZip([...entries].reverse()), placeholder.zip);

  const shape = [['index.html', 256, 0], ['models/a.bin', 128, 1], ['models/alias/a.bin', 128, 1]];
  assert.throws(() => archive({...options, shape}), /omit sentinel metadata/);
  const rehearsal = archive({...options, kind: 'sentinel', shape, nonce: 'b'.repeat(64)});
  const rehearsalFiles = readZip(rehearsal.zip);
  const randomIndex = rehearsalFiles.get('static/index.html');
  assert.equal(randomIndex.length, 256);
  assert.match(randomIndex.subarray(0, 80).toString(), /^atlas-sentinel-b+/);
  assert.equal(rehearsalFiles.get('static/models/a.bin').length, 128);
  assert.deepEqual(rehearsalFiles.get('static/models/a.bin'), rehearsalFiles.get('static/models/alias/a.bin'));
  assert.ok(rehearsalFiles.has('static/x.map'));
  assert.deepEqual(archive({...options, kind: 'sentinel', shape, nonce: 'b'.repeat(64)}).zip, rehearsal.zip);
  assert.notDeepEqual(archive({...options, kind: 'sentinel', shape, nonce: 'c'.repeat(64)}).zip, rehearsal.zip);
  assert.throws(() => archive({...options, kind: 'sentinel', shape, nonce: 'b'.repeat(64), contentHashes: new Set([sha256(randomIndex)])}), /matches bytes/);
  assert.throws(() => sentinel([...shape, ['index.html', 2, 0]], 'b'.repeat(64)), /duplicate/);
  assert.throws(() => sentinel([...shape, ['different', 2, 0]], 'b'.repeat(64)), /disagree/);
  assert.throws(() => sentinel([...shape, ['assets/x.js', 2, 0]], 'b'.repeat(64)), /invalid/);

  function extract(files, name) {
    const dir = join(root, name);
    mkdirSync(dir);
    for (const [path, bytes] of files) {
      mkdirSync(dirname(join(dir, path)), {recursive: true});
      writeFileSync(join(dir, path), bytes);
    }
    return dir;
  }
  const expected = {manifestSha256: rehearsal.record.manifestSha256, targetSha256: binding.targetSha256, expiresAt,
    hostname: FIXTURE_HOST, tenantId: FIXTURE_TENANT, principalId: FIXTURE_PRINCIPAL};
  const dir = extract(rehearsalFiles, 'verified');
  for (const [name, alter, reason] of [
    ['extra', location => writeFileSync(join(location, 'unexpected.txt'), 'extra'), /unexpected/],
    ['empty-directory', location => mkdirSync(join(location, 'static/unexpected')), /unexpected/],
    ['missing', location => rmSync(join(location, 'static/index.html')), /missing/],
    ['wrong-size', location => writeFileSync(join(location, 'static/index.html'), 'bad'), /size/],
    ['same-size', location => writeFileSync(join(location, 'static/index.html'), Buffer.alloc(256)), /integrity/],
    ['changed-launcher', location => writeFileSync(join(location, 'server.mjs'), 'changed'), /integrity/],
    ['changed-manifest', location => writeFileSync(join(location, 'manifest.json'), '{}'), /seal/],
    ['symlink', location => {rmSync(join(location, 'static/index.html')); symlinkSync(join(dir, 'static/index.html'), join(location, 'static/index.html'));}, /unexpected/],
  ]) {
    const location = extract(rehearsalFiles, name);
    alter(location);
    await assert.rejects(createCandidateServer({root: location, expected, clock: () => from}), reason);
  }
  const manifest = JSON.parse(rehearsalFiles.get('manifest.json'));
  assert.throws(() => parseManifest(JSON.stringify({...manifest, files: [...manifest.files, ...manifest.files]})), /duplicate/);
  assert.throws(() => parseManifest(JSON.stringify({...manifest, kind: 'content'})), /A1/);
  await assert.rejects(createCandidateServer({root: dir, expected: {...expected, targetSha256: '0'.repeat(64)}, clock: () => from}), /target/);
  await assert.rejects(createCandidateServer({root: dir, expected, clock: () => Date.parse(expiresAt)}), /expired/);

  let now = from;
  let principal = null;
  const clock = () => now;
  const defaultServer = await createCandidateServer({root: dir, expected, clock});
  const server = await createCandidateServer({root: dir, expected, clock, authenticate: () => principal});
  async function listen(server) {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return (path, {method = 'GET', headers = {}} = {}) => new Promise((resolve, reject) => {
      const req = httpRequest({host: '127.0.0.1', port: server.address().port, path, method, headers: {Host: FIXTURE_HOST, ...headers}}, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({status: response.statusCode, headers: response.headers, bytes: Buffer.concat(chunks)}));
        response.on('error', reject);
      });
      req.on('error', reject);
      req.end();
    });
  }
  try {
    const anonymous = await listen(defaultServer);
    const get = await listen(server);
    assert.equal((await anonymous('/', {headers: {'x-ms-client-principal': 'synthetic', 'x-atlas-a1-fixture': 'synthetic'}})).status, 401);
    for (const path of ['/', '/models/a.bin', '/__candidate', '/x.map']) {
      const result = await get(path, {headers: {Range: 'bytes=0-9'}});
      assert.equal(result.status, 401);
      assert.equal(result.bytes.length, 0);
      assert.equal(result.headers['cache-control'], 'private, no-store');
    }
    principal = {tenantId: FIXTURE_TENANT, objectId: fakeId};
    assert.equal((await get('/')).status, 403);
    principal = {tenantId: fakeId, objectId: FIXTURE_PRINCIPAL};
    assert.equal((await get('/')).status, 403);
    principal = {tenantId: FIXTURE_TENANT, objectId: FIXTURE_PRINCIPAL};
    assert.equal((await get('/', {headers: {Host: 'different.azurewebsites.net'}})).status, 421);
    for (const path of ['/../manifest.json', '/static/../server.mjs', '/%2e%2e/manifest.json', '/%2findex.html', '//index.html',
      '/index.html/', '/manifest.json', '/server.mjs', '/unexpected', '/.auth/me', 'http://localhost/index.html']) assert.equal((await get(path)).status, 404, path);
    assert.equal((await get('/', {method: 'POST'})).status, 405);
    const page = await get('/?cache=1');
    assert.equal(page.status, 200);
    assert.deepEqual(page.bytes, randomIndex);
    assert.equal(page.headers['x-robots-tag'], 'noindex, nofollow, noarchive');
    assert.equal(page.headers['x-content-type-options'], 'nosniff');
    const head = await get('/', {method: 'HEAD'});
    assert.equal(head.bytes.length, 0);
    assert.equal(head.headers['content-length'], '256');
    const range = await get('/models/a.bin', {headers: {Range: 'bytes=5-12'}});
    assert.equal(range.status, 206);
    assert.deepEqual(range.bytes, rehearsalFiles.get('static/models/a.bin').subarray(5, 13));
    assert.equal(range.headers['content-range'], 'bytes 5-12/128');
    for (const invalid of ['bytes=500-600', 'bytes=1-9,20-30', 'bytes=10-1']) assert.equal((await get('/', {headers: {Range: invalid}})).status, 416);
    assert.deepEqual(JSON.parse((await get('/__candidate')).bytes), {manifestSha256: expected.manifestSha256, expiresAt});
    now = Date.parse(expiresAt);
    assert.equal((await get('/models/a.bin')).status, 410);
    assert.equal((await get('/__candidate', {method: 'HEAD'})).status, 410);
    now = from;
    writeFileSync(join(dir, 'static/index.html'), Buffer.alloc(256));
    assert.equal((await get('/')).status, 503);
    assert.equal((await get('/models/a.bin')).status, 503, 'tampering quarantines the whole instance');
  } finally {
    defaultServer.close();
    server.close();
  }

  const sandbox = join(root, 'checkout');
  mkdirSync(join(sandbox, 'scripts'), {recursive: true});
  const git = args => {
    const r = spawnSync('git', args, {cwd: sandbox, encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
  };
  git(['init', '-q']);
  git(['remote', 'add', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  copyFileSync(join(repo, 'scripts/azure-candidate-server.mjs'), join(sandbox, 'scripts/azure-candidate-server.mjs'));
  copyFileSync(join(repo, LEDGER), join(sandbox, LEDGER));
  writeFileSync(join(sandbox, '.gitignore'), '/.azure-candidate/\n');
  git(['add', '.']);
  git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']);
  mkdirSync(join(sandbox, '.azure-candidate'));
  writeFileSync(join(sandbox, '.azure-candidate/target.json'), JSON.stringify(config));
  const cli = args => spawnSync(process.execPath, [join(repo, 'scripts/azure-candidate.mjs'), ...args], {
    cwd: sandbox, encoding: 'utf8', env: {PATH: process.env.PATH, HOME: process.env.HOME},
  });
  const next = new Date(Date.now() + 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  for (const args of [['deploy'], ['upload'], ['placeholder', next, '--force'], ['verify', '../outside']])
    assert.equal(cli(args).status, 2, args.join(' '));
  assert.equal(cli(['package']).status, 1, 'an empty ledger cannot produce a content ZIP');
  const prepared = cli(['placeholder', next]);
  assert.equal(prepared.status, 0, prepared.stderr);
  assert.equal(cli(['verify', 'placeholder']).status, 0);
  const zipPath = join(sandbox, '.azure-candidate/placeholder/candidate.zip');
  const validZip = readFileSync(zipPath);
  writeFileSync(zipPath, makeZip([...readZip(validZip), ['static/unexpected.txt', Buffer.from('fixture')]]));
  assert.equal(cli(['verify', 'placeholder']).status, 1, 'a well-formed archive with an extra file still refuses');
  writeFileSync(zipPath, validZip);
  assert.equal(cli(['placeholder', '2000-01-01T00:00:00Z']).status, 1);
  writeFileSync(join(sandbox, 'unexpected.txt'), 'dirty');
  assert.equal(cli(['placeholder', next]).status, 1, 'dirty checkout refused');
} finally {
  rmSync(root, {recursive: true, force: true});
}
console.log('Azure A1 offline checks passed: isolated approvals and target binding, canonical ZIP and sentinel, strict startup integrity, local authorization, paths, ranges and expiry.');
