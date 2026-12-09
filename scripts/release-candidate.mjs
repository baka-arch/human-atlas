// Private signed-candidate gate and packaging (RELEASE.md section 2, RELEASE-AUTHORIZATION.md).
//
//   node scripts/release-candidate.mjs verify     exit 1 unless HEAD may be built as a private candidate
//   node scripts/release-candidate.mjs stamp      verify, then record the generated native inputs for HEAD
//   node scripts/release-candidate.mjs gradle     verify and require a matching stamp (Gradle task
//                                                 validateCandidateAuthorization runs this)
//   node scripts/release-candidate.mjs finalize   verify the signed APK, rename it as a private candidate and
//                                                 write its checksum and candidate record
//
// A private candidate is never a public release. This script never reads or changes
// RELEASE-AUTHORIZATION.json, and its approval never satisfies the web, android or ios targets.
//
// Self-reference: a commit cannot contain its own SHA, so the approval for commit X is not read from X.
// It is read from RELEASE-CANDIDATES.json as committed at the tip of the reviewed integration branch
// (APPROVAL_REF), in a later maintainer commit that has X as an ancestor. X's own copy of the file only
// supplies the approver list. There is no environment variable, command-line flag or file outside Git that
// can approve a candidate.
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync, lstatSync} from 'node:fs';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';

export const LEDGER = 'RELEASE-CANDIDATES.json';
export const APPROVAL_BRANCH = 'docs/human-atlas-technical-audit';
export const APPROVAL_REF = 'refs/remotes/origin/' + APPROVAL_BRANCH;
export const ORIGIN = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)baka-arch\/human-atlas(?:\.git)?\/?$/;
export const TARGET = 'android-candidate';
export const BANNER = 'PRIVATE CANDIDATE — DO NOT DISTRIBUTE';
const APPROVAL_KEYS = ['approvedBy', 'approvedOn', 'commit', 'scope', 'target', 'versionCode', 'versionName'];
// Ignored (untracked) paths that may exist in a candidate checkout. Everything else is an unexpected input.
const IGNORED_ALLOWED = [
  'node_modules', 'node_modules/', 'dist/',
  'android/.gradle/', 'android/.kotlin/', 'android/build/', 'android/app/build/',
  'android/app/src/main/assets/', 'android/app/src/main/res/xml/config.xml',
  'android/capacitor-cordova-android-plugins/', 'android/local.properties', 'android/release-signing.properties',
];
// tsc --noEmit (npm run check) writes tsconfig.tsbuildinfo; it is a type-check cache that no build reads.
const IGNORED_ALLOWED_ANYWHERE = /(^|\/)__pycache__\/$|^tsconfig\.tsbuildinfo$/;
// Build settings that change what the web bundle or manifest contains. Candidates are built without them.
const FORBIDDEN_ENV = /^(ATLAS_(?!RELEASE_(STORE_FILE|STORE_PASSWORD|KEY_ALIAS|KEY_PASSWORD|SIGNING_PROPERTIES)$)|VITE_)/;
const STAMP = 'android/app/build/candidate/inputs.json';
const GENERATED_INPUTS = ['android/app/src/main/assets', 'android/app/src/main/res/xml/config.xml', 'android/capacitor-cordova-android-plugins'];

export class CandidateError extends Error {}
const fail = message => { throw new CandidateError(message); };

const git = (root, args, options = {}) => {
  const result = spawnSync('git', args, {cwd: root, encoding: 'utf8', ...options});
  return {status: result.status, out: (result.stdout || '').trim(), err: (result.stderr || '').trim()};
};

// Strict ledger schema. Any malformed entry rejects the whole ledger (fail closed).
export function parseLedger(text, where) {
  let data;
  try { data = JSON.parse(text); } catch { fail(`${where}: ${LEDGER} is not valid JSON`); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${where}: ${LEDGER} must be an object`);
  const keys = Object.keys(data).sort().join(',');
  if (keys !== 'approvals,approvers,policy') fail(`${where}: ${LEDGER} must have exactly policy, approvers and approvals`);
  if (typeof data.policy !== 'string') fail(`${where}: policy must be text`);
  if (!Array.isArray(data.approvers) || data.approvers.some(name => typeof name !== 'string' || !name.trim()))
    fail(`${where}: approvers must be a list of names`);
  if (!Array.isArray(data.approvals)) fail(`${where}: approvals must be a list`);
  const seen = new Set();
  data.approvals.forEach((entry, index) => {
    const label = `${where}: approvals[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(`${label} must be an object`);
    if (Object.keys(entry).sort().join(',') !== APPROVAL_KEYS.join(','))
      fail(`${label} must have exactly ${APPROVAL_KEYS.join(', ')}`);
    if (typeof entry.commit !== 'string' || !/^[0-9a-f]{40}$/.test(entry.commit)) fail(`${label}.commit must be a full lowercase 40-character commit SHA`);
    if (seen.has(entry.commit)) fail(`${label}: commit ${entry.commit} is approved more than once`);
    seen.add(entry.commit);
    if (entry.target !== TARGET) fail(`${label}.target must be "${TARGET}"`);
    for (const key of ['approvedBy', 'scope', 'versionName'])
      if (typeof entry[key] !== 'string' || !entry[key].trim()) fail(`${label}.${key} must be non-empty text`);
    if (!Number.isInteger(entry.versionCode) || entry.versionCode < 1) fail(`${label}.versionCode must be a positive integer`);
    if (typeof entry.approvedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.approvedOn) ||
        Number.isNaN(Date.parse(entry.approvedOn + 'T00:00:00Z')) || new Date(entry.approvedOn + 'T00:00:00Z').toISOString().slice(0, 10) !== entry.approvedOn)
      fail(`${label}.approvedOn must be a valid YYYY-MM-DD date`);
    if (Date.parse(entry.approvedOn + 'T00:00:00Z') > Date.now() + 36 * 3600e3) fail(`${label}.approvedOn is in the future`);
  });
  return data;
}

function gradleVersion(root) {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  const code = gradle.match(/\bversionCode (\d+)\n/), name = gradle.match(/\bversionName "([^"]+)"/), id = gradle.match(/applicationId "([^"]+)"/);
  if (!code || !name || !id) fail('android/app/build.gradle: versionCode, versionName or applicationId not found');
  return {versionCode: Number(code[1]), versionName: name[1], applicationId: id[1]};
}

// node_modules must be exactly what package-lock.json describes (npm ci), not a hand-modified tree.
function checkDependencies(root) {
  const hiddenPath = join(root, 'node_modules/.package-lock.json');
  if (!existsSync(hiddenPath)) fail('node_modules is missing or was not installed by npm; run npm ci');
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages || {};
  const hidden = JSON.parse(readFileSync(hiddenPath, 'utf8')).packages || {};
  const problems = [];
  for (const [path, info] of Object.entries(hidden)) {
    const locked = lock[path];
    if (!locked) problems.push(path + ' is not in package-lock.json');
    else if (locked.version !== info.version || locked.integrity !== info.integrity) problems.push(path + ' differs from package-lock.json');
  }
  for (const [path, info] of Object.entries(lock))
    if (path && !info.optional && !hidden[path]) problems.push(path + ' is not installed');
  if (problems.length) fail('node_modules does not match package-lock.json (run npm ci): ' + problems.slice(0, 5).join('; '));
}

export function verify({root = repositoryRoot(), env = process.env} = {}) {
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}']).out;
  if (!/^[0-9a-f]{40}$/.test(head)) fail('cannot resolve HEAD to a full commit SHA');

  // 1. Source tree: no tracked change, no untracked file, no unexpected ignored file.
  const status = git(root, ['status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none']);
  if (status.status !== 0) fail('git status failed');
  if (status.out) fail('the source tree is not clean (commit, stash or remove these first):\n' + status.out.split('\n').slice(0, 10).map(line => '  ' + line).join('\n'));
  const ignored = git(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory']).out.split('\n').filter(Boolean);
  const unexpected = ignored.filter(path => !IGNORED_ALLOWED.some(allowed => path === allowed || (allowed.endsWith('/') && path.startsWith(allowed))) && !IGNORED_ALLOWED_ANYWHERE.test(path));
  if (unexpected.length) fail('unexpected ignored files could change the build (remove them or build from a fresh clone):\n' + unexpected.slice(0, 10).map(path => '  ' + path).join('\n'));

  // 2. Build settings that would change the bundle (pilot sign-in, Vite variables). Names only, never values.
  const settings = Object.keys(env).filter(name => FORBIDDEN_ENV.test(name)).sort();
  if (settings.length) fail('unset these build settings for a candidate (pilot sign-in stays off): ' + settings.join(', '));
  checkDependencies(root);

  // 3. The approval: from the reviewed integration branch, never from HEAD itself.
  const origin = git(root, ['remote', 'get-url', 'origin']);
  if (origin.status !== 0 || !ORIGIN.test(origin.out)) fail('remote "origin" must be github.com/baka-arch/human-atlas');
  const approvalCommit = git(root, ['rev-parse', '--verify', '--quiet', APPROVAL_REF + '^{commit}']).out;
  if (!approvalCommit) fail(`${APPROVAL_REF} is missing; run git fetch origin ${APPROVAL_BRANCH}`);
  if (git(root, ['merge-base', '--is-ancestor', head, approvalCommit]).status !== 0)
    fail(`HEAD ${head} is not on ${APPROVAL_BRANCH}; only reviewed, merged commits can be candidates`);
  const ownLedger = parseLedger(readFileSync(join(root, LEDGER), 'utf8'), 'HEAD');
  const shown = git(root, ['show', `${approvalCommit}:${LEDGER}`]);
  if (shown.status !== 0) fail(`${APPROVAL_BRANCH} has no ${LEDGER}; the candidate is not approved`);
  const ledger = parseLedger(shown.out, APPROVAL_BRANCH);
  const approval = ledger.approvals.find(entry => entry.commit === head);
  if (!approval) fail(`no ${TARGET} approval for ${head} on ${APPROVAL_BRANCH} (private candidates are blocked by default)`);
  if (!ownLedger.approvers.includes(approval.approvedBy) || !ledger.approvers.includes(approval.approvedBy))
    fail(`${approval.approvedBy} is not a candidate approver in ${LEDGER}`);
  const version = gradleVersion(root);
  if (approval.versionName !== version.versionName || approval.versionCode !== version.versionCode)
    fail(`the approval is for ${approval.versionName} (${approval.versionCode}) but HEAD builds ${version.versionName} (${version.versionCode})`);
  return {head, approvalCommit, approval, ...version};
}

function walk(root, path, files) {
  const full = join(root, path);
  if (!existsSync(full)) return;
  const info = lstatSync(full);
  if (info.isSymbolicLink()) fail('unexpected symbolic link in generated native inputs: ' + path);
  if (info.isDirectory()) {
    for (const name of readdirSync(full).sort()) {
      const child = path + '/' + name;
      if (child === 'android/capacitor-cordova-android-plugins/build') continue;
      walk(root, child, files);
    }
  } else files.push(path);
}
// Digest of every generated input Gradle packages (web assets, Capacitor config and plugin project).
export function generatedDigest(root) {
  const files = [];
  for (const path of GENERATED_INPUTS) walk(root, path, files);
  if (!files.some(file => file.startsWith('android/app/src/main/assets/public/'))) fail('no generated web assets; run the build through npm run android:candidate');
  const total = createHash('sha256');
  for (const file of files) total.update(file + '\0' + createHash('sha256').update(readFileSync(join(root, file))).digest('hex') + '\n');
  return {files: files.length, sha256: total.digest('hex')};
}

export function stamp(root = repositoryRoot()) {
  const result = verify({root});
  const digest = generatedDigest(root);
  mkdirSync(join(root, 'android/app/build/candidate'), {recursive: true});
  writeFileSync(join(root, STAMP), JSON.stringify({commit: result.head, inputs: digest}, null, 2) + '\n');
  return {...result, inputs: digest};
}

export function gradleGate(root = repositoryRoot()) {
  const result = verify({root});
  if (!existsSync(join(root, STAMP))) fail('generated native inputs were not stamped for this commit; build with npm run android:candidate');
  let recorded;
  try { recorded = JSON.parse(readFileSync(join(root, STAMP), 'utf8')); } catch { fail('the candidate input stamp is unreadable'); }
  if (recorded.commit !== result.head) fail('the generated native inputs were built for another commit; build with npm run android:candidate');
  const digest = generatedDigest(root);
  if (recorded.inputs?.sha256 !== digest.sha256) fail('the generated native inputs changed after they were built; build with npm run android:candidate');
  return result;
}

function apksigner(root) {
  const sdks = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT];
  const local = join(root, 'android/local.properties');
  if (existsSync(local)) {
    const line = readFileSync(local, 'utf8').split('\n').find(text => text.startsWith('sdk.dir='));
    if (line) sdks.push(line.slice('sdk.dir='.length).trim().replace(/\\:/g, ':'));
  }
  for (const sdk of sdks.filter(Boolean)) {
    const tools = join(sdk, 'build-tools');
    if (!existsSync(tools)) continue;
    const versions = readdirSync(tools).filter(name => /^\d+\.\d+\.\d+$/.test(name)).sort((a, b) => b.localeCompare(a, undefined, {numeric: true}));
    for (const version of versions) if (existsSync(join(tools, version, 'apksigner'))) return join(tools, version, 'apksigner');
  }
  fail('apksigner not found; set ANDROID_HOME to an SDK with build-tools 36.0.0');
}

export function finalize(root = repositoryRoot()) {
  const result = gradleGate(root);
  const built = join(root, 'android/app/build/outputs/apk/release/app-release.apk');
  if (!existsSync(built)) fail('android/app/build/outputs/apk/release/app-release.apk was not built');
  if (statSync(built).mtimeMs < statSync(join(root, STAMP)).mtimeMs) fail('app-release.apk is older than the candidate input stamp');
  const check = spawnSync(apksigner(root), ['verify', '--verbose', '--print-certs', built], {encoding: 'utf8'});
  const report = (check.stdout || '') + (check.stderr || '');
  if (check.status !== 0) fail('apksigner could not verify the APK');
  for (const scheme of ['v2', 'v3'])
    if (!new RegExp(`Verified using ${scheme} scheme \\(APK Signature Scheme ${scheme}\\): true`).test(report)) fail(`the APK is not signed with the ${scheme} scheme`);
  if (/Signer #2/.test(report)) fail('the APK has more than one signer');
  const certificate = report.match(/Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})/)?.[1];
  if (!certificate) fail('apksigner did not report the signer certificate SHA-256 digest');
  if (/CN=Android Debug/.test(report)) fail('the APK is signed with a debug certificate');

  const short = result.head.slice(0, 12);
  const base = `human-atlas-${result.versionName}-${short}-PRIVATE-CANDIDATE-DO-NOT-DISTRIBUTE`;
  const outDir = join(root, 'android/app/build/outputs/candidate');
  mkdirSync(outDir, {recursive: true});
  const apk = join(outDir, base + '.apk');
  renameSync(built, apk); // no release-signed APK is left under a neutral name
  const bytes = readFileSync(apk);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  writeFileSync(join(outDir, base + '.apk.sha256'), `${sha256}  ${base}.apk\n`);
  const record = {
    kind: 'private signed candidate', warning: BANNER,
    commit: result.head, approvalCommit: result.approvalCommit,
    approval: {approvedBy: result.approval.approvedBy, approvedOn: result.approval.approvedOn, scope: result.approval.scope},
    applicationId: result.applicationId, versionName: result.versionName, versionCode: result.versionCode,
    apk: {file: base + '.apk', bytes: bytes.length, sha256},
    signerCertificateSha256: certificate,
    builtAt: new Date().toISOString(),
    acceptance: {status: 'pending', devices: [], checks: [], notes: 'Record device results in ANDROID-VALIDATION.md, "Signed candidates".'},
  };
  writeFileSync(join(outDir, base + '.record.json'), JSON.stringify(record, null, 2) + '\n');
  return {record, apk: relative(root, apk)};
}

export function repositoryRoot(cwd = process.cwd()) {
  const result = git(cwd, ['rev-parse', '--show-toplevel']);
  if (result.status !== 0) fail('not inside a Git checkout');
  return result.out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const command = process.argv[2];
  const line = '='.repeat(BANNER.length + 4);
  try {
    if (command === 'verify') {
      const r = verify();
      console.log(`Private candidate approved: ${r.head} (${r.versionName}, ${r.versionCode}) by ${r.approval.approvedBy} on ${r.approval.approvedOn}; approval in ${r.approvalCommit.slice(0, 12)}. Not a public release.`);
    } else if (command === 'stamp') {
      const r = stamp();
      console.log(`Private candidate inputs stamped for ${r.head}: ${r.inputs.files} generated files, ${r.inputs.sha256.slice(0, 16)}…`);
    } else if (command === 'gradle') {
      const r = gradleGate();
      console.log(`Private candidate gate passed for ${r.head}. ${BANNER}.`);
    } else if (command === 'finalize') {
      const {record, apk} = finalize();
      console.log(`\n${line}\n  ${BANNER}\n${line}\n${apk}\n  commit   ${record.commit}\n  bytes    ${record.apk.bytes}\n  SHA-256  ${record.apk.sha256}\n  signer   ${record.signerCertificateSha256}\n` +
        'Keep it in access-controlled storage. Never upload it to CI, GitHub Releases, stores, chat or file sharing.\n' +
        'Record device acceptance in ANDROID-VALIDATION.md. Public release later publishes these same bytes only after the\n' +
        'android target is authorized in RELEASE-AUTHORIZATION.json (RELEASE.md, section 4).');
    } else {
      console.error('Usage: node scripts/release-candidate.mjs <verify|stamp|gradle|finalize>');
      process.exit(2);
    }
  } catch (error) {
    if (!(error instanceof CandidateError)) throw error;
    console.error(`Private candidate refused: ${error.message}\nSee RELEASE.md, "Private signed candidate".`);
    process.exit(1);
  }
}
