// A1 local-only packaging and approval validation. There is no Azure client in this tool.
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {deadline, exactKeys, GUID, HOSTNAME, parseManifest, safePath, SHA256, sha256} from './azure-candidate-server.mjs';
import {makeZip, readZip, ZIP_LIMIT} from './azure-candidate-zip.mjs';
import {APPROVAL_REF, checkDependencies, checkLockfile, checkOrigin, FETCH_MAX_AGE, listIgnored, MAX_LIFETIME_DAYS, modulesDigest, repositoryRoot} from './web-candidate.mjs';
import {layout, sentinelBytes, validateOutput, VALIDATORS, viteBuild} from './web-candidate-package.mjs';

export const STATE = '.azure-candidate';
export const LEDGER = 'AZURE-WEB-CANDIDATES.json';
const TARGET = 'azure-web-candidate';
const DAY = 86_400_000;
const SERVER = 'scripts/azure-candidate-server.mjs';
const EXTRA = ['x.map', 'assets/x.js', 'models/x.bin', 'models/x.bin.gz'];
const PLACEHOLDER = Object.freeze({
  'index.html': '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Not available</title><p>Nothing is published at this address.</p></html>\n',
  'robots.txt': 'User-agent: *\nDisallow: /\n',
});
const fail = message => { throw new Error(message); };
const sha = value => typeof value === 'string' && SHA256.test(value);
const commitSha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const date = value => {
  if (typeof value !== 'string') fail('invalid Azure approval date');
  return deadline(value + 'T00:00:00Z');
};
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const read = (path, max = 4 * 1024 * 1024) => {
  const info = lstatSync(path);
  if (!info.isFile() || info.size > max) fail('refusing non-regular or oversized input file');
  return readFileSync(path);
};
const readJson = path => JSON.parse(read(path).toString('utf8'));

export function bindTarget(value) {
  const fields = ['schema', 'tenantId', 'subscriptionId', 'resourceId', 'hostname'];
  if (!exactKeys(value, fields) || value.schema !== 'atlas-azure-candidate-target/1' ||
      !['tenantId', 'subscriptionId', 'resourceId', 'hostname'].every(key => typeof value[key] === 'string') ||
      !GUID.test(value.tenantId) || !GUID.test(value.subscriptionId) || !HOSTNAME.test(value.hostname))
    fail('invalid Azure target binding');
  const resourceId = value.resourceId.toLowerCase();
  const match = /^\/subscriptions\/([^/]+)\/resourcegroups\/([a-z0-9_.()-]{1,90})\/providers\/microsoft\.web\/sites\/([a-z0-9-]{1,60})$/.exec(resourceId);
  if (!match || match[1] !== value.subscriptionId || match[2].endsWith('.')) fail('Azure target must be a site in the bound subscription');
  const target = {schema: value.schema, tenantId: value.tenantId, subscriptionId: value.subscriptionId, resourceId, hostname: value.hostname};
  return {target, targetSha256: sha256(JSON.stringify(target))};
}

export function parseAzureApprovals(text) {
  const data = JSON.parse(text);
  if (!exactKeys(data, ['schema', 'approvalBranch', 'approvers', 'approvals']) ||
      data.schema !== 'atlas-azure-candidate-approvals/1' || data.approvalBranch !== 'main' ||
      !Array.isArray(data.approvers) || !data.approvers.length || new Set(data.approvers).size !== data.approvers.length ||
      !data.approvers.every(name => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9-]{0,38}$/.test(name)) || !Array.isArray(data.approvals))
    fail('invalid Azure approval ledger');
  const seen = new Set();
  for (const entry of data.approvals) {
    if (!exactKeys(entry, ['commit', 'target', 'scope', 'targetSha256', 'approvedBy', 'approvedOn', 'expiresOn']) ||
        !commitSha(entry.commit) || entry.target !== TARGET || entry.scope !== 'private' ||
        !sha(entry.targetSha256) || !data.approvers.includes(entry.approvedBy)) fail('invalid Azure approval entry');
    const from = date(entry.approvedOn);
    const until = date(entry.expiresOn);
    if (until <= from || until - from > MAX_LIFETIME_DAYS * DAY) fail('invalid Azure approval lifetime');
    const key = entry.commit + ':' + entry.targetSha256;
    if (seen.has(key)) fail('duplicate Azure approval');
    seen.add(key);
  }
  return data;
}

export function selectAzureApproval(own, main, {head, targetSha256, now = Date.now()}) {
  const entry = main.approvals.find(item => item.commit === head && item.targetSha256 === targetSha256);
  if (!entry || !own.approvers.includes(entry.approvedBy)) fail('no Azure approval for this commit and exact target binding');
  if (now < date(entry.approvedOn) || now >= date(entry.expiresOn)) fail('Azure approval is outside its UTC lifetime');
  return entry;
}

function git(root, args) {
  const result = spawnSync('git', args, {cwd: root, encoding: 'utf8'});
  if (result.status !== 0) fail('Git verification failed for ' + args[0]);
  return result.stdout.trim();
}

function checkSource(root, env) {
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!commitSha(head) || git(root, ['status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none']))
    fail('Azure packaging requires a clean exact-commit checkout');
  for (const path of listIgnored(root)) {
    if (path === 'node_modules' || /^(node_modules|dist|\.azure-candidate)\/$/.test(path) ||
        path === 'tsconfig.tsbuildinfo' || /(^|\/)__pycache__\/$/.test(path)) continue;
    fail('unexpected ignored build input; use a separate fresh Azure checkout');
  }
  if (Object.keys(env).some(name => /^(ATLAS_|VITE_)/.test(name))) fail('unset application build overrides before Azure packaging');
  checkOrigin(root);
  const own = parseAzureApprovals(git(root, ['show', 'HEAD:' + LEDGER]));
  return {head, own};
}

function stateRoot(root) {
  const state = join(root, STATE);
  if (!existsSync(state)) mkdirSync(state, {mode: 0o700});
  if (!lstatSync(state).isDirectory()) fail('Azure state must be a real directory');
  return state;
}

function locked(state, run) {
  const lock = join(state, '.lock');
  mkdirSync(lock, {mode: 0o700});
  try { return run(); } finally { rmSync(lock, {recursive: true}); }
}

function fetchApproval(root, state) {
  git(root, ['fetch', '--quiet', '--no-tags', 'origin', '+refs/heads/main:' + APPROVAL_REF]);
  const shown = git(root, ['ls-remote', '--exit-code', 'origin', 'refs/heads/main']).split(/\s/)[0];
  const main = git(root, ['rev-parse', '--verify', APPROVAL_REF + '^{commit}']);
  if (!commitSha(main) || main !== shown) fail('local approval revision differs from GitHub main');
  writeFileSync(join(state, 'fetch.json'), json({main, fetchedAt: Date.now()}), {mode: 0o600, flag: 'wx'});
  return {main};
}

function verifyApproval(root, state, source, binding) {
  const fetch = readJson(join(state, 'fetch.json'));
  const main = git(root, ['rev-parse', '--verify', APPROVAL_REF + '^{commit}']);
  const ago = Date.now() - fetch.fetchedAt;
  if (!exactKeys(fetch, ['main', 'fetchedAt']) || !Number.isSafeInteger(fetch.fetchedAt) ||
      main !== fetch.main || !(ago >= 0 && ago <= FETCH_MAX_AGE) || main === source.head)
    fail('fetch current main and require a later reviewed Azure approval revision');
  git(root, ['merge-base', '--is-ancestor', source.head, main]);
  const approved = parseAzureApprovals(git(root, ['show', main + ':' + LEDGER]));
  return {approvalCommit: main, approval: selectAzureApproval(source.own, approved, {head: source.head, targetSha256: binding.targetSha256})};
}

function cleanEnv(env) { return {PATH: env.PATH || '/usr/bin:/bin', HOME: env.HOME || '/nonexistent'}; }
function run(root, env, command, args) {
  if (spawnSync(command, args, {cwd: root, env: cleanEnv(env), stdio: ['ignore', process.stderr, process.stderr]}).status !== 0)
    fail('local command failed: ' + args[0]);
}
function dependencies(root) { return {lockfile: checkDependencies(root), modules: modulesDigest(root).sha256}; }

function install(root, state, source, env) {
  checkLockfile(readJson(join(root, 'package-lock.json'), ZIP_LIMIT));
  run(root, env, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', join(state, 'npm-cache')]);
  if (checkSource(root, env).head !== source.head) fail('HEAD changed during dependency installation');
  writeFileSync(join(state, 'install.json'), json({commit: source.head, ...dependencies(root)}), {mode: 0o600});
}

function placeholder() {
  return new Map(Object.entries(PLACEHOLDER).map(([path, bytes]) => [path, Buffer.from(bytes)]));
}

export function sentinel(layoutRows, nonce) {
  if (!sha(nonce) || !Array.isArray(layoutRows) || !layoutRows.some(row => Array.isArray(row) && row[0] === 'index.html'))
    fail('invalid sentinel layout or nonce');
  const files = new Map(), groups = new Map();
  let total = 0;
  for (const row of layoutRows) {
    if (!Array.isArray(row) || row.length !== 3) fail('invalid sentinel layout entry');
    const [path, size, group] = row;
    if (!safePath(path) || path.endsWith('.map') || files.has(path) || EXTRA.includes(path) ||
        !Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(group) || group < 0)
      fail('invalid or duplicate sentinel layout entry');
    total += size;
    if (total > ZIP_LIMIT) fail('sentinel exceeds F1 storage ceiling');
    if (!groups.has(group)) groups.set(group, sentinelBytes(nonce, size, group));
    const bytes = groups.get(group);
    if (bytes.length !== size) fail('sentinel duplicates disagree on size');
    files.set(path, bytes);
  }
  for (const path of EXTRA) files.set(path, sentinelBytes(nonce, 144, path));
  return files;
}

function buildShape(root, state, source, env) {
  const installed = readJson(join(state, 'install.json'));
  const assertInputs = () => {
    const current = dependencies(root);
    if (!exactKeys(installed, ['commit', 'lockfile', 'modules']) || installed.commit !== source.head ||
        current.lockfile !== installed.lockfile || current.modules !== installed.modules || checkSource(root, env).head !== source.head)
      fail('Azure clean source or frozen dependency record changed; run install first');
  };
  assertInputs();
  const dist = join(root, 'dist');
  if (existsSync(dist) && !lstatSync(dist).isDirectory()) fail('dist must be a real directory');
  rmSync(dist, {recursive: true, force: true});
  try {
    run(root, env, process.execPath, ['scripts/validate-provenance.mjs', '--release']);
    viteBuild(root, env);
    const output = validateOutput(dist, root);
    for (const args of VALIDATORS) run(root, env, process.execPath, args);
    assertInputs();
    return {shape: layout(output.entries), contentHashes: new Set(output.entries.map(file => file.sha256))};
  } finally { rmSync(dist, {recursive: true, force: true}); }
}

export function archive({kind, commit, binding, expiresAt, server, shape = null, nonce = null, contentHashes}) {
  if (!['placeholder', 'sentinel'].includes(kind)) fail('Phase A1 only packages harmless fixtures');
  if (kind === 'placeholder' && (shape !== null || nonce !== null)) fail('placeholder must omit sentinel metadata');
  const files = kind === 'placeholder' ? placeholder() : sentinel(shape, nonce);
  const inventory = [...files].map(([path, bytes]) => ({path, bytes: bytes.length, sha256: sha256(bytes)}))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  if (kind === 'sentinel' && contentHashes && inventory.some(file => file.bytes && contentHashes.has(file.sha256)))
    fail('sentinel unexpectedly matches bytes from the validated build');
  const manifest = json({schema: 'atlas-azure-candidate-manifest/1', kind, commit, targetSha256: binding.targetSha256,
    hostname: binding.target.hostname, expiresAt, serverSha256: sha256(server), files: inventory});
  parseManifest(manifest.toString('utf8'));
  const zip = makeZip([['server.mjs', server], ['manifest.json', manifest], ...[...files].map(([name, bytes]) => ['static/' + name, bytes])]);
  const unique = new Map(inventory.map(file => [file.sha256, file.bytes]));
  const record = {schema: 'atlas-azure-candidate-record/1', kind, commit, targetSha256: binding.targetSha256, expiresAt,
    approvalCommit: null, manifestSha256: sha256(manifest), zipSha256: sha256(zip), zipBytes: zip.length,
    staticBytes: inventory.reduce((sum, file) => sum + file.bytes, 0), uniqueStaticBytes: [...unique.values()].reduce((sum, size) => sum + size, 0),
    shape, nonce};
  return {zip, record};
}

function verifyZip(root, directory, binding, kind, head) {
  if (!lstatSync(directory).isDirectory()) fail('invalid local artifact directory');
  const record = readJson(join(directory, 'record.json'));
  if (record.kind !== kind || record.commit !== head || record.targetSha256 !== binding.targetSha256 || deadline(record.expiresAt) <= Date.now())
    fail('archive record is expired or differs from the current checkout or target');
  const actual = read(join(directory, 'candidate.zip'), ZIP_LIMIT);
  const expected = archive({kind, commit: head, binding, expiresAt: record.expiresAt, server: read(join(root, SERVER)), shape: record.shape, nonce: record.nonce});
  readZip(actual);
  if (!actual.equals(expected.zip) || !json(record).equals(json(expected.record))) fail('archive or seal differs from the re-derived fixture');
  return record;
}

const usage = 'Usage: node scripts/azure-candidate.mjs <install|fetch|binding|verify-approval|package|placeholder <UTC-expiry>|sentinel <UTC-expiry>|verify <placeholder|sentinel>>';
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [command, arg, ...extra] = process.argv.slice(2);
  const simple = ['install', 'fetch', 'binding', 'verify-approval', 'package'];
  if (extra.length || !(simple.includes(command) && arg === undefined ||
      ['placeholder', 'sentinel'].includes(command) && arg ||
      command === 'verify' && ['placeholder', 'sentinel'].includes(arg))) {
    console.error(usage);
    process.exitCode = 2;
  } else try {
    const root = repositoryRoot(), env = process.env;
    const source = checkSource(root, env);
    const state = stateRoot(root);
    const result = locked(state, () => {
      if (command === 'install') return install(root, state, source, env);
      if (command === 'fetch') {
        rmSync(join(state, 'fetch.json'), {force: true});
        return fetchApproval(root, state);
      }
      const binding = bindTarget(readJson(join(state, 'target.json')));
      if (command === 'binding') return {targetSha256: binding.targetSha256};
      if (command === 'verify-approval' || command === 'package') {
        const approval = verifyApproval(root, state, source, binding);
        if (command === 'package') fail('content packaging remains disabled in Phase A1');
        return approval;
      }
      if (command === 'verify') return verifyZip(root, join(state, arg), binding, arg, source.head);
      const until = deadline(arg);
      if (!(until > Date.now() && until <= Date.now() + MAX_LIFETIME_DAYS * DAY)) fail('fixture deadline must be current and within 14 days');
      const {shape, contentHashes} = command === 'sentinel' ? buildShape(root, state, source, env) : {shape: null};
      const nonce = shape ? randomBytes(32).toString('hex') : null;
      const built = archive({kind: command, commit: source.head, binding, expiresAt: arg, server: read(join(root, SERVER)), shape, nonce, contentHashes});
      const temp = mkdtempSync(join(state, '.staging-'));
      try {
        writeFileSync(join(temp, 'candidate.zip'), built.zip, {mode: 0o600});
        writeFileSync(join(temp, 'record.json'), json(built.record), {mode: 0o600});
        verifyZip(root, temp, binding, command, source.head);
        const destination = join(state, command);
        if (existsSync(destination) && !lstatSync(destination).isDirectory()) fail('artifact destination must be a real directory');
        rmSync(destination, {recursive: true, force: true});
        renameSync(temp, destination);
        return {directory: STATE + '/' + command, manifestSha256: built.record.manifestSha256, zipSha256: built.record.zipSha256, zipBytes: built.record.zipBytes};
      } finally { rmSync(temp, {recursive: true, force: true}); }
    });
    if (result) console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('Azure candidate refused: ' + error.message);
    process.exitCode = 1;
  }
}
