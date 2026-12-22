// Private signed-candidate gate regression tests (RELEASE.md section 2, scripts/release-candidate.mjs).
//   node scripts/test-candidate-gate.mjs           ledger, approval, clean-tree, input and public-separation checks
//                                                  in a temporary clone (needs npm ci; tests the committed HEAD)
//   node scripts/test-candidate-gate.mjs --gradle  also runs the real Gradle entry points in that clone (JDK 21,
//                                                  Android SDK and npm run android:sync first) with throwaway keys
//   node scripts/test-candidate-gate.mjs --gradle --package
//                                                  also runs npm run android:candidate end to end in the clone with a
//                                                  throwaway key and fixture approval (maintainer machine only, never
//                                                  CI); the APK is checked and deleted with the clone
// Approvals here are fixtures in a temporary clone; the repository's own RELEASE-CANDIDATES.json and refs are
// never changed. Throwaway keystores are random, live outside the repository and are deleted afterwards.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {APPROVAL_BRANCHES, LEDGER, CandidateError, approvalRef, checkLockfile, fetchApproval, finalize, gradleGate, install, parseLedger, stamp, verify} from './release-candidate.mjs';
// main is the canonical approval branch; LEGACY is the frozen integration branch named by commits before the move.
const CANONICAL = 'main';
const LEGACY = 'docs/human-atlas-technical-audit';
const APPROVAL_REF = approvalRef(CANONICAL);

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {encoding: 'utf8'}).trim();
const read = file => readFileSync(join(root, file), 'utf8');
const cases = [];
const ok = label => cases.push(label);

// ---- Static: defaults and wiring in this checkout ----------------------------------------------------------
const ledger = parseLedger(read(LEDGER), 'checkout');
// Changing this list is the maintainer's decision, made in the same reviewed commit as the approval itself.
// Every other commit stays blocked; an approval never satisfies the public web, android or ios targets.
const EXPECTED_APPROVALS = [
  {commit: 'fc4c0e2dbe012e65a427f1cf7a29ec9dcd3b9736', target: 'android-candidate', approvedBy: 'Atul', approvedOn: '2026-12-13',
   scope: 'Private signed Android alpha for maintainer-owned device testing only.', versionName: '0.1.0-alpha', versionCode: 1},
  {commit: '6826d8fe80ea4f40a64222dd7435a3a389f873bf', target: 'android-candidate', approvedBy: 'Atul', approvedOn: '2026-12-22',
   scope: 'Private signed Android alpha for maintainer-owned device testing only.', versionName: '0.1.0-alpha', versionCode: 2},
];
assert.deepEqual(ledger.approvals, EXPECTED_APPROVALS, 'only the maintainer-approved private candidates are listed in this checkout');
assert.deepEqual(ledger.approvers, ['Atul'], 'only the maintainer approves candidates');
assert.equal(ledger.approvalBranch, CANONICAL, 'approvals come from main since the reviewed move (RELEASE.md, "Moving the approval branch to main")');
assert.deepEqual(APPROVAL_BRANCHES, [LEGACY, CANONICAL], 'only main or the frozen integration branch (for commits made before the move) can hold approvals');
const authorization = JSON.parse(read('RELEASE-AUTHORIZATION.json'));
assert.deepEqual(Object.keys(authorization.targets).sort(), ['android', 'ios', 'web'], 'candidates have no public authorization record');
for (const target of ['web', 'android', 'ios']) assert.equal(authorization.targets[target].status, 'blocked', target + ' stays blocked');
const scripts = JSON.parse(read('package.json')).scripts;
const candidate = scripts['android:candidate'];
const order = ['validate-provenance.mjs --release', 'release-candidate.mjs install', 'release-candidate.mjs fetch', 'release-candidate.mjs verify', 'vite build', 'cap sync android', 'release-candidate.mjs stamp',
  ':app:assembleRelease -PatlasReleaseChannel=candidate', 'release-candidate.mjs finalize'].map(step => candidate.indexOf(step));
assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), 'android:candidate runs provenance, approval, build, stamp, Gradle and finalize in order');
assert.doesNotMatch(candidate, /validate-release-authorization/, 'android:candidate does not touch the public authorization');
assert.doesNotMatch(scripts['android:release'] + scripts['build:release'] + scripts['android:debug'] + scripts['android:sync'], /atlasReleaseChannel|release-candidate/, 'public and engineering commands never select the candidate channel');
const gradle = read('android/app/build.gradle');
assert.match(gradle, /gradle\.startParameter\.projectProperties\.get\('atlasReleaseChannel'\)/, 'channel comes from the command line only');
assert.match(gradle, /def channelGate = releaseChannel == 'candidate' \? candidateAuthorizationGate : releaseAuthorizationGate/);
assert.match(gradle, /task\.dependsOn\(provenanceGate, channelGate\)/);
assert.match(gradle, /gradle\.taskGraph\.whenReady/, 'excluded gates are detected');
assert.doesNotMatch(read('scripts/release-candidate.mjs'), /RELEASE-AUTHORIZATION\.json'|process\.env\.ATLAS_CANDIDATE|argv\.includes\('--(force|allow)/, 'no override path in the candidate gate');
ok('static: only the maintainer-approved candidates, maintainer-only approvers, public targets blocked, command order and Gradle wiring');

// Lockfile trust: npm ci can only verify registry tarballs with sha512 integrity.
const lockfile = JSON.parse(read('package-lock.json'));
checkLockfile(lockfile);
const lockCase = (label, change) => {
  const copy = structuredClone(lockfile);
  const [name] = Object.keys(copy.packages).filter(Boolean);
  change(copy.packages[name], copy);
  assert.throws(() => checkLockfile(copy), CandidateError, label);
  ok('lockfile: ' + label);
};
lockCase('missing integrity fails', entry => { delete entry.integrity; });
lockCase('sha1 integrity fails', entry => { entry.integrity = 'sha1-abc='; });
lockCase('git dependency fails', entry => { entry.resolved = 'git+ssh://git@github.com/x/y.git#abc'; });
lockCase('non-registry tarball fails', entry => { entry.resolved = 'https://example.invalid/pkg.tgz'; });
lockCase('linked package fails', entry => { entry.link = true; });
lockCase('lockfile version 1 fails', (entry, copy) => { copy.lockfileVersion = 1; });
// Ledger: the approval branch is part of the reviewed schema.
const base = {policy: 'x', approvalBranch: CANONICAL, approvers: ['Atul'], approvals: []};
parseLedger(JSON.stringify(base), 'unit');
parseLedger(JSON.stringify({...base, approvalBranch: LEGACY}), 'unit');
for (const [label, value] of [['feature branch', 'feature/x'], ['remote-qualified ref', 'origin/main'], ['missing', undefined]]) {
  const copy = {...base, approvalBranch: value};
  if (value === undefined) delete copy.approvalBranch;
  assert.throws(() => parseLedger(JSON.stringify(copy), 'unit'), CandidateError);
  ok('ledger: approvalBranch ' + label + ' fails');
}

// ---- Temporary clone with fixture approvals ----------------------------------------------------------------
if (spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {cwd: root, encoding: 'utf8'}).stdout.trim())
  console.warn('Note: uncommitted changes are not tested; the clone uses the committed HEAD.');
const work = mkdtempSync(join(tmpdir(), 'atlas-candidate-test-'));
const clone = join(work, 'checkout');
const g = (args, options = {}) => execFileSync('git', args, {cwd: clone, encoding: 'utf8', ...options}).trim();
const refuses = (fn, pattern, label) => {
  assert.throws(fn, error => error instanceof CandidateError && pattern.test(error.message), label);
  ok(label);
};
const passes = (fn, label) => { const result = fn(); ok(label); return result; };
const env = {PATH: process.env.PATH, HOME: process.env.HOME};
let gradleUsed = false;
let modulesProbe = null;
try {
  execFileSync('git', ['clone', '-q', '--shared', '--no-checkout', root, clone]);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
  g(['checkout', '-q', '--detach', head]);
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  // Start from no approval refs at all; the clone copies whatever branches the source checkout has.
  for (const branch of APPROVAL_BRANCHES) spawnSync('git', ['update-ref', '-d', approvalRef(branch)], {cwd: clone});
  symlinkSync(join(root, 'node_modules'), join(clone, 'node_modules'));
  const version = {versionName: gradle.match(/versionName "([^"]+)"/)[1], versionCode: Number(gradle.match(/versionCode (\d+)/)[1])};
  const entry = (commit, extra = {}) => ({commit, target: 'android-candidate', approvedBy: 'Atul', approvedOn: '2026-12-09', scope: 'fixture: maintainer devices only', ...version, ...extra});
  const commitEnv = {...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid'};
  // An approval commit: the ledger text committed on top of `parent` (or with no parent), pointed to by APPROVAL_REF.
  const approve = (text, parent = head, {ref = APPROVAL_REF, fetch = true, from = head} = {}) => {
    const index = join(work, 'index');
    const blob = g(['hash-object', '-w', '--stdin'], {input: typeof text === 'string' ? text : JSON.stringify(text)});
    const genv = {...commitEnv, GIT_INDEX_FILE: index};
    execFileSync('git', ['read-tree', from], {cwd: clone, env: genv});
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},${LEDGER}`], {cwd: clone, env: genv});
    const tree = execFileSync('git', ['write-tree'], {cwd: clone, env: genv, encoding: 'utf8'}).trim();
    rmSync(index, {force: true});
    const commit = execFileSync('git', ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'fixture approval'], {cwd: clone, env: commitEnv, encoding: 'utf8'}).trim();
    g(['update-ref', ref, commit]);
    // The fetch step's record, as if GitHub's tip were this commit (module call; the CLI always asks GitHub).
    if (fetch) fetchApproval(clone, {env, remoteTip: commit});
    return commit;
  };
  const ledgerWith = (approvals, approvers = ['Atul'], approvalBranch = CANONICAL) => ({policy: 'fixture', approvalBranch, approvers, approvals});
  const check = (options = {}) => verify({root: clone, env, ...options});
  const recordInstall = () => install(clone, {env, npm: false});

  // Dependencies: the install record is required and must match the installed contents.
  g(['update-ref', APPROVAL_REF, head]);
  refuses(check, /fresh dependency install record is missing/, 'missing fresh-install record fails');
  recordInstall();
  const installFile = join(clone, 'android/app/build/candidate/install.json');
  const installed = readFileSync(installFile, 'utf8');
  writeFileSync(installFile, installed.replace(head, '3'.repeat(40)));
  refuses(check, /not freshly installed for this commit/, 'install record for another commit fails');
  writeFileSync(installFile, installed);

  // Approval ref trust: compared with GitHub, unchanged since, fresh.
  refuses(check, /record of fetching .* is missing/, 'approval ref never compared with GitHub fails');
  refuses(() => fetchApproval(clone, {env, remoteTip: '4'.repeat(40)}), /differs from GitHub/, 'stale or locally modified approval ref (differs from GitHub) fails');
  fetchApproval(clone, {env, remoteTip: head});
  refuses(check, /no android-candidate approval/, 'default: main tip without an approval is blocked');
  refuses(() => check({now: Date.now() + 3 * 3600e3}), /not compared with GitHub in the last two hours/, 'approval ref compared more than two hours ago fails');
  g(['update-ref', APPROVAL_REF, approve(ledgerWith([entry(head)]), head, {fetch: false})]);
  refuses(check, /changed after it was compared with GitHub/, 'approval ref moved after the GitHub comparison fails');
  g(['config', 'url./tmp/elsewhere/.insteadOf', 'https://github.com/baka-arch/']);
  refuses(check, /redirects origin away from GitHub/, 'url.insteadOf redirect of origin fails');
  g(['config', '--unset', 'url./tmp/elsewhere/.insteadOf']);
  g(['config', 'url.git@github.com:.insteadOf', 'https://github.com/']);
  refuses(check, /changed after it was compared/, 'an SSH rewrite to GitHub itself is allowed (fails only on the next check)');
  g(['config', '--unset', 'url.git@github.com:.insteadOf']);
  g(['update-ref', '-d', APPROVAL_REF]);
  refuses(check, /is missing/, 'missing approval ref fails');
  approve(ledgerWith([]));
  refuses(check, /no android-candidate approval/, 'empty approval ledger fails');

  // Wrong commit, wrong ancestry, unauthorized approver, version mismatch.
  approve(ledgerWith([entry('0'.repeat(40))]));
  refuses(check, /no android-candidate approval/, 'approval for another commit fails');
  approve(ledgerWith([entry(head)]), null);
  refuses(check, /not on main/, 'approval on a branch that does not contain the commit fails');
  approve(ledgerWith([entry(head, {approvedBy: 'Mallory'})]));
  refuses(check, /not a candidate approver/, 'approver outside the list fails');
  approve(ledgerWith([entry(head, {approvedBy: 'Mallory'})], ['Atul', 'Mallory']));
  refuses(check, /not a candidate approver/, 'approver added only by the approval commit fails');
  approve(ledgerWith([entry(head, {versionCode: version.versionCode - 1})]));
  refuses(check, /approval is for/, 'approval for the previous versionCode fails');
  approve(ledgerWith([entry(head, {versionCode: version.versionCode + 1})]));
  refuses(check, /approval is for/, 'approval for a higher versionCode fails');
  approve(ledgerWith([entry(head)], ['Atul'], LEGACY));
  refuses(check, /names approvalBranch docs\/human-atlas-technical-audit, but HEAD names main/, 'approval ledger naming another branch than HEAD fails (main carrying the old approvalBranch)');

  // Malformed ledgers fail closed.
  const malformed = {
    'invalid JSON': '{"approvals": [',
    'extra top-level key': {...ledgerWith([entry(head)]), override: true},
    'short commit': ledgerWith([entry(head.slice(0, 12))]),
    'uppercase commit': ledgerWith([entry(head.toUpperCase())]),
    'public target': ledgerWith([entry(head, {target: 'android'})]),
    'invalid date': ledgerWith([entry(head, {approvedOn: '2026-02-30'})]),
    'future date': ledgerWith([entry(head, {approvedOn: '2999-01-01'})]),
    'empty scope': ledgerWith([entry(head, {scope: ' '})]),
    'string versionCode': ledgerWith([entry(head, {versionCode: String(version.versionCode)})]),
    'extra approval key': ledgerWith([{...entry(head), status: 'authorized'}]),
    'duplicate approval': ledgerWith([entry(head), entry(head)]),
    'approvals not a list': {policy: 'x', approvalBranch: CANONICAL, approvers: ['Atul'], approvals: {[head]: entry(head)}},
  };
  for (const [label, text] of Object.entries(malformed)) {
    approve(text);
    refuses(check, /RELEASE-CANDIDATES\.json|approvals/, 'malformed ledger fails: ' + label);
  }

  // A valid approval passes, and only then.
  const approval = approve(ledgerWith([entry('1'.repeat(40)), entry(head)]));
  const result = passes(check, 'valid approval for the exact commit passes');
  assert.equal(result.approvalCommit, approval);

  // The move to main (RELEASE.md, "Moving the approval branch to main"): HEAD names main. A commit P made before
  // the move names the frozen integration branch in its own ledger, so it is approved there and never from main.
  const premove = approve(ledgerWith([], ['Atul'], LEGACY), head, {ref: 'refs/fixture/premove', fetch: false});
  g(['checkout', '-q', '--detach', premove]);
  recordInstall();
  refuses(check, /refs\/remotes\/origin\/docs\/human-atlas-technical-audit is missing/, 'a commit made before the move is not approved from main');
  approve(ledgerWith([entry(premove)], ['Atul'], LEGACY), premove, {ref: approvalRef(LEGACY), from: premove});
  assert.equal(passes(check, 'a commit made before the move still verifies against its approval on the frozen integration branch').branch, LEGACY);
  approve(ledgerWith([entry(premove)]), premove, {ref: approvalRef(LEGACY), from: premove});
  refuses(check, /names approvalBranch main, but HEAD names docs\/human-atlas-technical-audit/, 'the frozen branch carrying approvalBranch main fails');
  g(['checkout', '-q', '--detach', head]);
  recordInstall();
  approve(ledgerWith([entry('1'.repeat(40)), entry(head)]));
  assert.equal(passes(check, 'a commit after the move verifies against main').branch, CANONICAL);

  // Dirty trees and unexpected inputs.
  const readme = join(clone, 'README.md');
  const original = readFileSync(readme, 'utf8');
  writeFileSync(readme, original + '\nchange\n');
  refuses(check, /not clean/, 'modified tracked file fails');
  writeFileSync(readme, original);
  g(['update-index', '--refresh']);
  writeFileSync(join(clone, 'untracked.txt'), 'x');
  refuses(check, /not clean/, 'untracked file fails');
  unlinkSync(join(clone, 'untracked.txt'));
  writeFileSync(join(clone, '.env.local'), 'VITE_ATLAS_URL=https://example.invalid\n');
  refuses(check, /unexpected ignored files/, 'ignored .env file fails');
  unlinkSync(join(clone, '.env.local'));
  mkdirSync(join(clone, 'android/app/build/intermediates'), {recursive: true});
  writeFileSync(join(clone, 'tsconfig.tsbuildinfo'), '{}');
  passes(check, 'Gradle build directories and the TypeScript build cache (npm run check) are allowed');
  unlinkSync(join(clone, 'tsconfig.tsbuildinfo'));
  for (const name of ['ATLAS_SUPABASE_URL', 'ATLAS_AUTH_HOST', 'VITE_ATLAS_URL_MODELS', 'ATLAS_RELEASE_OVERRIDE'])
    refuses(() => check({env: {...env, [name]: 'x'}}), new RegExp('unset these build settings.*' + name), 'build setting fails: ' + name);
  passes(() => check({env: {...env, ATLAS_RELEASE_STORE_FILE: '/x', ATLAS_RELEASE_KEY_ALIAS: 'x'}}), 'signing settings are allowed');
  g(['remote', 'set-url', 'origin', 'https://github.com/someone-else/human-atlas.git']);
  refuses(check, /remote "origin"/, 'another origin fails');
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  unlinkSync(join(clone, 'node_modules'));
  const fakeModules = join(clone, 'node_modules');
  mkdirSync(fakeModules);
  const hidden = JSON.parse(readFileSync(join(root, 'node_modules/.package-lock.json'), 'utf8'));
  const [someName] = Object.keys(hidden.packages);
  hidden.packages[someName] = {...hidden.packages[someName], version: '0.0.0-tampered'};
  writeFileSync(join(fakeModules, '.package-lock.json'), JSON.stringify(hidden));
  refuses(check, /does not match package-lock/, 'node_modules that differ from the lockfile fail');
  // Installed contents, not only lockfile metadata: any changed, added or removed file is refused.
  writeFileSync(join(fakeModules, '.package-lock.json'), readFileSync(join(root, 'node_modules/.package-lock.json')));
  mkdirSync(join(fakeModules, 'fixture-pkg'));
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 1;\n');
  recordInstall();
  passes(check, 'recorded node_modules contents pass');
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 2;\n');
  refuses(check, /node_modules changed after the fresh install/, 'a modified dependency file fails');
  writeFileSync(join(fakeModules, 'fixture-pkg/index.js'), 'module.exports = 1;\n');
  writeFileSync(join(fakeModules, 'fixture-pkg/extra.js'), '');
  refuses(check, /node_modules changed after the fresh install/, 'an added dependency file fails');
  unlinkSync(join(fakeModules, 'fixture-pkg/extra.js'));
  mkdirSync(join(fakeModules, 'fixture-pkg/build'));
  writeFileSync(join(fakeModules, 'fixture-pkg/build/out.js'), '');
  refuses(check, /node_modules changed after the fresh install/, 'a build directory is only skipped inside a Gradle project');
  writeFileSync(join(fakeModules, 'fixture-pkg/build.gradle'), '');
  recordInstall();
  writeFileSync(join(fakeModules, 'fixture-pkg/build/out2.js'), '');
  passes(check, 'Gradle output inside a Capacitor Android project is not a dependency input');
  rmSync(fakeModules, {recursive: true});
  refuses(check, /node_modules is missing/, 'missing node_modules fails');
  symlinkSync(join(root, 'node_modules'), join(clone, 'node_modules'));
  recordInstall();

  // Candidate approval never satisfies a public target.
  for (const target of ['web', 'android', 'ios']) {
    const run = spawnSync(process.execPath, ['scripts/validate-release-authorization.mjs', target], {cwd: clone, encoding: 'utf8'});
    assert.equal(run.status, 1, target + ' stays blocked with a candidate approval');
  }
  assert.equal(spawnSync(process.execPath, ['scripts/validate-release-authorization.mjs', 'android-candidate'], {cwd: clone}).status, 2, 'android-candidate is not a public target');
  const ios = spawnSync(process.execPath, ['scripts/native-copy-before.mjs'], {cwd: clone, encoding: 'utf8', env: {...process.env, CAPACITOR_PLATFORM_NAME: 'ios'}});
  assert.notEqual(ios.status, 0, 'iOS copy stays blocked with a candidate approval');
  ok('candidate approval does not authorize public web, android or ios');

  // Generated native inputs are stamped for the commit and must not change before Gradle packages them.
  const hasNative = existsSync(join(root, 'android/capacitor-cordova-android-plugins')) && existsSync(join(root, 'android/app/src/main/assets/public'));
  if (hasNative) {
    for (const path of ['android/capacitor-cordova-android-plugins', 'android/app/src/main/assets', 'android/app/src/main/res/xml/config.xml'])
      cpSync(join(root, path), join(clone, path), {recursive: true, filter: source => !/\/capacitor-cordova-android-plugins\/build(\/|$)/.test(source)});
    if (existsSync(join(root, 'android/local.properties'))) cpSync(join(root, 'android/local.properties'), join(clone, 'android/local.properties'));
  } else {
    mkdirSync(join(clone, 'android/app/src/main/assets/public'), {recursive: true});
    writeFileSync(join(clone, 'android/app/src/main/assets/public/index.html'), '<!doctype html>');
  }
  refuses(() => gradleGate(clone), /not stamped/, 'Gradle gate without stamped inputs fails');
  passes(() => stamp(clone), 'stamp records the generated inputs');
  passes(() => gradleGate(clone), 'Gradle gate passes with matching stamp');
  const probe = join(clone, 'android/app/src/main/assets/public/candidate-probe.txt');
  writeFileSync(probe, 'changed after build');
  refuses(() => gradleGate(clone), /changed after they were built/, 'generated inputs changed after stamping fail');
  unlinkSync(probe);
  refuses(() => finalize(clone), /was not built/, 'finalize without a release APK fails');

  if (process.argv.includes('--gradle')) {
    gradleUsed = true;
    assert.ok(hasNative, 'run npm run android:sync before the Gradle checks');
    const javaHome = process.env.JAVA_HOME;
    assert.ok(javaHome, 'JAVA_HOME must point to JDK 21');
    const password = randomBytes(18).toString('base64url');
    const keystore = join(work, 'throwaway.p12');
    execFileSync(join(javaHome, 'bin', 'keytool'), ['-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12', '-alias', 'atlas-throwaway', '-keyalg', 'RSA',
      '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Human Atlas throwaway candidate test', '-storepass:env', 'P', '-keypass:env', 'P'], {env: {...process.env, P: password}, stdio: 'ignore'});
    const emptyProperties = join(work, 'empty.properties');
    writeFileSync(emptyProperties, '');
    const base = {...process.env};
    for (const key of Object.keys(base)) if (/^(ATLAS_|VITE_|ORG_GRADLE_PROJECT_)/.test(key)) delete base[key];
    const signing = {ATLAS_RELEASE_STORE_FILE: keystore, ATLAS_RELEASE_STORE_PASSWORD: password, ATLAS_RELEASE_KEY_ALIAS: 'atlas-throwaway',
      ATLAS_RELEASE_KEY_PASSWORD: password, ATLAS_RELEASE_SIGNING_PROPERTIES: emptyProperties};
    const gradlew = (args, extra = {}) => {
      const run = spawnSync('./gradlew', [...args, '--console=plain'], {cwd: join(clone, 'android'), env: {...base, ...extra}, encoding: 'utf8'});
      const output = (run.stdout || '') + (run.stderr || '');
      assert.ok(!output.includes(password), 'Gradle output contains a password');
      return {status: run.status, output};
    };
    const releaseApk = join(clone, 'android/app/build/outputs/apk/release');
    modulesProbe = join(clone, 'node_modules', 'candidate-gate-probe.txt');
    const candidateRun = (label, pattern, extra = signing, args = [':app:assembleRelease', '-PatlasReleaseChannel=candidate']) => {
      const run = gradlew(args, extra);
      assert.notEqual(run.status, 0, label + ' must fail:\n' + run.output.slice(-2000));
      assert.match(run.output, pattern, label + ':\n' + run.output.slice(-2000));
      assert.ok(!existsSync(releaseApk), label + ' must not package an APK');
      ok('Gradle: ' + label);
    };

    // Passing gates with a valid fixture approval and throwaway key (nothing is packaged).
    stamp(clone);
    let run = gradlew([':app:validateContentProvenance', ':app:validateCandidateAuthorization', ':app:validateReleaseSigning', '-PatlasReleaseChannel=candidate'], signing);
    assert.equal(run.status, 0, run.output.slice(-3000));
    assert.match(run.output, /Private candidate gate passed/);
    ok('Gradle: provenance, candidate and signing gates pass for an approved, clean, stamped commit');

    // Task graph: candidate packaging runs provenance, candidate and signing gates first, never the public gate.
    run = gradlew([':app:assembleRelease', '-PatlasReleaseChannel=candidate', '--dry-run']);
    assert.equal(run.status, 0, run.output.slice(-2000));
    const plan = run.output.split('\n');
    const at = name => plan.findIndex(line => line.startsWith(name + ' SKIPPED'));
    for (const gate of [':app:validateContentProvenance', ':app:validateCandidateAuthorization', ':app:validateReleaseSigning'])
      assert.ok(at(gate) >= 0 && at(gate) < at(':app:packageRelease'), gate + ' before packaging');
    assert.equal(at(':app:validateReleaseAuthorization'), -1, 'the candidate channel does not use the public gate');
    run = gradlew([':app:assembleRelease', '--dry-run']);
    const publicPlan = run.output.split('\n');
    assert.ok(publicPlan.some(line => line.startsWith(':app:validateReleaseAuthorization SKIPPED')) && !publicPlan.some(line => line.includes('validateCandidateAuthorization')), 'the public channel uses only the public gate');
    for (const extra of [[], ['-PatlasReleaseChannel=candidate']]) {
      run = gradlew([':app:assembleDebug', '--dry-run', ...extra]);
      assert.equal(run.status, 0, run.output.slice(-2000));
      assert.doesNotMatch(run.output, /validate(ContentProvenance|ReleaseAuthorization|CandidateAuthorization|ReleaseSigning)/, 'debug builds stay ungated');
    }
    ok('Gradle: dry runs order candidate gates before packaging; public uses only its gate; debug stays ungated');

    // An approved candidate never unlocks the public release path.
    candidateRun('public assembleRelease with a candidate approval stays blocked', /Public release is not authorized/, signing, [':app:assembleRelease']);
    candidateRun('public validateReleaseAuthorization stays blocked', /Public release is not authorized/, signing, [':app:validateReleaseAuthorization']);

    // Excluded gates and channel smuggling.
    for (const gate of ['validateCandidateAuthorization', 'validateReleaseSigning', 'validateContentProvenance'])
      candidateRun('excluding ' + gate + ' fails', /cannot run without their gates/, signing, [':app:assembleRelease', '-PatlasReleaseChannel=candidate', '-x', ':app:' + gate]);
    candidateRun('excluding the public gate fails', /cannot run without their gates/, signing, [':app:assembleRelease', '-x', ':app:validateReleaseAuthorization']);
    candidateRun('channel from ORG_GRADLE_PROJECT_ fails', /only be given on the command line/, {...signing, ORG_GRADLE_PROJECT_atlasReleaseChannel: 'candidate'}, [':app:assembleRelease']);
    candidateRun('unknown channel fails', /must be public or candidate/, signing, [':app:assembleRelease', '-PatlasReleaseChannel=private']);

    // Invalid signing with a valid approval.
    candidateRun('wrong signing password fails', /keystore could not be opened/, {...signing, ATLAS_RELEASE_STORE_PASSWORD: randomBytes(18).toString('base64url')});
    candidateRun('missing signing settings fail', /Release signing is not configured/, {ATLAS_RELEASE_SIGNING_PROPERTIES: emptyProperties});

    // Approval and source-tree failures through the real Gradle entry point.
    const valid = g(['rev-parse', APPROVAL_REF]);
    approve(ledgerWith([entry('2'.repeat(40))]));
    candidateRun('wrong commit fails', /no android-candidate approval/);
    approve(ledgerWith([]));
    candidateRun('default (no approval) fails', /no android-candidate approval/);
    approve('{ malformed');
    candidateRun('malformed approval fails', /not valid JSON/);
    approve(ledgerWith([entry(head)]), head, {fetch: false});
    candidateRun('approval ref moved after the GitHub comparison fails', /changed after it was compared with GitHub/);
    g(['update-ref', APPROVAL_REF, valid]);
    fetchApproval(clone, {env, remoteTip: valid});
    writeFileSync(modulesProbe, 'added after install');
    candidateRun('dependency contents changed after the fresh install fail', /node_modules changed after the fresh install/);
    unlinkSync(modulesProbe);
    writeFileSync(readme, original + '\nchange\n');
    candidateRun('dirty checkout fails', /not clean/);
    writeFileSync(readme, original);
    g(['update-index', '--refresh']);
    writeFileSync(probe, 'changed after build');
    candidateRun('inputs changed after stamping fail', /changed after they were built/);
    unlinkSync(probe);
    candidateRun('pilot sign-in setting fails', /unset these build settings/, {...signing, ATLAS_AUTH_HOST: 'pilot.example.org'});

    if (process.argv.includes('--package')) {
      // The real command first: a fresh npm ci and a real fetch of main from GitHub, whose
      // ledger has no approval for this fixture commit, so it must stop before building anything.
      unlinkSync(join(clone, 'node_modules'));
      const real = spawnSync('npm', ['run', 'android:candidate'], {cwd: clone, env: {...base, ...signing}, encoding: 'utf8'});
      const realOutput = (real.stdout || '') + (real.stderr || '');
      assert.ok(!realOutput.includes(password), 'build output contains a password');
      assert.notEqual(real.status, 0, 'the real main branch must not approve a fixture commit');
      assert.match(realOutput, /Fresh dependency install recorded/, realOutput.slice(-3000));
      assert.match(realOutput, /the local approval ref matches/, realOutput.slice(-3000));
      assert.match(realOutput, /not on main|no android-candidate approval/, realOutput.slice(-3000));
      assert.ok(!existsSync(join(clone, 'dist/index.html')), 'nothing is built before the approval check');
      ok('package: npm run android:candidate does a fresh npm ci, compares the approval ref with GitHub and stops without an approval');

      // Then the remaining steps of the same command against a fixture approval (fetch record from the fixture).
      approve(ledgerWith([entry(head)]));
      const step = (command, args, cwd = clone) => {
        const run = spawnSync(command, args, {cwd, env: {...base, ...signing}, encoding: 'utf8'});
        const output = (run.stdout || '') + (run.stderr || '');
        assert.ok(!output.includes(password), 'build output contains a password');
        assert.equal(run.status, 0, `${command} ${args.join(' ')}:\n` + output.slice(-4000));
        return output;
      };
      step(process.execPath, ['scripts/release-candidate.mjs', 'verify']);
      step(join(clone, 'node_modules/.bin/vite'), ['build']);
      step(join(clone, 'node_modules/.bin/cap'), ['sync', 'android']);
      step(process.execPath, ['scripts/release-candidate.mjs', 'stamp']);
      step('./gradlew', [':app:assembleRelease', '-PatlasReleaseChannel=candidate', '--console=plain'], join(clone, 'android'));
      const output = step(process.execPath, ['../scripts/release-candidate.mjs', 'finalize'], join(clone, 'android'));
      assert.match(output, /PRIVATE CANDIDATE — DO NOT DISTRIBUTE/);
      const outDir = join(clone, 'android/app/build/outputs/candidate');
      const name = `human-atlas-${version.versionName}-${head.slice(0, 12)}-PRIVATE-CANDIDATE-DO-NOT-DISTRIBUTE`;
      const record = JSON.parse(readFileSync(join(outDir, name + '.record.json'), 'utf8'));
      const bytes = readFileSync(join(outDir, name + '.apk'));
      assert.equal(record.commit, head);
      assert.equal(record.approvalBranch, CANONICAL);
      assert.match(record.dependencies.nodeModulesSha256, /^[0-9a-f]{64}$/);
      assert.equal(record.apk.sha256, createHash('sha256').update(bytes).digest('hex'));
      assert.equal(readFileSync(join(outDir, name + '.apk.sha256'), 'utf8'), `${record.apk.sha256}  ${name}.apk\n`);
      assert.match(record.signerCertificateSha256, /^[0-9a-f]{64}$/);
      assert.ok(!existsSync(join(releaseApk, 'app-release.apk')), 'no release-signed APK is left under a neutral name');
      ok(`package: the same steps with a fixture approval built ${name}.apk (${bytes.length} bytes, sha256 ${record.apk.sha256.slice(0, 12)}…, throwaway signer ${record.signerCertificateSha256.slice(0, 12)}…), deleted with the clone`);
    }
  }
  console.log(`Candidate gate checks passed (${cases.length}):\n  ` + cases.join('\n  '));
} finally {
  if (gradleUsed) spawnSync('./gradlew', ['--stop'], {cwd: join(clone, 'android'), stdio: 'ignore'});
  if (modulesProbe) rmSync(modulesProbe, {force: true});
  rmSync(work, {recursive: true, force: true});
}
