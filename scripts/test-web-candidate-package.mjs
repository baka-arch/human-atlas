// Private web candidate packaging regression tests, step W2 (docs/release/WEB-CANDIDATE-DESIGN.md sections 6, 7
// and 14; RELEASE.md section 2a; scripts/web-candidate-package.mjs).
//   node scripts/test-web-candidate-package.mjs   packages the committed HEAD in a temporary clone under fixture
//                                                  approvals (real vite build), then checks fail-closed refusals,
//                                                  output validation, tampering, size accounting and the shape copy.
// Needs npm ci. Nothing contacts Vercel or GitHub; the repository's own WEB-CANDIDATES.json, RELEASE-CANDIDATES.json,
// RELEASE-AUTHORIZATION.json, refs and dist/ are never changed.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync, cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {APPROVAL_REF, COMMANDS, LEDGER, MAX_LIFETIME_DAYS, STATE, WebCandidateError, fetchApproval, install} from './web-candidate.mjs';
import {CONFIG_TEXT, FILE_LIMIT, HEADERS, MANIFEST, OUTPUT_DIR, PACKAGE_DIR, SENTINEL_OUTPUT_DIR, SENTINEL_RECORD, UPLOAD_LIMIT_BYTES,
  accounting, checkPackage, checkSize, inventory, layout, packageCandidate, recordPath, shapeCopy, validateOutput, viteBuild} from './web-candidate-package.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {encoding: 'utf8'}).trim();
const read = file => readFileSync(join(root, file), 'utf8');
const cases = [];
const ok = label => cases.push(label);
const DAY = 24 * 3600e3;
const day = (offset = 0) => new Date(Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z') + offset * DAY).toISOString().slice(0, 10);
const refuses = (fn, pattern, label) => {
  assert.throws(fn, error => error instanceof WebCandidateError && pattern.test(error.message), label + ' (expected ' + pattern + ')');
  ok(label);
};

// ---- Static: wiring and scope ---------------------------------------------------------------------------------------
assert.deepEqual(JSON.parse(read(LEDGER)).approvals, [], 'web candidates stay blocked: no approvals in this checkout');
const authorization = JSON.parse(read('RELEASE-AUTHORIZATION.json'));
for (const target of ['web', 'android', 'ios']) assert.equal(authorization.targets[target].status, 'blocked', target + ' stays blocked');
for (const [name, command] of Object.entries(JSON.parse(read('package.json')).scripts))
  assert.doesNotMatch(command, /web-candidate|vercel\s|--prebuilt/, `package.json ${name}: W2 adds no web candidate deployment command`);
assert.deepEqual(COMMANDS.slice(0, 8), ['install', 'fetch', 'verify', 'package', 'check-package', 'shape', 'sweep', 'sweep-sentinel'], 'W1 and W2 commands unchanged (W3 commands follow, in scripts/web-candidate-deploy.mjs)');
for (const file of ['scripts/web-candidate.mjs', 'scripts/web-candidate-package.mjs', 'scripts/web-candidate-sweep.mjs']) {
  const source = read(file);
  assert.doesNotMatch(source, /spawnSync\('(vercel|npx|npm)'.*deploy|['"]vercel['"]\s*,|api\.vercel\.com|--prebuilt|'--prod'|fetch\(/, file + ': never runs the Vercel CLI, calls its API or deploys');
  assert.doesNotMatch(source, /process\.env\.[A-Z_]|argv\.includes|'--(force|allow|skip)/, file + ': no environment or flag override');
  assert.doesNotMatch(source, /RELEASE-AUTHORIZATION\.json'|RELEASE-CANDIDATES\.json'/, file + ': never reads the public or Android ledgers');
  assert.doesNotMatch(source, /['"](Authorization|Cookie)['"]|VERCEL_TOKEN|Bearer /i, file + ': never sends credentials');
}
assert.doesNotMatch(read('.gitignore'), /!\/?\.web-candidate/, 'gate state stays ignored');
assert.equal(OUTPUT_DIR, STATE + '/package/.vercel/output', 'the Build Output directory lives in the gate state, never .vercel/ at the root');
assert.deepEqual(JSON.parse(CONFIG_TEXT), {version: 3, routes: [{src: '/(.*)', headers: HEADERS, continue: true}, {handle: 'filesystem'}]}, 'config.json adds only headers');
assert.deepEqual(HEADERS, {'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer'});
ok('static: no approvals, public targets blocked, no deployment command or Vercel contact, header-only Build Output config');

// Command line: no flags; sweeps take only bare https origins (checked before anything is read).
const cli = args => spawnSync(process.execPath, ['scripts/web-candidate.mjs', ...args], {cwd: root, encoding: 'utf8'});
for (const args of [['deploy', '--prod'], ['package', '--force'], ['package', 'extra'], ['check-package', '--prod'], ['shape', '-y'], ['sweep'], ['preflight', 'x'], ['anchor', '--prod'], ['delete', 'x'], ['promote'], ['--prebuilt']])
  assert.equal(cli(args).status, 2, 'refused command line: ' + args.join(' '));
// The W3 commands exist (scripts/test-web-candidate-deploy.mjs) but refuse while the Vercel schema is unpinned.
for (const command of ['deploy', 'preflight', 'anchor', 'delete']) assert.equal(cli([command]).status, 1, 'W3 command refuses: ' + command);
ok('command line: every flag, extra argument and unknown command is refused (exit 2); W3 commands refuse while unpinned (exit 1)');

// ---- Size accounting (unit) ----------------------------------------------------------------------------------------
const entry = (path, bytes, id) => ({path, bytes, sha1: String(id).padStart(40, '0'), sha256: String(id).padStart(64, '0')});
const sample = [entry('index.html', 100, 1), entry('models/body-0.bin', 1000, 2), entry('models/0123456789abcdef0123/body-0.bin', 1000, 2), entry('assets/a-12345678.js', 50, 3)];
const account = accounting(sample, {config: Buffer.from('{}')});
assert.equal(account.files, 5);
assert.equal(account.apparentBytes, 2152);
assert.equal(account.uniqueBytes, 1152);
assert.equal(account.modelDuplicatePaths, 1);
assert.equal(account.modelDuplicateBytes, 1000);
assert.equal(account.duplicatePaths, 1);
assert.equal(account.duplicateBytes, 1000);
ok('size accounting: duplicate model paths counted once in unique bytes and reported separately');
const over = accounting([entry('models/a.bin', 60e6, 1), entry('models/0123456789abcdef0123/a.bin', 60e6, 1)]);
assert.equal(over.uniqueFits, true); assert.equal(over.apparentFits, false); assert.equal(over.marginBelow5MB, false);
checkSize(over);
ok('size accounting: an apparent total over 100 MB is reported, not hidden (counting rule unknown)');
refuses(() => checkSize(accounting([entry('a.bin', UPLOAD_LIMIT_BYTES, 1)])), /exceed the 100000000-byte upload limit/, 'size: unique bytes over the upload limit fail');
assert.equal(accounting([entry('a.bin', UPLOAD_LIMIT_BYTES - 4e6, 1)]).marginBelow5MB, true);
ok('size: a margin under 5 MB is flagged');
refuses(() => checkSize({...account, files: FILE_LIMIT + 1}), /Hobby CLI limit is 15000/, 'size: more than 15,000 files fail');

// ---- Temporary clone with fixture approvals ----------------------------------------------------------------------
if (spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {cwd: root, encoding: 'utf8'}).stdout.trim())
  console.warn('Note: uncommitted changes are not tested; the clone uses the committed HEAD.');
const work = mkdtempSync(join(tmpdir(), 'atlas-web-package-test-'));
const clone = join(work, 'checkout');
const g = (args, options = {}) => execFileSync('git', args, {cwd: clone, encoding: 'utf8', ...options}).trim();
const env = {PATH: process.env.PATH, HOME: process.env.HOME};
try {
  execFileSync('git', ['clone', '-q', '--shared', '--no-checkout', root, clone]);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
  g(['checkout', '-q', '--detach', head]);
  g(['remote', 'set-url', 'origin', 'https://github.com/baka-arch/human-atlas.git']);
  for (const ref of g(['for-each-ref', '--format=%(refname)', 'refs/remotes']).split('\n').filter(Boolean)) g(['update-ref', '-d', ref]);
  // A real copy (hard links where possible): the build's licence check requires bundled modules inside the checkout.
  if (spawnSync('cp', ['-al', join(root, 'node_modules'), join(clone, 'node_modules')]).status !== 0) {
    rmSync(join(clone, 'node_modules'), {recursive: true, force: true});
    cpSync(join(root, 'node_modules'), join(clone, 'node_modules'), {recursive: true, verbatimSymlinks: true});
  }
  const commitEnv = {...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid'};
  let counter = 0;
  // A fixture approval commit on top of HEAD with this ledger, made the fetched tip of main.
  const approve = (approvals, {fetch = true} = {}) => {
    const index = join(work, 'index');
    const genv = {...commitEnv, GIT_INDEX_FILE: index};
    execFileSync('git', ['read-tree', head], {cwd: clone, env: genv});
    const text = JSON.stringify({policy: 'fixture ' + counter++, approvalBranch: 'main', approvers: ['Atul'], approvals});
    const blob = g(['hash-object', '-w', '--stdin'], {input: text});
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},${LEDGER}`], {cwd: clone, env: genv});
    const tree = execFileSync('git', ['write-tree'], {cwd: clone, env: genv, encoding: 'utf8'}).trim();
    rmSync(index, {force: true});
    const commit = execFileSync('git', ['commit-tree', tree, '-p', head, '-m', 'fixture'], {cwd: clone, env: commitEnv, encoding: 'utf8'}).trim();
    g(['update-ref', APPROVAL_REF, commit]);
    if (fetch) fetchApproval(clone, {env, remoteTip: commit});
    return commit;
  };
  const approval = (extra = {}) => ({commit: head, target: 'web-candidate', approvedBy: 'Atul', approvedOn: day(0), expiresOn: day(MAX_LIFETIME_DAYS),
    environment: 'preview', scope: 'fixture: private protected preview, maintainer only', ...extra});
  const pkg = (options = {}) => packageCandidate({root: clone, env, ...options});
  // check-package rebuilds the commit; tests substitute the template build (the real one is exercised once below).
  const check = (options = {}) => checkPackage({root: clone, env, builder: linkedTemplate, ...options});
  const at = path => join(clone, path);
  const staged = path => at(OUTPUT_DIR + '/static/' + path);
  const noPackage = label => { assert.ok(!existsSync(at(MANIFEST)) && !existsSync(at(OUTPUT_DIR)), label + ': nothing staged'); };

  install(clone, {env, npm: false});

  // Real build once, kept as a template so malformed-output cases do not rebuild.
  viteBuild(clone, env);
  const template = join(work, 'template');
  cpSync(at('dist'), template, {recursive: true});
  rmSync(at('dist'), {recursive: true});
  const real = validateOutput(template, clone);
  ok(`output validation: the real build of HEAD passes (${real.entries.length} files, model directory ${real.modelDir})`);

  // ---- Fail closed before anything is built -------------------------------------------------------------------
  fetchApproval(clone, {env, remoteTip: (g(['update-ref', APPROVAL_REF, head]), head)});
  refuses(pkg, /no web-candidate approval/, 'package: missing authorization (empty ledger on main) fails');
  noPackage('missing authorization');
  approve([approval()]);
  refuses(() => pkg({clock: () => Date.now() + 2 * 3600e3 + 120e3}), /not compared with GitHub in the last two hours/, 'package: stale approval ref (fetched over two hours ago) fails');
  approve([approval({approvedOn: day(-MAX_LIFETIME_DAYS), expiresOn: day(0)})]);
  refuses(pkg, /expired on/, 'package: expired approval fails');
  approve([approval({commit: 'b'.repeat(40)})]);
  refuses(pkg, /no web-candidate approval for/, 'package: an approval for another commit fails');
  approve([approval({environment: 'production'})]);
  refuses(pkg, /environment must be "preview"/, 'package: a production approval fails');
  approve([approval()]);
  refuses(() => pkg({env: {...env, ATLAS_SUPABASE_URL: 'https://abcd.supabase.co'}}), /unset these build settings.*ATLAS_SUPABASE_URL/, 'package: pilot sign-in configuration in the environment fails');
  refuses(() => pkg({env: {...env, VITE_ATLAS_URL: '/x'}}), /unset these build settings.*VITE_ATLAS_URL/, 'package: a Vite build setting fails');
  writeFileSync(at('stray.txt'), 'x');
  refuses(pkg, /source tree is not clean/, 'package: an untracked file (changed input) fails');
  unlinkSync(at('stray.txt'));
  mkdirSync(at('.vercel'), {recursive: true});
  writeFileSync(at('.vercel/project.json'), '{}');
  refuses(pkg, /unexpected ignored files[\s\S]*\.vercel/, 'package: a .vercel directory at the root (unexpected configuration) fails');
  rmSync(at('.vercel'), {recursive: true});
  writeFileSync(at('.env.local'), 'VERCEL_OIDC_TOKEN=x\n');
  refuses(pkg, /unexpected ignored files[\s\S]*\.env\.local/, 'package: a local .env file fails');
  unlinkSync(at('.env.local'));
  noPackage('refused inputs');

  // ---- Malformed output (the build itself is replaced by the template plus a defect) --------------------------
  // A hard-linked copy (nothing in it is modified), for the many check-package rebuilds.
  const linkedTemplate = buildRoot => { if (spawnSync('cp', ['-al', template, join(buildRoot, 'dist')]).status !== 0) cpSync(template, join(buildRoot, 'dist'), {recursive: true}); };
  const fromTemplate = mutate => (buildRoot) => { cpSync(template, join(buildRoot, 'dist'), {recursive: true}); mutate?.(join(buildRoot, 'dist')); };
  const malformed = [
    ['an unexpected file', dist => writeFileSync(join(dist, 'debug.txt'), 'x'), /unexpected file debug\.txt/],
    ['a hidden file', dist => writeFileSync(join(dist, '.env'), 'x'), /hidden or unusual name/],
    ['a function directory', dist => { mkdirSync(join(dist, 'api')); writeFileSync(join(dist, 'api/x.js'), 'x'); }, /unexpected file api\/x\.js/],
    ['a source map', dist => writeFileSync(join(dist, 'assets/index.js.map'), '{}'), /source map assets\/index\.js\.map/],
    ['a source map reference', dist => appendFileSync(join(dist, real.shell.find(url => url.endsWith('.js')).slice(1)), '\n//# sourceMappingURL=x.js.map'), /source map reference|does not match the hash in sw\.js/],
    ['a symlink', dist => symlinkSync('/etc/hostname', join(dist, 'link.txt')), /not a regular file/],
    ['a changed LICENSE.txt', dist => appendFileSync(join(dist, 'LICENSE.txt'), 'x'), /LICENSE\.txt differs from public\/LICENSE\.txt/],
    ['a missing THIRD-PARTY-NOTICES.txt', dist => unlinkSync(join(dist, 'THIRD-PARTY-NOTICES.txt')), /required file THIRD-PARTY-NOTICES\.txt is missing/],
    ['a changed ATTRIBUTION.md', dist => appendFileSync(join(dist, 'ATTRIBUTION.md'), 'x'), /ATTRIBUTION\.md differs/],
    ['a missing ICON-LICENSE.txt', dist => unlinkSync(join(dist, 'ICON-LICENSE.txt')), /required file ICON-LICENSE\.txt is missing/],
    ['an asset changed after the build', dist => appendFileSync(join(dist, real.entries.find(e => e.path.endsWith('.css')).path), '\n'), /does not match the hash in sw\.js/],
    ['a malformed service worker', dist => writeFileSync(join(dist, 'sw.js'), 'self.addEventListener("fetch",()=>{});\n'), /sw\.js does not start with the generated release manifest/],
    ['a service worker with a forged release id', dist => {
      const text = readFileSync(join(dist, 'sw.js'), 'utf8'); writeFileSync(join(dist, 'sw.js'), text.replace(/"release":"[0-9a-f]{24}"/, '"release":"' + '0'.repeat(24) + '"'));
    }, /release id does not match/],
    ['a model chunk that differs from public/', dist => {
      const path = join(dist, real.modelDir, 'body-0.bin'); const data = readFileSync(path); unlinkSync(path); data[0] ^= 1; writeFileSync(path, data);
    }, /body-0\.bin (differs from its public model chunk|does not match the hash in sw\.js)/],
    ['a second model directory', dist => { mkdirSync(join(dist, 'models/0123456789abcdef0123')); writeFileSync(join(dist, 'models/0123456789abcdef0123/atlas.json'), '{}'); }, /exactly one model directory/],
    ['a pilot sign-in URL in the bundle', dist => appendFileSync(join(dist, 'assets/x-12345678.js'), 'const u="https://abcdefgh.supabase.co";'), /Supabase project URL|unexpected file assets\/x-12345678\.js/],
    ['a private key in a shipped text file', dist => appendFileSync(join(dist, 'ATTRIBUTION.md'), '\n-----BEGIN PRIVATE KEY-----\n'), /contains a private key/],
    ['a Vercel bypass value', dist => appendFileSync(join(dist, 'manifest.webmanifest'), ' x-vercel-protection-bypass'), /Vercel bypass or OIDC value/],
    ['a missing chunk referenced by index.html', dist => unlinkSync(join(dist, real.shell.find(url => url.startsWith('/assets/') && url.endsWith('.js')).slice(1))), /not in the output/],
  ];
  for (const [label, mutate, pattern] of malformed) {
    refuses(() => pkg({builder: fromTemplate(mutate)}), pattern, 'package: malformed output fails: ' + label);
    noPackage(label);
  }
  refuses(() => pkg({builder: () => { throw new WebCandidateError('vite build failed: fixture'); }}), /vite build failed/, 'package: a failing build fails');
  refuses(() => pkg({builder: () => {}}), /no dist\/index\.html/, 'package: a build without output fails');
  refuses(() => pkg({builder: buildRoot => { fromTemplate()(buildRoot); appendFileSync(join(buildRoot, 'README.md'), 'x'); }}), /source tree is not clean/, 'package: a build that changes a tracked file (changed inputs) fails');
  g(['checkout', '-q', '--', 'README.md']);
  refuses(() => pkg({builder: buildRoot => { fromTemplate()(buildRoot); writeFileSync(join(buildRoot, '.env.production'), 'x'); }}), /unexpected ignored files/, 'package: a build that leaves new configuration behind fails');
  rmSync(at('.env.production'), {force: true});
  noPackage('changed inputs');

  // ---- Time is judged when each decision is made ------------------------------------------------------------------
  // A simulated clock (and a fetch recorded at simulated times) keeps these deterministic whatever the real time is.
  const MIN = 60e3;
  const TOMORROW = Date.parse(day(1) + 'T00:00:00Z');
  const approveAt = (approvals, fetchedAt) => { const commit = approve(approvals, {fetch: false}); fetchApproval(clone, {env, remoteTip: commit, now: fetchedAt}); };
  const simulated = (start, {jumpAtCall = Infinity, by = 0} = {}) => { const state = {t: start, calls: 0}; return {state, clock: () => { state.calls += 1; if (state.calls === jumpAtCall) state.t += by; return state.t; }}; };
  const slowBuild = (clockState, by) => buildRoot => { fromTemplate()(buildRoot); clockState.t += by; };
  const noRecord = label => assert.ok(!existsSync(at(recordPath(head))), label + ': no record written');

  // The approval is still valid when the build starts and expires while it runs (here: 2 minutes of build).
  const nearExpiry = TOMORROW - MIN;
  approveAt([approval({expiresOn: day(1)})], nearExpiry);
  let sim = simulated(nearExpiry);
  refuses(() => pkg({clock: sim.clock, builder: slowBuild(sim.state, 2 * MIN)}), /expired on/, 'package: an approval that expires during the build fails');
  noPackage('expiry during the build'); noRecord('expiry during the build');
  // Control: the same approval and a build that finishes in time packages.
  sim = simulated(nearExpiry);
  pkg({clock: sim.clock, builder: slowBuild(sim.state, 30e3)});
  ok('package: the same approval with a build that finishes before expiry packages (control)');
  // Expiry in the last moment, between staging and writing the record.
  sim = simulated(nearExpiry, {jumpAtCall: 3, by: 2 * MIN});
  refuses(() => pkg({clock: sim.clock, builder: fromTemplate()}), /expired on/, 'package: an approval that expires just before the record is written fails');
  noPackage('expiry before the record'); noRecord('expiry before the record');
  sim = simulated(nearExpiry, {jumpAtCall: 2, by: 2 * MIN});
  refuses(() => pkg({clock: sim.clock, builder: fromTemplate()}), /expired on/, 'package: an approval that expires right after the build fails');
  noPackage('expiry after the build');
  // The approval ref goes stale (fetched more than two hours ago) while the build runs.
  const fetchedAt = Date.now();
  approveAt([approval()], fetchedAt);
  sim = simulated(fetchedAt);
  refuses(() => pkg({clock: sim.clock, builder: slowBuild(sim.state, 2 * 3600e3 + MIN)}), /not compared with GitHub in the last two hours/, 'package: a fetch that goes stale during the build fails');
  noPackage('stale fetch during the build'); noRecord('stale fetch during the build');
  // check-package: a package that was fine at its start but whose approval expires during the rebuild.
  approveAt([approval({expiresOn: day(1)})], nearExpiry);
  sim = simulated(nearExpiry);
  pkg({clock: sim.clock, builder: fromTemplate()});
  check({clock: simulated(nearExpiry).clock});
  ok('check-package: passes before the approval expires (control)');
  sim = simulated(nearExpiry);
  refuses(() => check({clock: sim.clock, builder: slowBuild(sim.state, 2 * MIN)}), /expired on/, 'check-package: an approval that expires during the rebuild fails');
  sim = simulated(nearExpiry);
  refuses(() => check({clock: sim.clock, builder: slowBuild(sim.state, 2 * 3600e3 + MIN)}), /not compared with GitHub in the last two hours|expired on/, 'check-package: a fetch that goes stale during the rebuild fails');
  // The clock is injectable and read at the decision points: the record carries the simulated time.
  const fixed = Date.now() - 5 * MIN;
  approveAt([approval()], fixed);
  assert.equal(pkg({clock: () => fixed, builder: fromTemplate()}).record.packagedAt, new Date(fixed).toISOString());
  ok('package: the record time comes from the injected clock');
  approve([approval()]);

  // ---- A valid package ------------------------------------------------------------------------------------------
  const {record, manifest} = pkg();
  ok('package: an approved, clean, freshly installed commit packages with a real vite build');
  assert.deepEqual(readdirSync(at(OUTPUT_DIR)).sort(), ['config.json', 'static']);
  assert.equal(readFileSync(at(OUTPUT_DIR + '/config.json'), 'utf8'), CONFIG_TEXT);
  assert.deepEqual(inventory(at(OUTPUT_DIR + '/static')), real.entries, 'static/ is the validated dist byte for byte');
  assert.deepEqual(manifest.files, real.entries);
  assert.ok(!existsSync(at('.vercel')), 'nothing is written to .vercel/ at the repository root');
  ok('package: Build Output API v3 layout (config.json and static/ only), static/ equal to the validated build');
  assert.equal(record.commit, head);
  assert.deepEqual(record.approval, approval());
  assert.equal(record.deleteBy, approval().expiresOn);
  assert.equal(record.deployment, null);
  assert.deepEqual(record.sweeps, []);
  assert.equal(record.acceptance, 'pending');
  assert.match(record.status, /not deployed/);
  assert.deepEqual(record.build.environment, ['PATH', 'HOME']);
  assert.ok(record.checks.includes('validate-provenance.mjs --release'));
  const recordText = readFileSync(at(recordPath(head)), 'utf8');
  assert.doesNotMatch(recordText, /vercel\.app|token|secret|password/i, 'the record holds no URL, token or secret');
  ok('record: commit, approval, inputs, checks, manifest hash, deleteBy = expiresOn, no deployment, no secrets');

  const modelFiles = readdirSync(at('public/models')).filter(name => name.endsWith('.bin') || name.endsWith('.bin.gz'));
  const a = record.accounting;
  assert.equal(a.modelDuplicatePaths, modelFiles.length, 'every model chunk is duplicated under the hash directory');
  assert.equal(a.files, real.entries.length + 1, 'config.json is counted');
  assert.equal(a.apparentBytes - a.uniqueBytes, a.duplicateBytes);
  assert.equal(a.modelDuplicateBytes, a.duplicateBytes, 'the only duplicates are the model paths');
  assert.equal(a.sourceMaps, 0);
  assert.ok(a.uniqueFits && a.uniqueBytes < UPLOAD_LIMIT_BYTES);
  console.log(`  measured: ${a.files} files, ${a.apparentBytes} bytes with duplicate paths, ${a.uniqueBytes} unique, ${a.modelDuplicatePaths} duplicated model paths (${a.modelDuplicateBytes} bytes), unique margin ${a.uniqueMarginBytes}`);
  ok('size: every duplicated model path accounted for; unique bytes fit; apparent total and margin recorded');

  // ---- check-package: integrity of what a later step would upload ------------------------------------------------
  check();
  ok('check-package: the fresh package matches its manifest, record, inputs and approval');
  checkPackage({root: clone, env});   // once with the real vite build: the rebuild reproduces the package byte for byte
  ok('check-package: a real vite rebuild of the commit reproduces every staged file (deterministic build)');
  const tamper = (label, change, undo, pattern) => { change(); refuses(check, pattern, 'check-package: ' + label + ' fails'); undo(); };
  const anyFile = real.entries.find(e => e.path.startsWith('assets/') && e.path.endsWith('.js')).path;
  const original = readFileSync(staged(anyFile));
  tamper('a changed staged file', () => { unlinkSync(staged(anyFile)); writeFileSync(staged(anyFile), Buffer.concat([original, Buffer.from(' ')])); },
    () => { unlinkSync(staged(anyFile)); writeFileSync(staged(anyFile), original); }, /changed file/);
  tamper('an added staged file', () => writeFileSync(staged('extra.html'), 'x'), () => unlinkSync(staged('extra.html')), /unexpected file extra\.html/);
  tamper('a removed staged file', () => unlinkSync(staged('ATTRIBUTION.md')), () => writeFileSync(staged('ATTRIBUTION.md'), readFileSync(join(template, 'ATTRIBUTION.md'))), /missing file ATTRIBUTION\.md/);
  tamper('a symlink in static/', () => symlinkSync('/etc/hostname', staged('link.txt')), () => unlinkSync(staged('link.txt')), /not a regular file/);
  const config = at(OUTPUT_DIR + '/config.json');
  tamper('a config.json with a rewrite or bypass', () => writeFileSync(config, CONFIG_TEXT.replace('"continue": true', '"continue": true, "dest": "/index.html"')), () => writeFileSync(config, CONFIG_TEXT), /config\.json differs/);
  tamper('a functions directory', () => { mkdirSync(at(OUTPUT_DIR + '/functions')); }, () => rmSync(at(OUTPUT_DIR + '/functions'), {recursive: true}), /must hold exactly config\.json and static/);
  check();   // every tamper case below was undone: the package is intact again
  const manifestText = readFileSync(at(MANIFEST), 'utf8');
  tamper('an edited manifest', () => writeFileSync(at(MANIFEST), manifestText.replace('"bytes": ', '"bytes":  ')), () => writeFileSync(at(MANIFEST), manifestText), /manifest is missing or changed/);
  tamper('a missing record', () => cpSync(at(recordPath(head)), join(work, 'record')) || unlinkSync(at(recordPath(head))), () => cpSync(join(work, 'record'), at(recordPath(head))), /candidate record .* is missing/);
  tamper('a record for another commit', () => writeFileSync(at(recordPath(head)), recordText.replace(`"commit": "${head}"`, `"commit": "${'c'.repeat(40)}"`)), () => writeFileSync(at(recordPath(head)), recordText), /another commit/);
  tamper('a record whose dependencies differ', () => writeFileSync(at(recordPath(head)), recordText.replace(record.lockfileSha256, '0'.repeat(64))), () => writeFileSync(at(recordPath(head)), recordText), /dependencies differ/);
  approve([approval({expiresOn: day(MAX_LIFETIME_DAYS - 1)})]);
  refuses(check, /stale approval/, 'check-package: an approval changed on main after packaging (stale approval) fails');
  approve([]);
  refuses(check, /no web-candidate approval/, 'check-package: an approval removed from main fails');
  approve([approval()]);
  check();
  approve([approval({approvedOn: day(-MAX_LIFETIME_DAYS), expiresOn: day(0)})]);
  refuses(check, /expired on/, 'check-package: an expired approval fails');
  approve([approval()]);
  refuses(() => check({clock: () => Date.now() + 2 * 3600e3 + 120e3}), /two hours/, 'check-package: a stale approval ref fails');
  writeFileSync(at('stray.txt'), 'x');
  refuses(check, /source tree is not clean/, 'check-package: a changed source tree fails');
  unlinkSync(at('stray.txt'));
  check();

  // ---- Joint modification: record, manifest and staged output edited together ---------------------------------
  // Each file below stays consistent with the others (hashes, sizes, accounting), so only independent re-derivation
  // from the commit and a fresh rebuild can catch it.
  const recordFile = at(recordPath(head));
  const sha = (algorithm, data) => createHash(algorithm).update(data).digest('hex');
  const rewriteFile = (path, data) => { rmSync(path, {force: true}); writeFileSync(path, data); };   // never write through a hard link
  const savedRecord = readFileSync(recordFile, 'utf8');
  const savedManifest = readFileSync(at(MANIFEST), 'utf8');
  const stagedOriginals = new Map();
  const forgeStaged = (path, transform) => {
    if (!stagedOriginals.has(path)) stagedOriginals.set(path, readFileSync(staged(path)));
    rewriteFile(staged(path), transform(readFileSync(staged(path))));
  };
  const resealManifest = mutate => {   // edit the manifest, then make the record agree with the new bytes
    const manifestJson = JSON.parse(readFileSync(at(MANIFEST), 'utf8'));
    mutate(manifestJson);
    writeFileSync(at(MANIFEST), JSON.stringify(manifestJson, null, 2) + '\n');
    const recordJson = JSON.parse(readFileSync(recordFile, 'utf8'));
    recordJson.output.manifestSha256 = sha('sha256', readFileSync(at(MANIFEST)));
    recordJson.output.swRelease = manifestJson.swRelease;
    recordJson.accounting = manifestJson.accounting;
    writeFileSync(recordFile, JSON.stringify(recordJson, null, 2) + '\n');
  };
  const refreshEntry = (manifestJson, path) => {
    const data = readFileSync(staged(path));
    Object.assign(manifestJson.files.find(entry => entry.path === path), {bytes: data.length, sha1: sha('sha1', data), sha256: sha('sha256', data)});
    manifestJson.accounting = accounting(manifestJson.files);
  };
  const undo = () => {
    for (const [path, data] of stagedOriginals) rewriteFile(staged(path), data);
    stagedOriginals.clear();
    writeFileSync(recordFile, savedRecord);
    writeFileSync(at(MANIFEST), savedManifest);
  };
  const cssPath = real.entries.find(entry => entry.path.endsWith('.css')).path;
  // (a) A changed chunk with a consistent manifest and record, but the worker's hashes untouched.
  forgeStaged(cssPath, data => Buffer.concat([data, Buffer.from('/* forged */')]));
  resealManifest(manifestJson => refreshEntry(manifestJson, cssPath));
  refuses(check, /does not match the hash in sw\.js/, 'check-package: a chunk, manifest and record edited together (worker hashes stale) fails');
  // (b) The same, with sw.js hashes and release id recomputed too: valid-looking, caught only by the fresh build.
  forgeStaged('sw.js', data => {
    const text = data.toString('utf8');
    const [first, ...rest] = text.split('\n');
    const release = JSON.parse(first.slice('const release = '.length, -1));
    release.hashes['/' + cssPath] = sha('sha256', readFileSync(staged(cssPath)));
    release.release = sha('sha256', rest.join('\n') + JSON.stringify(release.hashes)).slice(0, 24);
    return Buffer.from('const release = ' + JSON.stringify(release) + ';\n' + rest.join('\n'));
  });
  resealManifest(manifestJson => {
    refreshEntry(manifestJson, cssPath);
    refreshEntry(manifestJson, 'sw.js');
    manifestJson.swRelease = JSON.parse(readFileSync(staged('sw.js'), 'utf8').split('\n')[0].slice('const release = '.length, -1)).release;
  });
  refuses(check, /differs from a fresh build of this commit[\s\S]*\.css/, 'check-package: a fully consistent forgery (chunk, worker hashes, manifest, record, accounting) fails the fresh rebuild');
  undo();
  // (c) An extra file added to staging and listed in a consistent manifest.
  mkdirSync(staged('api'), {recursive: true});
  writeFileSync(staged('api/x.js'), 'export default 1;\n');
  resealManifest(manifestJson => {
    const data = readFileSync(staged('api/x.js'));
    manifestJson.files.push({path: 'api/x.js', bytes: data.length, sha1: sha('sha1', data), sha256: sha('sha256', data)});
    manifestJson.files.sort((a, b) => (a.path < b.path ? -1 : 1));
    manifestJson.accounting = accounting(manifestJson.files);
  });
  refuses(check, /unexpected file api\/x\.js/, 'check-package: an extra file listed in a consistent manifest fails');
  rmSync(staged('api'), {recursive: true});
  undo();
  // (d) A staged file removed and its manifest line removed.
  const noticePath = 'THIRD-PARTY-NOTICES.txt';
  const noticeBytes = readFileSync(staged(noticePath));
  rmSync(staged(noticePath));
  resealManifest(manifestJson => { manifestJson.files = manifestJson.files.filter(entry => entry.path !== noticePath); manifestJson.accounting = accounting(manifestJson.files); });
  refuses(check, /required file THIRD-PARTY-NOTICES\.txt is missing/, 'check-package: a required licence file removed from staging and the manifest fails');
  writeFileSync(staged(noticePath), noticeBytes);
  undo();
  // (e) Record-only forgeries (the manifest and staged tree are fine, the record is edited alone or with its hash).
  const forgeRecord = (label, mutate, pattern) => {
    const recordJson = JSON.parse(savedRecord);
    mutate(recordJson);
    writeFileSync(recordFile, JSON.stringify(recordJson, null, 2) + '\n');
    refuses(check, pattern, 'check-package: a forged record fails: ' + label);
    undo();
  };
  forgeRecord('a later deleteBy', r => { r.deleteBy = day(MAX_LIFETIME_DAYS + 5); }, /deleteBy differs from the approval expiry/);
  forgeRecord('a longer approval lifetime', r => { r.approval.expiresOn = day(MAX_LIFETIME_DAYS + 5); }, /stale approval/);
  forgeRecord('hidden size accounting', r => { r.accounting.uniqueBytes = 1; }, /size accounting differs/);
  forgeRecord('a packagedAt in the future', r => { r.packagedAt = new Date(Date.now() + 3600e3).toISOString(); }, /packaged in the future/);
  forgeRecord('a packagedAt before the approval', r => { r.packagedAt = new Date(Date.parse(day(-1) + 'T00:00:00Z')).toISOString(); }, /outside the approval lifetime/);
  forgeRecord('a malformed packagedAt', r => { r.packagedAt = 'yesterday'; }, /no valid packagedAt/);
  forgeRecord('a changed status', r => { r.status = 'deployed'; }, /status is not "packaged; not deployed"/);
  forgeRecord('a deployment entry', r => { r.deployment = {id: 'dpl_x'}; }, /shows a deployment or acceptance/);
  forgeRecord('an accepted package', r => { r.acceptance = 'accepted'; }, /shows a deployment or acceptance/);
  forgeRecord('another build environment', r => { r.build.environment = ['PATH', 'HOME', 'VITE_ATLAS_URL']; }, /another environment/);
  forgeRecord('fewer checks', r => { r.checks = []; }, /lists other checks/);
  forgeRecord('an extra key', r => { r.extra = 1; }, /must have exactly/);
  forgeRecord('another output location', r => { r.output.dir = '.vercel/output'; }, /another output location/);
  forgeRecord('weaker headers', r => { r.output.headers = {}; }, /another output location or headers/);
  forgeRecord('swapped dependency digests', r => { r.modules.sha256 = '1'.repeat(64); }, /dependencies differ/);
  forgeRecord('a non-list sweeps field', r => { r.sweeps = 'none'; }, /sweeps must be a list/);
  // (f) Manifest-only forgeries with the record's hash updated to match.
  const forgeManifest = (label, mutate, pattern) => {
    resealManifest(mutate);
    refuses(check, pattern, 'check-package: a forged manifest fails: ' + label);
    undo();
  };
  forgeManifest('a malformed hash', manifestJson => { manifestJson.files[0].sha256 = 'zz'; }, /malformed size or hash/);
  forgeManifest('files out of order', manifestJson => { manifestJson.files.reverse(); }, /out of order/);
  forgeManifest('a repeated file', manifestJson => { manifestJson.files.push({...manifestJson.files[0]}); }, /repeated or out of order/);
  forgeManifest('a path with dot segments', manifestJson => { manifestJson.files[0].path = '../index.html'; }, /malformed, repeated or out of order/);
  forgeManifest('an extra key', manifestJson => { manifestJson.debug = true; }, /must have exactly/);
  forgeManifest('another commit', manifestJson => { manifestJson.commit = 'd'.repeat(40); }, /another commit/);
  forgeManifest('another config', manifestJson => { manifestJson.config.sha256 = '2'.repeat(64); }, /fixed header-only configuration/);
  forgeManifest('hidden accounting', manifestJson => { manifestJson.accounting.uniqueBytes = 1; }, /size accounting differs/);
  forgeManifest('no files', manifestJson => { manifestJson.files = []; }, /lists no files/);
  check();

  // A failed re-package removes the previous staging (nothing stale is left to upload).
  refuses(() => pkg({builder: fromTemplate(dist => writeFileSync(join(dist, 'debug.txt'), 'x'))}), /unexpected file/, 'package: a failed re-package fails');
  noPackage('failed re-package');
  refuses(check, /candidate record .* is missing/, 'check-package: after a failed re-package nothing passes (staging and record are removed)');

  // ---- shape: sentinel and upload-size rehearsal ----------------------------------------------------------------
  approve([]);
  const sentinel = shapeCopy({root: clone, env});
  ok('shape: runs without an approval (no application content)');
  const shapeFiles = inventory(at(SENTINEL_OUTPUT_DIR + '/static'));
  const shaped = shapeFiles.filter(e => !sentinel.extraPaths.includes(e.path));
  assert.deepEqual(layout(shaped), layout(real.entries), 'same paths, sizes and duplicate pattern');
  assert.equal(sentinel.shapeAccounting.uniqueBytes - sentinel.realAccounting.uniqueBytes, shapeFiles.filter(e => sentinel.extraPaths.includes(e.path)).reduce((s, e) => s + e.bytes, 0));
  assert.equal(sentinel.shapeAccounting.modelDuplicatePaths, sentinel.realAccounting.modelDuplicatePaths);
  ok('shape: same paths, sizes and duplicate pattern as the real output; size differs only by the sentinel files');
  const realHashes = new Set(real.entries.map(e => e.sha256));
  assert.ok(shaped.every(e => e.bytes === 0 || !realHashes.has(e.sha256)), 'no real file content');
  const bigReal = real.entries.filter(e => e.bytes >= 4096);
  for (const e of bigReal.slice(0, 20)) {
    const slice = readFileSync(join(template, e.path)).subarray(e.bytes >> 1, (e.bytes >> 1) + 48);
    assert.ok(!readFileSync(at(SENTINEL_OUTPUT_DIR + '/static/' + e.path)).includes(slice), 'no real bytes in ' + e.path);
  }
  for (const path of ['index.html', 'sw.js', 'manifest.webmanifest', ...sentinel.extraPaths])
    assert.ok(readFileSync(at(SENTINEL_OUTPUT_DIR + '/static/' + path)).includes(sentinel.nonce), 'nonce in ' + path);
  assert.equal(readFileSync(at(SENTINEL_OUTPUT_DIR + '/config.json'), 'utf8'), CONFIG_TEXT);
  assert.ok(!existsSync(at('dist')), 'the real build is removed after measuring its shape');
  assert.ok(existsSync(at(SENTINEL_RECORD)));
  ok('shape: random bytes only, nonce in the entry page, worker, manifest and the extra sentinel paths, same header config');
  writeFileSync(at('stray.txt'), 'x');
  refuses(() => shapeCopy({root: clone, env}), /source tree is not clean/, 'shape: a changed source tree fails');
  unlinkSync(at('stray.txt'));

  // The candidate record notes whether the rehearsed layout matches the packaged one.
  approve([approval()]);
  const second = pkg({builder: fromTemplate()});
  assert.deepEqual(second.record.shapeRehearsal, {sentinelCommit: head, sameLayout: true});
  ok('package: the record confirms that the shape rehearsal measured the same layout');

  // Neither the web candidate package nor its approval authorizes a public build.
  for (const command of ['build:vercel', 'build:release']) {
    const run = spawnSync('npm', ['run', '--silent', command], {cwd: clone, encoding: 'utf8', env: {...env, VERCEL_ENV: 'production'}});
    assert.notEqual(run.status, 0, command + ' must stay blocked');
    assert.match(run.stdout + run.stderr, /Public release is not authorized/, command);
  }
  ok('public builds (build:vercel, build:release) stay blocked with an approved, packaged web candidate');

  console.log(`Web candidate packaging checks passed (${cases.length}):\n  ` + cases.join('\n  '));
} finally {
  rmSync(work, {recursive: true, force: true});
}
