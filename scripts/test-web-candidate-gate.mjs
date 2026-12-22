// Private web candidate authorization regression tests, step W1 (docs/release/WEB-CANDIDATE-DESIGN.md,
// RELEASE.md section 2a, scripts/web-candidate.mjs).
//   node scripts/test-web-candidate-gate.mjs   ledger, lifetime, approval, clean-tree, dependency, fetch-freshness
//                                              and cross-gate checks in a temporary clone (needs npm ci; tests
//                                              the committed HEAD). Nothing contacts Vercel or GitHub.
// Approvals here are fixtures in a temporary clone; the repository's own WEB-CANDIDATES.json,
// RELEASE-CANDIDATES.json, RELEASE-AUTHORIZATION.json and refs are never changed.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {APPROVAL_REF, ENVIRONMENT, FETCH_MAX_AGE, LEDGER, MAX_LIFETIME_DAYS, ORIGIN, STATE, TARGET, WebCandidateError,
  checkLockfile, checkOrigin, fetchApproval, install, listIgnored, modulesDigest, parseLedger, verify} from './web-candidate.mjs';
import * as android from './release-candidate.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {encoding: 'utf8'}).trim();
const read = file => readFileSync(join(root, file), 'utf8');
const cases = [];
const ok = label => cases.push(label);
const DAY = 24 * 3600e3;
const day = (offset = 0, from = Date.now()) => new Date(Date.parse(new Date(from).toISOString().slice(0, 10) + 'T00:00:00Z') + offset * DAY).toISOString().slice(0, 10);
const at = date => Date.parse(date + 'T00:00:00Z');

// ---- Static: defaults and wiring in this checkout ----------------------------------------------------------
const ledger = parseLedger(read(LEDGER), 'checkout');
// Changing this list is the maintainer's decision, made in the same reviewed commit as the approval itself.
assert.deepEqual(ledger.approvals, [], 'web candidates stay blocked by default: no approvals in this checkout');
assert.deepEqual(ledger.approvers, ['Atul'], 'only the maintainer approves web candidates');
assert.equal(ledger.approvalBranch, 'main', 'approvals come only from main');
assert.equal(APPROVAL_REF, 'refs/remotes/origin/main');
assert.equal(TARGET, 'web-candidate');
assert.equal(ENVIRONMENT, 'preview');
assert.equal(MAX_LIFETIME_DAYS, 14);
const authorization = JSON.parse(read('RELEASE-AUTHORIZATION.json'));
assert.deepEqual(Object.keys(authorization.targets).sort(), ['android', 'ios', 'web'], 'web candidates have no public authorization record');
for (const target of ['web', 'android', 'ios']) assert.equal(authorization.targets[target].status, 'blocked', target + ' stays blocked');
assert.deepEqual(android.parseLedger(read('RELEASE-CANDIDATES.json'), 'checkout').approvals.map(entry => [entry.commit, entry.target, entry.versionCode]), [
  ['fc4c0e2dbe012e65a427f1cf7a29ec9dcd3b9736', 'android-candidate', 1],
  ['6826d8fe80ea4f40a64222dd7435a3a389f873bf', 'android-candidate', 2],
], 'Android candidates are limited to the maintainer-approved list (scripts/test-candidate-gate.mjs)');
const scripts = JSON.parse(read('package.json')).scripts;
for (const [name, command] of Object.entries(scripts))
  assert.doesNotMatch(command, /web-candidate|vercel\s|--prebuilt/, `package.json ${name}: no web candidate build or deployment command (W1, W2)`);
const source = read('scripts/web-candidate.mjs');
assert.doesNotMatch(source, /RELEASE-AUTHORIZATION\.json'|RELEASE-CANDIDATES\.json'|process\.env\.[A-Z_]|argv\.includes|'--(force|allow|prod)/, 'no override path in the web candidate gate');
assert.doesNotMatch(source, /spawnSync\('(vercel|npx)'|fetch\(|https:\/\/(api\.)?vercel/, 'the gate never runs the Vercel CLI, calls its API or deploys');
// W2 added package, check-package, shape and the two sweeps (scripts/test-web-candidate-package.mjs and -sweep.mjs);
// W3 added the maintainer-run deployment commands, which live in scripts/web-candidate-deploy.mjs and take no
// arguments (scripts/test-web-candidate-deploy.mjs). Only the sweeps take arguments (bare https origins).
assert.match(source, /export const COMMANDS = \['install', 'fetch', 'verify', 'package', 'check-package', 'shape', 'sweep', 'sweep-sentinel',\n  'preflight', 'anchor', 'sentinel', 'sentinel-confirm', 'deploy', 'postflight', 'delete', 'audit', 'device-cleanup'\];/, 'exactly the W1 to W3 commands');
assert.match(source, /if \(!COMMANDS\.includes\(command\) \|\| \(extra\.length && !SWEEPS\.includes\(command\)\)/, 'the command line accepts no flags');
for (const args of [['verify', '--force'], ['install', 'x'], ['fetch', '--allow'], ['deploy', '--prod'], ['promote'], []])
  assert.equal(spawnSync(process.execPath, ['scripts/web-candidate.mjs', ...args], {cwd: root}).status, 2, 'usage error: ' + args.join(' '));
ok('static: no approvals by default, maintainer-only approvers, main only, public targets blocked, no flags or promote command, no override path');

// Reused Android helpers: check the behaviour this gate relies on before trusting the import.
assert.equal(FETCH_MAX_AGE, 2 * 3600e3, 'approval refs are trusted for two hours');
for (const url of ['https://github.com/baka-arch/human-atlas.git', 'https://github.com/baka-arch/human-atlas', 'git@github.com:baka-arch/human-atlas.git', 'ssh://git@github.com/baka-arch/human-atlas.git'])
  assert.ok(ORIGIN.test(url), 'origin accepted: ' + url);
for (const url of ['https://github.com/someone-else/human-atlas.git', 'https://github.com/baka-arch/human-atlas-fork.git', 'https://example.invalid/baka-arch/human-atlas.git', '/tmp/human-atlas', 'https://github.com/baka-arch/human-atlas.git.evil'])
  assert.ok(!ORIGIN.test(url), 'origin refused: ' + url);
for (const name of ['checkLockfile', 'modulesDigest', 'ORIGIN', 'FETCH_MAX_AGE', 'CandidateError']) assert.ok(name in android, 'release-candidate.mjs exports ' + name);
ok('reused helpers: FETCH_MAX_AGE is two hours, ORIGIN admits only this GitHub repository');

const lockfile = JSON.parse(read('package-lock.json'));
checkLockfile(lockfile);
const lockCase = (label, change) => {
  const copy = structuredClone(lockfile);
  const [name] = Object.keys(copy.packages).filter(Boolean);
  change(copy.packages[name], copy);
  assert.throws(() => checkLockfile(copy), WebCandidateError, label);
  ok('lockfile: ' + label);
};
lockCase('missing integrity fails', entry => { delete entry.integrity; });
lockCase('sha1 integrity fails', entry => { entry.integrity = 'sha1-abc='; });
lockCase('git dependency fails', entry => { entry.resolved = 'git+ssh://git@github.com/x/y.git#abc'; });
lockCase('non-registry tarball fails', entry => { entry.resolved = 'https://example.invalid/pkg.tgz'; });
lockCase('linked package fails', entry => { entry.link = true; });
lockCase('lockfile version 1 fails', (entry, copy) => { copy.lockfileVersion = 1; });

// ---- Ledger schema and lifetime (unit) ----------------------------------------------------------------------
const SHA = 'a'.repeat(40);
const today = day(0);
const unitEntry = (extra = {}) => ({commit: SHA, target: 'web-candidate', approvedBy: 'Atul', approvedOn: today, expiresOn: day(MAX_LIFETIME_DAYS),
  environment: 'preview', scope: 'fixture: private protected preview, maintainer only', ...extra});
const unitLedger = (approvals, extra = {}) => JSON.stringify({policy: 'fixture', approvalBranch: 'main', approvers: ['Atul'], approvals, ...extra});
parseLedger(unitLedger([unitEntry()]), 'unit');
parseLedger(unitLedger([unitEntry({expiresOn: day(1)})]), 'unit');
ok('ledger: a 14-day and a 1-day preview approval parse');
const androidEntry = {commit: SHA, target: 'android-candidate', approvedBy: 'Atul', approvedOn: today, scope: 'x', versionName: '0.1.0-alpha', versionCode: 1};
const badLedgers = {
  'invalid JSON': '{"approvals": [',
  'not an object': '[]',
  'extra top-level key': unitLedger([], {override: true}),
  'approvalBranch other than main': unitLedger([], {approvalBranch: 'docs/human-atlas-technical-audit'}),
  'approvalBranch remote-qualified': unitLedger([], {approvalBranch: 'origin/main'}),
  'approvals not a list': unitLedger({[SHA]: unitEntry()}),
  'approvers not a list': unitLedger([], {approvers: 'Atul'}),
  'short commit': unitLedger([unitEntry({commit: SHA.slice(0, 12)})]),
  'uppercase commit': unitLedger([unitEntry({commit: SHA.toUpperCase()})]),
  'duplicate approval': unitLedger([unitEntry(), unitEntry()]),
  'extra approval key': unitLedger([{...unitEntry(), status: 'authorized'}]),
  'missing environment': unitLedger([(({environment, ...rest}) => rest)(unitEntry())]),
  'missing expiresOn': unitLedger([(({expiresOn, ...rest}) => rest)(unitEntry())]),
  'production environment': unitLedger([unitEntry({environment: 'production'})]),
  'development environment': unitLedger([unitEntry({environment: 'development'})]),
  'public web target': unitLedger([unitEntry({target: 'web'})]),
  'android-candidate target': unitLedger([unitEntry({target: 'android-candidate'})]),
  'android target': unitLedger([unitEntry({target: 'android'})]),
  'ios target': unitLedger([unitEntry({target: 'ios'})]),
  'vercel production target': unitLedger([unitEntry({target: 'vercel-production'})]),
  'Android-shaped entry': unitLedger([androidEntry]),
  'empty approver': unitLedger([unitEntry({approvedBy: ' '})]),
  'empty scope': unitLedger([unitEntry({scope: ''})]),
  'invalid approvedOn (2026-02-30)': unitLedger([unitEntry({approvedOn: '2026-02-30'})]),
  'invalid expiresOn (2027-13-01)': unitLedger([unitEntry({expiresOn: '2027-13-01'})]),
  'unpadded date': unitLedger([unitEntry({approvedOn: '2026-12-1'})]),
  'date with time': unitLedger([unitEntry({expiresOn: day(3) + 'T00:00:00Z'})]),
  'word date': unitLedger([unitEntry({expiresOn: 'in two weeks'})]),
  'numeric date': unitLedger([unitEntry({approvedOn: Date.now()})]),
  'future approvedOn': unitLedger([unitEntry({approvedOn: day(3), expiresOn: day(10)})]),
  'expiresOn before approvedOn': unitLedger([unitEntry({expiresOn: day(-1)})]),
  'expiresOn equal to approvedOn': unitLedger([unitEntry({expiresOn: today})]),
  'excessive lifetime (15 days)': unitLedger([unitEntry({expiresOn: day(15)})]),
  'excessive lifetime (one year)': unitLedger([unitEntry({expiresOn: day(365)})]),
};
for (const [label, text] of Object.entries(badLedgers)) {
  assert.throws(() => parseLedger(text, 'unit'), WebCandidateError, label);
  ok('ledger: ' + label + ' fails');
}
// The Android gate's own parser refuses a web entry, so neither ledger can carry the other's approvals.
assert.throws(() => android.parseLedger(JSON.stringify({policy: 'x', approvalBranch: 'main', approvers: ['Atul'], approvals: [unitEntry()]}), 'unit'), android.CandidateError);
ok('ledger: the Android candidate parser refuses a web candidate entry');

// ---- Temporary clone with fixture approvals ----------------------------------------------------------------
if (spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {cwd: root, encoding: 'utf8'}).stdout.trim())
  console.warn('Note: uncommitted changes are not tested; the clone uses the committed HEAD.');
const work = mkdtempSync(join(tmpdir(), 'atlas-web-candidate-test-'));
const clone = join(work, 'checkout');
const g = (args, options = {}) => execFileSync('git', args, {cwd: clone, encoding: 'utf8', ...options}).trim();
const refuses = (fn, pattern, label) => {
  assert.throws(fn, error => error instanceof WebCandidateError && pattern.test(error.message), label);
  ok(label);
};
const passes = (fn, label) => { const result = fn(); ok(label); return result; };
const env = {PATH: process.env.PATH, HOME: process.env.HOME};
try {
  execFileSync('git', ['clone', '-q', '--shared', '--no-checkout', root, clone]);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
  g(['checkout', '-q', '--detach', head]);
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  // Start from no approval refs at all; the clone copies whatever branches the source checkout has.
  for (const ref of g(['for-each-ref', '--format=%(refname)', 'refs/remotes']).split('\n').filter(Boolean)) g(['update-ref', '-d', ref]);
  symlinkSync(join(root, 'node_modules'), join(clone, 'node_modules'));
  const entry = (commit, extra = {}) => ({commit, target: 'web-candidate', approvedBy: 'Atul', approvedOn: today, expiresOn: day(MAX_LIFETIME_DAYS),
    environment: 'preview', scope: 'fixture: private protected preview, maintainer only', ...extra});
  const commitEnv = {...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid'};
  // A fixture commit: `files` (name -> text, or null to delete) committed on top of `parent`'s tree, pointed to by `ref`.
  const commitFiles = (files, parent = head, {ref = APPROVAL_REF, from = parent || head} = {}) => {
    const index = join(work, 'index');
    const genv = {...commitEnv, GIT_INDEX_FILE: index};
    execFileSync('git', ['read-tree', from], {cwd: clone, env: genv});
    for (const [name, text] of Object.entries(files)) {
      if (text === null) { execFileSync('git', ['update-index', '--force-remove', name], {cwd: clone, env: genv}); continue; }
      const blob = g(['hash-object', '-w', '--stdin'], {input: typeof text === 'string' ? text : JSON.stringify(text)});
      execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},${name}`], {cwd: clone, env: genv});
    }
    const tree = execFileSync('git', ['write-tree'], {cwd: clone, env: genv, encoding: 'utf8'}).trim();
    rmSync(index, {force: true});
    const commit = execFileSync('git', ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'fixture'], {cwd: clone, env: commitEnv, encoding: 'utf8'}).trim();
    if (ref) g(['update-ref', ref, commit]);
    return commit;
  };
  // An approval commit on the fixture main, plus the fetch step's record as if GitHub's tip were this commit.
  const approve = (text, parent = head, {fetch = true, extra = {}} = {}) => {
    const commit = commitFiles({[LEDGER]: text, ...extra}, parent);
    if (fetch) fetchApproval(clone, {env, remoteTip: commit});
    return commit;
  };
  const ledgerWith = (approvals, approvers = ['Atul']) => ({policy: 'fixture', approvalBranch: 'main', approvers, approvals});
  const check = (options = {}) => verify({root: clone, env, ...options});
  const recordInstall = () => install(clone, {env, npm: false});

  // Ignored-file enumeration fails closed when Git fails (here: a directory that is not a Git checkout).
  const notRepo = mkdtempSync(join(work, 'not-a-checkout-'));
  refuses(() => listIgnored(notRepo), /git ls-files could not list ignored files/, 'ignored-file enumeration fails closed when git ls-files fails');
  assert.deepEqual(listIgnored(clone), ['node_modules'], 'a fresh clone lists only the node_modules link as ignored');

  // Dependencies: the install record is required and must match the installed contents.
  g(['update-ref', APPROVAL_REF, head]);
  refuses(check, /fresh dependency install record is missing/, 'missing fresh-install record fails');
  recordInstall();
  const installFile = join(clone, STATE, 'install.json');
  const installed = readFileSync(installFile, 'utf8');
  writeFileSync(installFile, installed.replace(head, '3'.repeat(40)));
  refuses(check, /not freshly installed for this commit/, 'install record for another commit fails');
  writeFileSync(installFile, installed);

  // Approval ref trust: compared with GitHub, unchanged since, fresh.
  refuses(check, /record of fetching main .* is missing/, 'approval ref never compared with GitHub fails');
  refuses(() => fetchApproval(clone, {env, remoteTip: '4'.repeat(40)}), /differs from GitHub/, 'stale or locally modified approval ref (differs from GitHub) fails');
  fetchApproval(clone, {env, remoteTip: head});
  refuses(check, /no web-candidate approval/, 'default: main tip with the empty ledger is blocked');
  approve(ledgerWith([entry(head)]));
  refuses(() => check({now: Date.now() + FETCH_MAX_AGE + 60e3}), /not compared with GitHub in the last two hours/, 'approval ref compared more than two hours ago fails');
  // Different content, so the moved tip is a different commit even within the same second.
  approve({...ledgerWith([entry(head)]), policy: 'fixture: moved after the comparison'}, head, {fetch: false});
  refuses(check, /changed after it was compared with GitHub/, 'approval ref moved after the GitHub comparison fails');
  // The effective fetch URL, after url.<base>.insteadOf rewrites, must be exactly this repository.
  const redirects = [
    ['a local path', 'url./tmp/elsewhere/.insteadOf', 'https://github.com/baka-arch/', /redirects origin to \/tmp\/elsewhere\/human-atlas\.git/],
    ['another host', 'url.https://gitlab.com/baka-arch/.insteadOf', 'https://github.com/baka-arch/', /redirects origin to https:\/\/gitlab\.com/],
    ['another GitHub owner', 'url.https://github.com/someone-else/.insteadOf', 'https://github.com/baka-arch/', /redirects origin to https:\/\/github\.com\/someone-else\/human-atlas\.git/],
    ['another GitHub owner over SSH', 'url.git@github.com:someone-else/.insteadOf', 'https://github.com/baka-arch/', /redirects origin to git@github\.com:someone-else\/human-atlas\.git/],
    ['another repository of the same owner', 'url.https://github.com/baka-arch/human-atlas-fork.insteadOf', 'https://github.com/baka-arch/human-atlas', /redirects origin to https:\/\/github\.com\/baka-arch\/human-atlas-fork\.git/],
  ];
  for (const [label, key, value, pattern] of redirects) {
    g(['config', key, value]);
    refuses(check, pattern, 'url.insteadOf redirect of origin to ' + label + ' fails');
    refuses(() => fetchApproval(clone, {env, remoteTip: head}), pattern, 'fetch refuses the redirect to ' + label + ' before contacting it');
    g(['config', '--unset', key]);
  }
  for (const [label, url] of [['another GitHub owner', 'https://github.com/someone-else/human-atlas.git'], ['another repository', 'https://github.com/baka-arch/human-atlas-fork.git']]) {
    g(['remote', 'set-url', 'origin', url]);
    refuses(check, /remote "origin" must be exactly one URL/, 'configured origin pointing to ' + label + ' fails');
  }
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  g(['config', '--add', 'remote.origin.url', 'https://github.com/someone-else/human-atlas.git']);
  refuses(check, /must be exactly one URL/, 'a second origin URL fails');
  g(['config', '--unset-all', 'remote.origin.url']);
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  assert.equal(checkOrigin(clone), 'https://github.com/baka-arch/human-atlas.git');
  g(['config', 'url.git@github.com:.insteadOf', 'https://github.com/']);
  assert.equal(checkOrigin(clone), 'git@github.com:baka-arch/human-atlas.git', 'GitHub\'s SSH form of this same repository is accepted');
  g(['config', '--unset', 'url.git@github.com:.insteadOf']);
  ok('effective fetch URL: an SSH rewrite to this same GitHub repository is accepted');
  // Rewrites from the process environment (GIT_CONFIG_*) are applied by git too, and refused the same way.
  const viaEnv = spawnSync(process.execPath, ['scripts/web-candidate.mjs', 'verify'], {cwd: clone, encoding: 'utf8',
    env: {...env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'url.https://github.com/someone-else/.insteadOf', GIT_CONFIG_VALUE_0: 'https://github.com/baka-arch/'}});
  assert.equal(viaEnv.status, 1, viaEnv.stdout + viaEnv.stderr);
  assert.match(viaEnv.stderr, /redirects origin to https:\/\/github\.com\/someone-else\/human-atlas\.git/);
  ok('an insteadOf rewrite to another owner from GIT_CONFIG_* environment settings fails');
  g(['update-ref', '-d', APPROVAL_REF]);
  refuses(check, /is missing/, 'missing approval ref fails');
  approve(ledgerWith([]));
  refuses(check, /no web-candidate approval/, 'empty approval ledger fails');
  approve(null);
  refuses(check, /main has no WEB-CANDIDATES\.json/, 'main without a web ledger fails');

  // Wrong commit, wrong ancestry, unauthorized approver.
  approve(ledgerWith([entry('0'.repeat(40))]));
  refuses(check, /no web-candidate approval/, 'approval for another commit (wrong SHA) fails');
  approve(ledgerWith([entry(head.slice(0, -1) + (head.endsWith('0') ? '1' : '0'))]));
  refuses(check, /no web-candidate approval/, 'approval for a SHA differing in the last character fails');
  approve(ledgerWith([entry(head)]), null);
  refuses(check, /not on main/, 'approval on a main that does not contain the commit fails');
  approve(ledgerWith([entry(head, {approvedBy: 'Mallory'})]));
  refuses(check, /not a web candidate approver/, 'approver outside the list fails');
  approve(ledgerWith([entry(head, {approvedBy: 'Mallory'})], ['Atul', 'Mallory']));
  refuses(check, /not a web candidate approver/, 'approver added only by the approval commit fails');

  // Lifetime: valid from approvedOn 00:00 UTC until expiresOn 00:00 UTC, never longer than 14 days.
  // Checks at another instant: the fetch record is moved to that instant so only the lifetime rule decides.
  const fresh = (now, extra) => {
    approve(ledgerWith([entry(head, extra)]));
    const fetchFile = join(clone, STATE, 'fetch.json');
    writeFileSync(fetchFile, JSON.stringify({...JSON.parse(readFileSync(fetchFile, 'utf8')), fetchedAt: new Date(now).toISOString()}));
    return check({now});
  };
  const past = {approvedOn: day(-20), expiresOn: day(-6)};
  refuses(() => fresh(Date.now(), past), /expired on/, 'expired approval (14 days, ended 6 days ago) fails');
  const short = {approvedOn: day(-3), expiresOn: day(1)};
  passes(() => fresh(at(day(1)) - 1, short), 'approval is valid until the last millisecond before expiresOn 00:00 UTC');
  refuses(() => fresh(at(day(1)), short), /expired on/, 'approval at expiresOn 00:00 UTC fails');
  refuses(() => fresh(at(today) - 1, {approvedOn: today, expiresOn: day(2)}), /not valid before/, 'approval used before approvedOn fails');
  for (const [label, extra] of [['15-day lifetime', {expiresOn: day(15)}], ['one-year lifetime', {expiresOn: day(365)}],
    ['expiresOn before approvedOn', {expiresOn: day(-1)}], ['invalid approvedOn', {approvedOn: '2026-02-30'}],
    ['invalid expiresOn', {expiresOn: '2026-04-31'}], ['non-date expiresOn', {expiresOn: 'never'}], ['missing expiresOn', {expiresOn: undefined}]]) {
    approve(ledgerWith([JSON.parse(JSON.stringify(entry(head, extra)))]));
    refuses(check, /expiresOn|approvedOn|at most 14 days|must have exactly/, 'lifetime: ' + label + ' fails');
  }

  // Production and other targets are never authorized; malformed ledgers fail closed.
  const malformed = {
    'invalid JSON': '{"approvals": [',
    'extra top-level key': {...ledgerWith([entry(head)]), override: true},
    'other approval branch': {...ledgerWith([entry(head)]), approvalBranch: 'feature/x'},
    'short commit': ledgerWith([entry(head.slice(0, 12))]),
    'uppercase commit': ledgerWith([entry(head.toUpperCase())]),
    'production environment': ledgerWith([entry(head, {environment: 'production'})]),
    'public web target': ledgerWith([entry(head, {target: 'web'})]),
    'android-candidate target': ledgerWith([entry(head, {target: 'android-candidate'})]),
    'empty scope': ledgerWith([entry(head, {scope: ' '})]),
    'extra approval key': ledgerWith([{...entry(head), prod: true}]),
    'duplicate approval': ledgerWith([entry(head), entry(head)]),
    'valid entry next to a malformed one': ledgerWith([entry(head), entry('1'.repeat(40), {environment: 'production'})]),
    'approvals not a list': {policy: 'x', approvalBranch: 'main', approvers: ['Atul'], approvals: {[head]: entry(head)}},
  };
  for (const [label, text] of Object.entries(malformed)) {
    approve(text);
    refuses(check, /WEB-CANDIDATES\.json|approvals|approvalBranch|environment|target|commit/, 'malformed ledger fails: ' + label);
  }

  // A valid approval passes, and only then; environment variables never stand in for one.
  const approval = approve(ledgerWith([entry('1'.repeat(40)), entry(head)]));
  const result = passes(check, 'valid 14-day preview approval for the exact commit passes');
  assert.equal(result.approvalCommit, approval);
  assert.equal(result.approval.environment, 'preview');
  const bypassEnv = {...env, WEB_CANDIDATE_APPROVED: '1', WEB_CANDIDATE_FORCE: '1', RELEASE_AUTHORIZED: '1', VERCEL_ENV: 'production',
    VERCEL_AUTOMATION_BYPASS_SECRET: 'x', CI: 'true', SKIP_WEB_CANDIDATE_GATE: '1'};
  approve(ledgerWith([]));
  refuses(() => check({env: bypassEnv}), /no web-candidate approval/, 'environment variables do not approve a candidate');
  const cli = args => spawnSync(process.execPath, ['scripts/web-candidate.mjs', ...args], {cwd: clone, encoding: 'utf8', env: bypassEnv});
  let run = cli(['verify']);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stderr, /Web candidate refused: no web-candidate approval/);
  for (const args of [['verify', '--force'], ['verify', '--prod'], ['verify', '--approve', head], ['verify', head], ['promote'], ['deploy', '--prod'], ['deploy', head], ['approve', head], []]) {
    run = cli(args);
    assert.equal(run.status, 2, args.join(' ') + ' must be refused as usage');
  }
  // Settings evidence does not supply a local target or approve a deployment.
  run = cli(['deploy']);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stderr, /Web candidate refused: \.web-candidate\/vercel\/target\.json .* is missing/);
  ok('command line: verify and deploy refuse despite bypass-like variables; any flag, extra argument or unknown command exits 2');

  // HEAD's own ledger: required, and its approvers must also list the approver.
  const noLedger = commitFiles({[LEDGER]: null}, head, {ref: 'refs/fixture/no-ledger'});
  g(['checkout', '-q', '--detach', noLedger]);
  refuses(check, /HEAD has no WEB-CANDIDATES\.json/, 'a commit without the web gate (no own ledger) cannot be a web candidate');
  const otherApprovers = commitFiles({[LEDGER]: ledgerWith([], ['Someone'])}, head, {ref: 'refs/fixture/other-approvers'});
  g(['checkout', '-q', '--detach', otherApprovers]);
  recordInstall();
  approve(ledgerWith([entry(otherApprovers)]), otherApprovers);
  refuses(check, /not a web candidate approver/, 'approver not listed in the candidate commit itself fails');
  g(['checkout', '-q', '--detach', head]);
  recordInstall();

  // Dirty trees and unexpected inputs.
  approve(ledgerWith([entry(head)]));
  passes(check, 'valid approval passes again in the clean checkout');
  const readme = join(clone, 'README.md');
  const original = readFileSync(readme, 'utf8');
  writeFileSync(readme, original + '\nchange\n');
  refuses(check, /not clean/, 'modified tracked file fails');
  writeFileSync(readme, original);
  g(['update-index', '--refresh']);
  writeFileSync(join(clone, 'untracked.txt'), 'x');
  refuses(check, /not clean/, 'untracked file fails');
  unlinkSync(join(clone, 'untracked.txt'));
  for (const name of ['.env.local', '.env.production', '.vercel/project.json']) {
    mkdirSync(join(clone, name, '..'), {recursive: true});
    writeFileSync(join(clone, name), 'VITE_ATLAS_URL=https://example.invalid\n');
    refuses(check, /unexpected ignored files/, 'ignored file fails: ' + name);
    rmSync(join(clone, name.split('/')[0]), {recursive: true, force: true});
  }
  mkdirSync(join(clone, 'android/app/build/candidate'), {recursive: true});
  writeFileSync(join(clone, 'android/app/build/candidate/install.json'), '{}');
  refuses(check, /unexpected ignored files/, 'Android build or candidate state in the web checkout fails');
  rmSync(join(clone, 'android/app/build'), {recursive: true});
  mkdirSync(join(clone, 'dist'), {recursive: true});
  writeFileSync(join(clone, 'tsconfig.tsbuildinfo'), '{}');
  passes(check, 'dist and the TypeScript build cache (npm run check) are allowed');
  unlinkSync(join(clone, 'tsconfig.tsbuildinfo'));
  rmSync(join(clone, 'dist'), {recursive: true});
  for (const name of ['ATLAS_SUPABASE_URL', 'ATLAS_AUTH_HOST', 'VITE_ATLAS_URL_MODELS', 'ATLAS_RELEASE_STORE_FILE', 'ATLAS_WEB_CANDIDATE'])
    refuses(() => check({env: {...env, [name]: 'x'}}), new RegExp('unset these build settings.*' + name), 'build setting fails: ' + name);
  g(['remote', 'set-url', 'origin', 'https://github.com/someone-else/human-atlas.git']);
  refuses(check, /remote "origin"/, 'another origin fails');
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);

  // Dependencies: lockfile metadata and installed contents.
  unlinkSync(join(clone, 'node_modules'));
  const fakeModules = join(clone, 'node_modules');
  mkdirSync(fakeModules);
  const hidden = JSON.parse(readFileSync(join(root, 'node_modules/.package-lock.json'), 'utf8'));
  const [someName] = Object.keys(hidden.packages);
  hidden.packages[someName] = {...hidden.packages[someName], version: '0.0.0-tampered'};
  writeFileSync(join(fakeModules, '.package-lock.json'), JSON.stringify(hidden));
  refuses(check, /does not match package-lock/, 'node_modules that differ from the lockfile fail');
  writeFileSync(join(fakeModules, '.package-lock.json'), readFileSync(join(root, 'node_modules/.package-lock.json')));
  mkdirSync(join(fakeModules, 'fixture-pkg'));
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 1;\n');
  recordInstall();
  const digest = modulesDigest(clone).sha256;
  assert.equal(modulesDigest(clone).sha256, digest, 'the reused node_modules digest is deterministic');
  passes(check, 'recorded node_modules contents pass');
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 2;\n');
  assert.notEqual(modulesDigest(clone).sha256, digest, 'the reused digest changes with file contents');
  refuses(check, /node_modules changed after the fresh install/, 'a modified dependency file fails');
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 1;\n');
  writeFileSync(join(fakeModules, 'fixture-pkg/extra.js'), '');
  refuses(check, /node_modules changed after the fresh install/, 'an added dependency file fails');
  unlinkSync(join(fakeModules, 'fixture-pkg/extra.js'));
  unlinkSync(join(fakeModules, 'fixture-pkg/index.js'));
  refuses(check, /node_modules changed after the fresh install/, 'a removed dependency file fails');
  rmSync(fakeModules, {recursive: true});
  refuses(check, /node_modules is missing/, 'missing node_modules fails');
  symlinkSync(join(root, 'node_modules'), join(clone, 'node_modules'));
  recordInstall();
  passes(check, 'the real npm-installed node_modules pass after a recorded install');

  // ---- Cross-gate independence ------------------------------------------------------------------------------
  const androidLedger = approvals => ({policy: 'fixture', approvalBranch: 'main', approvers: ['Atul'], approvals});
  const gradle = read('android/app/build.gradle');
  const androidApproval = {commit: head, target: 'android-candidate', approvedBy: 'Atul', approvedOn: today, scope: 'fixture: maintainer devices only',
    versionName: gradle.match(/versionName "([^"]+)"/)[1], versionCode: Number(gradle.match(/versionCode (\d+)/)[1])};

  // An Android candidate approval for this exact commit does not authorize a web candidate.
  approve(ledgerWith([]), head, {extra: {'RELEASE-CANDIDATES.json': androidLedger([androidApproval])}});
  refuses(check, /no web-candidate approval/, 'an Android candidate approval for the commit does not authorize a web candidate');
  approve(ledgerWith([androidApproval]));
  refuses(check, /must have exactly/, 'an Android candidate entry copied into the web ledger fails');

  // A web candidate approval does not authorize an Android candidate, and the gates keep separate state.
  approve(ledgerWith([entry(head)]), head, {extra: {'RELEASE-CANDIDATES.json': androidLedger([])}});
  passes(check, 'web candidate approval passes for the web gate');
  assert.throws(() => android.install(clone, {env, npm: false}), error => error instanceof android.CandidateError && /unexpected ignored files[\s\S]*\.web-candidate\//.test(error.message));
  ok('the Android candidate gate refuses a checkout holding web candidate state (separate fresh clones)');
  const parked = join(work, 'parked-state');
  renameSync(join(clone, STATE), parked);
  android.install(clone, {env, npm: false});
  android.fetchApproval(clone, {env, remoteTip: g(['rev-parse', APPROVAL_REF])});
  assert.throws(() => android.verify({root: clone, env}), error => error instanceof android.CandidateError && /no android-candidate approval/.test(error.message));
  ok('a web candidate approval does not authorize an Android candidate');
  refuses(check, /unexpected ignored files/, 'the web gate refuses a checkout holding Android candidate state');
  rmSync(join(clone, 'android/app/build'), {recursive: true});
  renameSync(parked, join(clone, STATE));
  passes(check, 'the web gate passes again once the Android state is gone');

  // A web candidate approval never satisfies a public target, a Vercel public build or the iOS copy.
  for (const target of ['web', 'android', 'ios']) {
    run = spawnSync(process.execPath, ['scripts/validate-release-authorization.mjs', target], {cwd: clone, encoding: 'utf8'});
    assert.equal(run.status, 1, target + ' stays blocked with a web candidate approval');
  }
  for (const target of ['web-candidate', 'preview', 'vercel'])
    assert.equal(spawnSync(process.execPath, ['scripts/validate-release-authorization.mjs', target], {cwd: clone}).status, 2, target + ' is not a public target');
  for (const command of ['build:vercel', 'build:release', 'android:release']) {
    run = spawnSync('npm', ['run', '--silent', command], {cwd: clone, encoding: 'utf8', env: {...env, VERCEL_ENV: 'production'}});
    assert.notEqual(run.status, 0, command + ' must fail with a web candidate approval');
    assert.match(run.stdout + run.stderr, /Public release is not authorized/, command);
  }
  assert.ok(!existsSync(join(clone, 'dist/index.html')), 'no public bundle is built');
  const ios = spawnSync(process.execPath, ['scripts/native-copy-before.mjs'], {cwd: clone, encoding: 'utf8', env: {...process.env, CAPACITOR_PLATFORM_NAME: 'ios'}});
  assert.notEqual(ios.status, 0, 'iOS copy stays blocked with a web candidate approval');
  ok('web candidate approval does not authorize public web, Vercel public builds (build:vercel, build:release), android:release or iOS');

  console.log(`Web candidate gate checks passed (${cases.length}):\n  ` + cases.join('\n  '));
} finally {
  rmSync(work, {recursive: true, force: true});
}
