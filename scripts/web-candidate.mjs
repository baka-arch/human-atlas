// Private web candidate authorization, step W1, and command entry for steps W2 and W3
// (docs/release/WEB-CANDIDATE-DESIGN.md, RELEASE.md section 2a).
//
//   node scripts/web-candidate.mjs install   check the source, then npm ci --ignore-scripts from the lockfile and
//                                            record a digest of the installed node_modules for HEAD
//   node scripts/web-candidate.mjs fetch     fetch main from GitHub, require the local remote-tracking ref to equal
//                                            GitHub's tip, record it
//   node scripts/web-candidate.mjs verify    exit 1 unless HEAD is approved as a private web preview candidate now
//   package, check-package, shape, sweep <origin>..., sweep-sentinel <origin>...
//                                            W2, in scripts/web-candidate-package.mjs and scripts/web-candidate-sweep.mjs
//   preflight, anchor, sentinel, sentinel-confirm, deploy, postflight, delete, audit, device-cleanup
//                                            W3, in scripts/web-candidate-deploy.mjs (maintainer on BAKA only; refuses
//                                            to run until the Vercel API schema is pinned from real responses)
//
// This file itself never calls Vercel's API or CLI. A web candidate is never a public release: this script never reads or changes
// RELEASE-AUTHORIZATION.json or RELEASE-CANDIDATES.json, and its approval never satisfies the public web, android
// or ios targets, a Vercel public build (build:release, build:vercel) or the Android candidate gate.
//
// Self-reference: a commit cannot contain its own SHA, so the approval for commit X is read from WEB-CANDIDATES.json
// as committed at GitHub's tip of main, in a later maintainer commit that has X as an ancestor; never from X itself.
// The local ref refs/remotes/origin/main is trusted only after the fetch step compared it with GitHub, and only for
// FETCH_MAX_AGE. An approval is valid from approvedOn 00:00 UTC until expiresOn 00:00 UTC, at most 14 days.
// There is no environment variable, command-line flag or file outside Git that approves a candidate.
//
// Reused from scripts/release-candidate.mjs (pure helpers, behaviour checked by scripts/test-web-candidate-gate.mjs):
// checkLockfile (lockfile registry and sha512 checks), modulesDigest (node_modules content digest), ORIGIN (GitHub
// URL pattern) and FETCH_MAX_AGE (two hours). Its install, fetchApproval, verify and parseLedger are NOT used: they
// read RELEASE-CANDIDATES.json and write the Android state directory.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CandidateError, FETCH_MAX_AGE, ORIGIN, checkLockfile as androidCheckLockfile, modulesDigest as androidModulesDigest} from './release-candidate.mjs';

export const LEDGER = 'WEB-CANDIDATES.json';
export const APPROVAL_BRANCH = 'main';
export const APPROVAL_REF = 'refs/remotes/origin/' + APPROVAL_BRANCH;
export const TARGET = 'web-candidate';
export const ENVIRONMENT = 'preview';
export const MAX_LIFETIME_DAYS = 14;
export {FETCH_MAX_AGE, ORIGIN};
const DAY = 24 * 3600e3;
const APPROVAL_KEYS = ['approvedBy', 'approvedOn', 'commit', 'environment', 'expiresOn', 'scope', 'target'];
// Ignored (untracked) paths that may exist in a web candidate checkout. Everything else is an unexpected input,
// including Android build directories: build web and Android candidates from separate fresh clones.
const IGNORED_ALLOWED = ['node_modules', 'node_modules/', 'dist/', '.web-candidate/'];
const IGNORED_ALLOWED_ANYWHERE = /(^|\/)__pycache__\/$|^tsconfig\.tsbuildinfo$/;
// Build settings that change what the web bundle contains. Candidates are built without any of them.
const FORBIDDEN_ENV = /^(ATLAS_|VITE_)/;
export const STATE = '.web-candidate';
export const COMMANDS = ['install', 'fetch', 'verify', 'package', 'check-package', 'shape', 'sweep', 'sweep-sentinel',
  'preflight', 'anchor', 'sentinel', 'sentinel-confirm', 'deploy', 'postflight', 'delete', 'audit', 'device-cleanup'];
export const W3_COMMANDS = COMMANDS.slice(8);
const INSTALL = STATE + '/install.json';
const FETCH = STATE + '/fetch.json';

export class WebCandidateError extends Error {}
const fail = message => { throw new WebCandidateError(message); };
// The Android helpers throw their own error class; report it as a web refusal.
const reuse = (fn, ...args) => {
  try { return fn(...args); } catch (error) { if (error instanceof CandidateError) fail(error.message); throw error; }
};
export const checkLockfile = lock => reuse(androidCheckLockfile, lock);
export function modulesDigest(root) {
  if (!existsSync(join(root, 'node_modules'))) fail('node_modules is missing; run node scripts/web-candidate.mjs install');
  return reuse(androidModulesDigest, root);
}

const git = (root, args, options = {}) => {
  const result = spawnSync('git', args, {cwd: root, encoding: 'utf8', ...options});
  return {status: result.status, out: (result.stdout || '').trim(), err: (result.stderr || '').trim()};
};

const utcDay = text => Date.parse(text + 'T00:00:00Z');
const validDate = text => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  !Number.isNaN(utcDay(text)) && new Date(utcDay(text)).toISOString().slice(0, 10) === text;

// Strict ledger schema. Any malformed entry rejects the whole ledger (fail closed).
export function parseLedger(text, where, now = Date.now()) {
  let data;
  try { data = JSON.parse(text); } catch { fail(`${where}: ${LEDGER} is not valid JSON`); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${where}: ${LEDGER} must be an object`);
  if (Object.keys(data).sort().join(',') !== 'approvalBranch,approvals,approvers,policy')
    fail(`${where}: ${LEDGER} must have exactly policy, approvalBranch, approvers and approvals`);
  if (typeof data.policy !== 'string') fail(`${where}: policy must be text`);
  if (data.approvalBranch !== APPROVAL_BRANCH) fail(`${where}: approvalBranch must be "${APPROVAL_BRANCH}"`);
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
    if (entry.target !== TARGET) fail(`${label}.target must be "${TARGET}" (web candidate approvals authorize nothing else)`);
    if (entry.environment !== ENVIRONMENT) fail(`${label}.environment must be "${ENVIRONMENT}"; production deployments are never authorized by a web candidate approval`);
    for (const key of ['approvedBy', 'scope'])
      if (typeof entry[key] !== 'string' || !entry[key].trim()) fail(`${label}.${key} must be non-empty text`);
    if (!validDate(entry.approvedOn)) fail(`${label}.approvedOn must be a valid YYYY-MM-DD date`);
    if (!validDate(entry.expiresOn)) fail(`${label}.expiresOn must be a valid YYYY-MM-DD date`);
    if (utcDay(entry.approvedOn) > now + 36 * 3600e3) fail(`${label}.approvedOn is in the future`);
    const days = (utcDay(entry.expiresOn) - utcDay(entry.approvedOn)) / DAY;
    if (days < 1) fail(`${label}.expiresOn must be after approvedOn`);
    if (days > MAX_LIFETIME_DAYS) fail(`${label}: an approval lives at most ${MAX_LIFETIME_DAYS} days (expiresOn ${entry.expiresOn} is ${days} days after approvedOn ${entry.approvedOn})`);
  });
  return data;
}

// node_modules must be exactly what package-lock.json describes (npm ci), not a hand-modified tree.
export function checkDependencies(root) {
  const lockText = readFileSync(join(root, 'package-lock.json'));
  const lockJson = JSON.parse(lockText);
  checkLockfile(lockJson);
  const hiddenPath = join(root, 'node_modules/.package-lock.json');
  if (!existsSync(hiddenPath)) fail('node_modules is missing or was not installed by npm; run node scripts/web-candidate.mjs install');
  const lock = lockJson.packages || {};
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
  return createHash('sha256').update(lockText).digest('hex');
}

const readState = (root, file, what) => {
  if (!existsSync(join(root, file))) fail(`${what} is missing; run the install and fetch steps of scripts/web-candidate.mjs first`);
  try { return JSON.parse(readFileSync(join(root, file), 'utf8')); } catch { fail(`${what} is unreadable; run the install and fetch steps again`); }
};
const writeState = (root, file, data) => {
  mkdirSync(join(root, STATE), {recursive: true});
  writeFileSync(join(root, file), JSON.stringify(data, null, 2) + '\n');
};

// Ignored, untracked paths. Fails closed: if Git cannot list them, nothing proves the checkout holds no
// unexpected input, so an error is never read as "none".
export function listIgnored(root) {
  const listed = git(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory']);
  if (listed.status !== 0) fail('git ls-files could not list ignored files' + (listed.err ? ': ' + listed.err.split('\n')[0] : ''));
  return listed.out.split('\n').filter(Boolean);
}

// The configured origin URL and the URL Git actually fetches from (after every url.<base>.insteadOf rewrite, from
// any config file or GIT_CONFIG_* setting in this process's environment) must both be exactly this repository on
// GitHub. A rewrite to another owner, another repository or another host fails; a rewrite between GitHub's own
// HTTPS and SSH forms of this same repository passes. Exactly one URL may be configured.
export function checkOrigin(root) {
  const configured = git(root, ['config', '--get-all', 'remote.origin.url']);
  const urls = configured.out.split('\n').filter(Boolean);
  if (configured.status !== 0 || urls.length !== 1 || !ORIGIN.test(urls[0])) fail('remote "origin" must be exactly one URL for github.com/baka-arch/human-atlas');
  const effective = git(root, ['remote', 'get-url', '--all', 'origin']);
  const fetchUrls = effective.out.split('\n').filter(Boolean);
  if (effective.status !== 0 || fetchUrls.length !== 1) fail('git could not resolve the effective fetch URL of origin');
  if (!ORIGIN.test(fetchUrls[0])) fail(`a git url.*.insteadOf setting redirects origin to ${fetchUrls[0]}, not github.com/baka-arch/human-atlas`);
  const lsRemote = git(root, ['ls-remote', '--get-url', 'origin']);
  if (lsRemote.status !== 0 || lsRemote.out !== fetchUrls[0]) fail('git ls-remote resolves origin differently from git remote; refusing');
  return fetchUrls[0];
}

// Source, settings and origin checks that do not depend on the installed dependencies or the approval.
function checkSource(root, env) {
  const head = git(root, ['rev-parse', '--verify', 'HEAD^{commit}']).out;
  if (!/^[0-9a-f]{40}$/.test(head)) fail('cannot resolve HEAD to a full commit SHA');
  const status = git(root, ['status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none']);
  if (status.status !== 0) fail('git status failed');
  if (status.out) fail('the source tree is not clean (commit, stash or remove these first):\n' + status.out.split('\n').slice(0, 10).map(line => '  ' + line).join('\n'));
  const ignored = listIgnored(root);
  const unexpected = ignored.filter(path => !IGNORED_ALLOWED.some(allowed => path === allowed || (allowed.endsWith('/') && path.startsWith(allowed))) && !IGNORED_ALLOWED_ANYWHERE.test(path));
  if (unexpected.length) fail('unexpected ignored files could change the build (remove them or use a fresh clone):\n' + unexpected.slice(0, 10).map(path => '  ' + path).join('\n'));
  const settings = Object.keys(env).filter(name => FORBIDDEN_ENV.test(name)).sort();
  if (settings.length) fail('unset these build settings for a web candidate (pilot sign-in stays off): ' + settings.join(', '));
  checkOrigin(root);
  if (!existsSync(join(root, LEDGER))) fail(`HEAD has no ${LEDGER}; only commits that contain the web candidate gate can be web candidates`);
  const own = parseLedger(readFileSync(join(root, LEDGER), 'utf8'), 'HEAD');
  return {head, own};
}

// install: fresh npm ci from the reviewed lockfile (integrity-checked, no install scripts), then record it.
export function install(root = repositoryRoot(), {env = process.env, npm = true} = {}) {
  const {head} = checkSource(root, env);
  checkLockfile(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')));
  if (npm) {
    const run = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: root, stdio: 'inherit', env});
    if (run.status !== 0) fail('npm ci failed');
  }
  const lockfileSha256 = checkDependencies(root);
  const modules = modulesDigest(root);
  writeState(root, INSTALL, {commit: head, lockfileSha256, modules, installedAt: new Date().toISOString()});
  return {head, lockfileSha256, modules};
}

// fetch: GitHub's current tip of main, compared with the local remote-tracking ref.
// remoteTip and now are for the test fixtures' module calls only (a simulated GitHub tip and a simulated clock); the
// command line always asks GitHub and uses the real time.
export function fetchApproval(root = repositoryRoot(), {env = process.env, remoteTip, now = Date.now()} = {}) {
  checkSource(root, env);
  let tip = remoteTip;
  if (tip === undefined) {
    const fetched = git(root, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${APPROVAL_BRANCH}:${APPROVAL_REF}`]);
    if (fetched.status !== 0) fail(`git fetch origin ${APPROVAL_BRANCH} failed`);
    const listed = git(root, ['ls-remote', '--exit-code', 'origin', 'refs/heads/' + APPROVAL_BRANCH]);
    if (listed.status !== 0) fail(`GitHub has no ${APPROVAL_BRANCH} branch`);
    tip = listed.out.split(/\s/)[0];
  }
  const local = git(root, ['rev-parse', '--verify', '--quiet', APPROVAL_REF + '^{commit}']).out;
  if (!local) fail(`${APPROVAL_REF} is missing after fetching`);
  if (local !== tip) fail(`${APPROVAL_REF} (${local.slice(0, 12)}) differs from GitHub's ${APPROVAL_BRANCH} (${String(tip).slice(0, 12)}); a stale or locally modified approval ref is not trusted`);
  writeState(root, FETCH, {branch: APPROVAL_BRANCH, approvalCommit: local, fetchedAt: new Date(now).toISOString()});
  return {branch: APPROVAL_BRANCH, approvalCommit: local};
}

// Steps 1 and 2 of verify, without the approval: a clean exact-commit checkout with the recorded fresh install.
// The W2 shape copy (no application content) needs these inputs but no approval; everything else uses verify.
export function checkInputs(root = repositoryRoot(), env = process.env) {
  // 1. Source tree, build settings, origin and HEAD's own (empty or not) ledger.
  const {head, own} = checkSource(root, env);

  // 2. Dependencies: the lockfile-verified npm ci recorded for this commit, with unchanged contents.
  const lockfileSha256 = checkDependencies(root);
  const installed = readState(root, INSTALL, 'the fresh dependency install record');
  if (installed.commit !== head || installed.lockfileSha256 !== lockfileSha256)
    fail('node_modules was not freshly installed for this commit and lockfile; run node scripts/web-candidate.mjs install');
  if (installed.modules?.sha256 !== modulesDigest(root).sha256) fail('node_modules changed after the fresh install; run node scripts/web-candidate.mjs install');
  return {head, own, lockfileSha256, installed};
}

export function verify({root = repositoryRoot(), env = process.env, now = Date.now()} = {}) {
  const {head, own, lockfileSha256, installed} = checkInputs(root, env);

  // 3. The approval ref: present, just compared with GitHub, unchanged since, and containing HEAD.
  const approvalCommit = git(root, ['rev-parse', '--verify', '--quiet', APPROVAL_REF + '^{commit}']).out;
  if (!approvalCommit) fail(`${APPROVAL_REF} is missing; run node scripts/web-candidate.mjs fetch`);
  const fetched = readState(root, FETCH, `the record of fetching ${APPROVAL_BRANCH} from GitHub`);
  const age = now - Date.parse(fetched.fetchedAt);
  if (fetched.branch !== APPROVAL_BRANCH || !(age >= -60e3 && age <= FETCH_MAX_AGE))
    fail(`the ${APPROVAL_BRANCH} approval ref was not compared with GitHub in the last two hours; run node scripts/web-candidate.mjs fetch`);
  if (fetched.approvalCommit !== approvalCommit) fail(`${APPROVAL_REF} changed after it was compared with GitHub; run node scripts/web-candidate.mjs fetch`);
  if (git(root, ['merge-base', '--is-ancestor', head, approvalCommit]).status !== 0)
    fail(`HEAD ${head} is not on ${APPROVAL_BRANCH}; only reviewed, merged commits can be web candidates`);

  // 4. The approval for exactly HEAD, from the later commit on main, never from HEAD itself.
  const shown = git(root, ['show', `${approvalCommit}:${LEDGER}`]);
  if (shown.status !== 0) fail(`${APPROVAL_BRANCH} has no ${LEDGER}; the web candidate is not approved`);
  const ledger = parseLedger(shown.out, APPROVAL_BRANCH, now);
  const approval = ledger.approvals.find(entry => entry.commit === head);
  if (!approval) fail(`no ${TARGET} approval for ${head} on ${APPROVAL_BRANCH} (web candidates are blocked by default)`);
  if (!own.approvers.includes(approval.approvedBy) || !ledger.approvers.includes(approval.approvedBy))
    fail(`${approval.approvedBy} is not a web candidate approver in ${LEDGER}`);

  // 5. Lifetime: valid from approvedOn 00:00 UTC until expiresOn 00:00 UTC (at most 14 days, checked by the parser).
  if (now < utcDay(approval.approvedOn)) fail(`the approval for ${head} is not valid before ${approval.approvedOn}`);
  if (now >= utcDay(approval.expiresOn)) fail(`the approval for ${head} expired on ${approval.expiresOn}; an expired approval never authorizes a new deployment`);
  return {head, branch: APPROVAL_BRANCH, approvalCommit, approval, lockfileSha256, modules: installed.modules};
}

export function repositoryRoot(cwd = process.cwd()) {
  const result = git(cwd, ['rev-parse', '--show-toplevel']);
  if (result.status !== 0) fail('not inside a Git checkout');
  return result.out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [command, ...extra] = process.argv.slice(2);
  // No flags, no options: nothing on the command line can widen or skip a check. Only the two sweep commands take
  // arguments, and only bare https origins (checked by parseOrigins). The W3 commands take none: the target project
  // comes from the untracked .web-candidate/vercel/target.json and every deploy is confirmed by typing.
  const SWEEPS = ['sweep', 'sweep-sentinel'];
  if (!COMMANDS.includes(command) || (extra.length && !SWEEPS.includes(command)) || (SWEEPS.includes(command) && !extra.length)) {
    console.error('Usage: node scripts/web-candidate.mjs <install|fetch|verify|package|check-package|shape> (no other arguments)\n' +
      '       node scripts/web-candidate.mjs <sweep|sweep-sentinel> https://<host> [https://<host> ...]\n' +
      '       node scripts/web-candidate.mjs <preflight|anchor|sentinel|sentinel-confirm|deploy|postflight|delete|audit|device-cleanup> (maintainer on BAKA)');
    process.exit(2);
  }
  const refused = error => {
    if (!(error instanceof WebCandidateError)) throw error;
    console.error(`Web candidate refused: ${error.message}\nSee RELEASE.md, "Private web candidate".`);
    process.exit(1);
  };
  try {
    if (command === 'install') {
      const r = install();
      console.log(`Fresh dependency install recorded for ${r.head}: ${r.modules.files} files in node_modules, ${r.modules.sha256.slice(0, 16)}…`);
    } else if (command === 'fetch') {
      const r = fetchApproval();
      console.log(`${r.branch} on GitHub is ${r.approvalCommit}; the local approval ref matches.`);
    } else if (command === 'verify') {
      const r = verify();
      console.log(`Private web candidate approved: ${r.head} for a protected ${r.approval.environment} by ${r.approval.approvedBy} on ${r.approval.approvedOn}, expires ${r.approval.expiresOn}; approval in ${r.approvalCommit.slice(0, 12)}. Not a web release.`);
    } else if (W3_COMMANDS.includes(command)) {
      import('./web-candidate-deploy.mjs').then(({runDeployCommand}) => runDeployCommand(command))
        .then(passed => { if (!passed) process.exit(1); }, refused);
    } else {
      // W2 packaging and sweep live in their own modules, which import this one: load them after this module has
      // finished evaluating (no top-level await, which would deadlock on the cycle).
      import('./web-candidate-package.mjs').then(({runCommand}) => runCommand(command, extra))
        .then(passed => { if (!passed) process.exit(1); }, refused);
    }
  } catch (error) {
    refused(error);
  }
}
