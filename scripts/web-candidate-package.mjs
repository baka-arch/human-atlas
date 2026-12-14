// Private web candidate packaging, step W2 (docs/release/WEB-CANDIDATE-DESIGN.md sections 6, 7, 9 and 14;
// RELEASE.md section 2a). Run through scripts/web-candidate.mjs, never directly:
//
//   package         verify (W1: exact commit, clean tree, fresh install, current approval) -> strict provenance ->
//                   fresh vite build -> output validation -> Build Output API v3 directory in
//                   .web-candidate/package/.vercel/output -> manifest and candidate record
//   check-package   re-check the staged output, manifest, record, approval and inputs before any later step (W3)
//   shape           sentinel and upload-size rehearsal: the same paths, sizes and duplicate pattern filled with
//                   random bytes and a nonce, no application content and no approval needed
//   sweep, sweep-sentinel <https origin>...   unauthenticated access sweep (scripts/web-candidate-sweep.mjs)
//
// Nothing here contacts Vercel's API, reads a token, deploys, promotes or deletes anything: deployment, preflight,
// postflight and deletion are steps W3 and W4. The staged output lives inside the gate's own state directory so the
// repository root never holds a .vercel/ directory (the clean-checkout rule of W1 is unchanged); a later deploy step
// passes that directory to the CLI. The public build path (build:release, build:vercel) is neither used nor changed.
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes as cryptoRandomBytes} from 'node:crypto';
import {copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {MAX_LIFETIME_DAYS, STATE, WebCandidateError, checkInputs, repositoryRoot, verify} from './web-candidate.mjs';
import {formatFindings, parseOrigins, sweep} from './web-candidate-sweep.mjs';

const fail = message => { throw new WebCandidateError(message); };
const sha = (algorithm, data) => createHash(algorithm).update(data).digest('hex');

export const PACKAGE_DIR = STATE + '/package';
export const OUTPUT_DIR = PACKAGE_DIR + '/.vercel/output';
export const MANIFEST = PACKAGE_DIR + '/manifest.json';
export const SENTINEL_DIR = STATE + '/sentinel';
export const SENTINEL_OUTPUT_DIR = SENTINEL_DIR + '/.vercel/output';
export const SENTINEL_RECORD = STATE + '/sentinel.json';
export const SWEEPS_DIR = STATE + '/sweeps';
export const recordPath = commit => `${STATE}/web-candidate-${commit.slice(0, 12)}.record.json`;

// Hobby CLI upload limits (design section 3). How Vercel counts duplicated paths is undocumented (section 14), so
// the unique bytes must fit and the apparent total is reported for the sentinel rehearsal to settle.
export const UPLOAD_LIMIT_BYTES = 100_000_000;
export const FILE_LIMIT = 15_000;
export const SIZE_MARGIN_BYTES = 5_000_000;

// Build Output API v3: static files unchanged, and only these two response headers added (design section 6).
export const HEADERS = {'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer'};
export const CONFIG_TEXT = JSON.stringify({version: 3, routes: [{src: '/(.*)', headers: HEADERS, continue: true}, {handle: 'filesystem'}]}, null, 2) + '\n';

// Every file a release build may contain, besides the tracked public/ files: the entry page, the generated service
// worker, hashed Vite chunks and the content-addressed model directory. Anything else is unexpected.
const ASSET = /^assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{5,}\.(js|css)$/;
const MODEL_DIR = /^models\/([0-9a-f]{20})\//;
const SAFE_PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
const REQUIRED = ['index.html', 'sw.js', 'manifest.webmanifest', 'LICENSE.txt', 'THIRD-PARTY-NOTICES.txt', 'ATTRIBUTION.md',
  'ICON-LICENSE.txt', 'fonts/Inter-LICENSE.txt', 'fonts/InterVariable-latin.woff2', 'models/atlas.json'];
const TEXT = /\.(html|js|css|json|webmanifest|txt|md|svg)$/;
// The candidate is built without the pilot sign-in (no ATLAS_* settings, checked by W1); its configuration must
// not appear in the bundle either, and nothing secret may ship (design section 4).
const FORBIDDEN_CONTENT = [
  [/sourceMappingURL=/, 'a source map reference'],
  [/[a-z0-9]+\.supabase\.co\b/, 'a Supabase project URL (pilot sign-in configuration)'],
  [/\bsb_(publishable|secret)_[A-Za-z0-9_-]+/, 'a Supabase key (pilot sign-in configuration)'],
  [/__ATLAS_PILOT__/, 'an unresolved pilot sign-in define'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\./, 'a JSON Web Token'],
  [/x-vercel-protection-bypass|x-vercel-set-bypass-cookie|_vercel_share|VERCEL_AUTOMATION_BYPASS_SECRET|VERCEL_OIDC_TOKEN|x-vercel-trusted-oidc/i, 'a Vercel bypass or OIDC value'],
  [/\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})/, 'a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\b(sk_live_[A-Za-z0-9]{10,}|sk-(proj|ant|live)-[A-Za-z0-9_-]{10,}|vercel_blob_rw_[A-Za-z0-9_]+)/, 'an API secret'],
];

// ---- Inventory --------------------------------------------------------------------------------------------------

// Every regular file under dir, sorted by path, with size and hashes. Anything that is not a regular file or a
// directory (symlink, socket, device) fails: a link could point outside the output.
export function inventory(dir) {
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) fail(`${dir} is missing or not a directory`);
  const entries = [];
  const walk = relative => {
    for (const name of readdirSync(join(dir, relative)).sort()) {
      const path = relative ? relative + '/' + name : name;
      const stat = lstatSync(join(dir, path));
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) {
        const data = readFileSync(join(dir, path));
        entries.push({path, bytes: data.length, sha1: sha('sha1', data), sha256: sha('sha256', data)});
      } else fail(`${path} in the output is not a regular file (symlinks and special files are refused)`);
    }
  };
  walk('');
  return entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// Size accounting (design section 14): Vercel's client uploads each SHA-1 once and lists every path, so the
// transferred size is the unique bytes; whether the 100 MB limit counts every path is not documented.
export function accounting(entries, {config = Buffer.from(CONFIG_TEXT), limit = UPLOAD_LIMIT_BYTES, fileLimit = FILE_LIMIT} = {}) {
  const all = [...entries, {path: 'config.json', bytes: config.length, sha1: sha('sha1', config)}];
  const unique = new Map();
  for (const entry of all) if (!unique.has(entry.sha1)) unique.set(entry.sha1, entry.bytes);
  const byHash = new Map();
  for (const entry of entries) byHash.set(entry.sha1, [...(byHash.get(entry.sha1) || []), entry.path]);
  const duplicates = [...byHash.values()].filter(paths => paths.length > 1);
  const modelDuplicates = entries.filter(entry => MODEL_DIR.test(entry.path) && byHash.get(entry.sha1).some(path => path !== entry.path && !MODEL_DIR.test(path)));
  const apparentBytes = all.reduce((sum, entry) => sum + entry.bytes, 0);
  const uniqueBytes = [...unique.values()].reduce((sum, bytes) => sum + bytes, 0);
  return {
    files: all.length, apparentBytes, uniqueFiles: unique.size, uniqueBytes,
    duplicateGroups: duplicates.length, duplicatePaths: duplicates.reduce((sum, paths) => sum + paths.length - 1, 0),
    duplicateBytes: apparentBytes - uniqueBytes,
    modelDuplicatePaths: modelDuplicates.length, modelDuplicateBytes: modelDuplicates.reduce((sum, entry) => sum + entry.bytes, 0),
    sourceMaps: entries.filter(entry => entry.path.endsWith('.map')).length,
    limitBytes: limit, fileLimit, uniqueMarginBytes: limit - uniqueBytes, apparentMarginBytes: limit - apparentBytes,
    uniqueFits: uniqueBytes <= limit, apparentFits: apparentBytes <= limit, marginBelow5MB: limit - uniqueBytes < SIZE_MARGIN_BYTES,
    countingRule: 'unknown: Vercel does not document whether duplicate paths count; settle it with the shape copy (design section 7, step 4)',
  };
}

export function checkSize(account) {
  if (account.files > account.fileLimit) fail(`the output has ${account.files} files; the Hobby CLI limit is ${account.fileLimit}`);
  if (!account.uniqueFits) fail(`the output's unique bytes (${account.uniqueBytes}) exceed the ${account.limitBytes}-byte upload limit even with deduplication`);
  return account;
}

// ---- Output validation ------------------------------------------------------------------------------------------

const git = (root, args) => {
  const result = spawnSync('git', args, {cwd: root, encoding: 'utf8', maxBuffer: 64 << 20});
  if (result.status !== 0) fail('git ' + args[0] + ' failed while validating the output');
  return result.stdout;
};

function parseWorker(text) {
  const [first, ...rest] = text.split('\n');
  if (!first.startsWith('const release = ') || !first.endsWith(';')) fail('sw.js does not start with the generated release manifest');
  let release;
  try { release = JSON.parse(first.slice('const release = '.length, -1)); } catch { fail('sw.js release manifest is not valid JSON'); }
  if (!release || typeof release !== 'object' || Object.keys(release).sort().join(',') !== 'assets,compressed,hashes,raw,release,shell')
    fail('sw.js release manifest must have exactly release, shell, assets, raw, compressed and hashes');
  for (const key of ['shell', 'assets', 'raw', 'compressed'])
    if (!Array.isArray(release[key]) || release[key].some(url => typeof url !== 'string' || !url.startsWith('/'))) fail(`sw.js ${key} must be a list of root paths`);
  if (!release.hashes || typeof release.hashes !== 'object' || Array.isArray(release.hashes)) fail('sw.js hashes must be an object');
  if (typeof release.release !== 'string' || !/^[0-9a-f]{24}$/.test(release.release)) fail('sw.js release id is malformed');
  return {release, template: rest.join('\n')};
}

// Validates a release output directory (dist, or the staged static directory) against the checked-out commit.
// Returns the inventory. Fails closed on anything unexpected; the error names the first problems found.
export function validateOutput(dir, root) {
  const entries = inventory(dir);
  const byPath = new Map(entries.map(entry => [entry.path, entry]));
  const read = path => readFileSync(join(dir, path));
  const problems = [];
  const problem = text => problems.push(text);

  for (const {path} of entries) {
    if (!SAFE_PATH.test(path) || path.split('/').some(part => part.startsWith('.'))) problem(`unexpected path ${JSON.stringify(path)} (hidden or unusual name)`);
    if (path.endsWith('.map')) problem(`source map ${path} (the candidate ships no source maps)`);
  }
  for (const path of REQUIRED) if (!byPath.has(path)) problem(`required file ${path} is missing`);
  if (problems.length) fail('the build output is malformed:\n' + problems.slice(0, 12).map(text => '  ' + text).join('\n'));

  // Public files ship unchanged; the upstream MIT notice ships verbatim (AGENTS.md, licence notices).
  const publicFiles = git(root, ['ls-files', '-z', '--', 'public']).split('\0').filter(Boolean).map(path => path.slice('public/'.length));
  const expected = new Set(['index.html', 'sw.js', ...publicFiles]);
  for (const path of publicFiles) {
    const shipped = byPath.get(path);
    if (!shipped) problem(`public file ${path} is missing from the output`);
    else if (shipped.sha256 !== sha('sha256', readFileSync(join(root, 'public', path)))) problem(`${path} differs from public/${path}`);
  }
  if (byPath.has('LICENSE.txt') && !read('LICENSE.txt').equals(readFileSync(join(root, 'LICENSE')))) problem('LICENSE.txt is not the upstream LICENSE verbatim');

  // The generated service worker: its template, its release id and every hash it lists must match the output.
  const {release, template} = parseWorker(read('sw.js').toString('utf8'));
  if (template !== readFileSync(join(root, 'build/worker.js'), 'utf8')) problem('sw.js body differs from build/worker.js');
  if (release.release !== sha('sha256', template + JSON.stringify(release.hashes)).slice(0, 24)) problem('sw.js release id does not match its hashes');
  const listed = [...release.shell, ...release.assets, ...release.raw, ...release.compressed];
  if (Object.keys(release.hashes).sort().join('\n') !== [...new Set(listed)].sort().join('\n')) problem('sw.js hashes do not list exactly its shell, assets and models');
  for (const [url, hash] of Object.entries(release.hashes)) {
    const entry = byPath.get(url === '/' ? 'index.html' : url.slice(1));
    if (!entry) problem(`sw.js lists ${url}, which is not in the output`);
    else if (entry.sha256 !== hash) problem(`${url} does not match the hash in sw.js (output changed after the build)`);
  }

  // Hashed chunks: exactly the assets the service worker lists, all of them referenced from index.html or chunks.
  const assets = entries.filter(entry => entry.path.startsWith('assets/')).map(entry => entry.path);
  for (const path of assets) if (!ASSET.test(path)) problem(`unexpected file in assets/: ${path}`);
  if (assets.slice().sort().join('\n') !== release.assets.map(url => url.slice(1)).sort().join('\n')) problem('assets/ does not hold exactly the chunks listed in sw.js');
  assets.forEach(path => expected.add(path));
  const html = read('index.html').toString('utf8');
  for (const [, url] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g))
    if (!byPath.has(url.slice(1))) problem(`index.html references ${url}, which is not in the output`);

  // Content-addressed model directory: one directory, named from the public models, holding the same chunks.
  const modelDirs = [...new Set(entries.map(entry => entry.path.match(MODEL_DIR)?.[1]).filter(Boolean))];
  const modelNames = readdirSync(join(root, 'public/models')).sort();
  const modelHash = sha('sha256', modelNames.map(name => sha('sha256', readFileSync(join(root, 'public/models', name)))).join('')).slice(0, 20);
  if (modelDirs.length !== 1 || modelDirs[0] !== modelHash) problem(`expected exactly one model directory models/${modelHash}/, found ${modelDirs.map(name => 'models/' + name + '/').join(', ') || 'none'}`);
  const modelDir = 'models/' + modelHash;
  const modelFiles = [...release.raw, ...release.compressed].map(url => url.slice(1));
  for (const path of modelFiles) {
    if (!path.startsWith(modelDir + '/')) problem(`sw.js model ${path} is outside ${modelDir}/`);
    const original = byPath.get('models/' + path.slice(modelDir.length + 1));
    if (!original || byPath.get(path)?.sha256 !== original.sha256) problem(`${path} differs from its public model chunk`);
    expected.add(path);
  }
  expected.add(modelDir + '/atlas.json');
  if (byPath.has(modelDir + '/atlas.json')) {
    try {
      const catalogue = JSON.parse(read('models/atlas.json').toString('utf8'));
      for (const chunk of catalogue.chunks) for (const key of ['url', 'gzip']) if (chunk[key]) chunk[key] = chunk[key].replace('/models', '/' + modelDir);
      if (JSON.stringify(catalogue) !== read(modelDir + '/atlas.json').toString('utf8')) problem(`${modelDir}/atlas.json is not the public catalogue with its chunk URLs moved`);
    } catch (error) { if (error instanceof WebCandidateError) throw error; problem(`${modelDir}/atlas.json or models/atlas.json is not valid JSON`); }
  }

  for (const {path} of entries) if (!expected.has(path)) problem(`unexpected file ${path}`);
  for (const {path} of entries) {
    if (!TEXT.test(path)) continue;
    const text = read(path).toString('utf8');
    for (const [pattern, what] of FORBIDDEN_CONTENT) if (pattern.test(text)) problem(`${path} contains ${what}`);
  }
  if (problems.length) fail('the build output is malformed:\n' + problems.slice(0, 12).map(text => '  ' + text).join('\n') + (problems.length > 12 ? `\n  … ${problems.length - 12} more` : ''));
  return {entries, swRelease: release.release, shell: release.shell, modelDir};
}

// ---- Build ------------------------------------------------------------------------------------------------------

// Only PATH and HOME reach the build and the validators: no ATLAS_*, VITE_*, NODE_OPTIONS, proxy or Vercel value.
const cleanEnv = env => ({PATH: env.PATH || '/usr/bin:/bin', HOME: env.HOME || '/nonexistent'});
const runNode = (root, env, args, what) => {
  const result = spawnSync(process.execPath, args, {cwd: root, env: cleanEnv(env), encoding: 'utf8', maxBuffer: 64 << 20});
  if (result.status !== 0) fail(`${what} failed:\n` + ((result.stderr || '') + (result.stdout || '')).trim().split('\n').slice(-8).map(line => '  ' + line).join('\n'));
  return result.stdout;
};
export function viteBuild(root, env) {
  runNode(root, env, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], 'vite build');
}
export const VALIDATORS = [['scripts/validate-release-models.mjs'], ['scripts/validate-content-sources.mjs', '--built'], ['scripts/validate-licenses.mjs', '--built']];

// A fresh build of exactly the verified inputs, validated, with the inputs re-checked afterwards.
function buildAndValidate(root, env, builder, before) {
  rmSync(join(root, 'dist'), {recursive: true, force: true});
  builder(root, env);
  if (!existsSync(join(root, 'dist/index.html'))) fail('the build produced no dist/index.html');
  const output = validateOutput(join(root, 'dist'), root);
  for (const args of VALIDATORS) runNode(root, env, args, args.join(' '));
  const after = checkInputs(root, env);
  if (after.head !== before.head || after.installed.modules.sha256 !== before.modules.sha256) fail('HEAD or node_modules changed during the build');
  return output;
}

// Copies the validated files, keeping one inode per content hash (as dist does), then proves the copy is exact.
function stage(fromDir, outputDir, entries) {
  rmSync(dirname(dirname(outputDir)), {recursive: true, force: true});
  const staticDir = join(outputDir, 'static');
  const first = new Map();
  for (const entry of entries) {
    const target = join(staticDir, entry.path);
    mkdirSync(dirname(target), {recursive: true});
    if (first.has(entry.sha256)) linkSync(first.get(entry.sha256), target);
    else { copyFileSync(join(fromDir, entry.path), target); first.set(entry.sha256, target); }
  }
  writeFileSync(join(outputDir, 'config.json'), CONFIG_TEXT);
  if (JSON.stringify(inventory(staticDir)) !== JSON.stringify(entries)) fail('the staged output differs from the validated build');
}

const writeJson = (path, data) => { mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, JSON.stringify(data, null, 2) + '\n'); };
const readJson = (path, what) => {
  if (!existsSync(path)) fail(`${what} is missing`);
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { fail(`${what} is not valid JSON`); }
};
const sameApproval = (a, b) => JSON.stringify(a, Object.keys(a || {}).sort()) === JSON.stringify(b, Object.keys(b || {}).sort());

// ---- package ----------------------------------------------------------------------------------------------------

export function packageCandidate({root = repositoryRoot(), env = process.env, now = Date.now(), builder = viteBuild} = {}) {
  // Nothing is built, staged or recorded unless the exact commit is approved now (W1 verify, fail closed).
  rmSync(join(root, PACKAGE_DIR), {recursive: true, force: true});
  const approved = verify({root, env, now});
  runNode(root, env, ['scripts/validate-provenance.mjs', '--release'], 'strict content provenance (validate-provenance.mjs --release)');
  const output = buildAndValidate(root, env, builder, approved);
  const account = checkSize(accounting(output.entries));
  const again = verify({root, env, now});
  if (again.head !== approved.head || !sameApproval(again.approval, approved.approval)) fail('the approval changed while packaging; run fetch and package again');

  stage(join(root, 'dist'), join(root, OUTPUT_DIR), output.entries);
  const manifest = {schema: 'atlas-web-candidate-manifest/1', commit: approved.head, outputDir: OUTPUT_DIR, config: {path: 'config.json', bytes: Buffer.byteLength(CONFIG_TEXT), sha256: sha('sha256', CONFIG_TEXT)},
    swRelease: output.swRelease, modelDir: output.modelDir, shell: output.shell, files: output.entries, accounting: account};
  writeJson(join(root, MANIFEST), manifest);
  const manifestSha256 = sha('sha256', readFileSync(join(root, MANIFEST)));

  // The shape rehearsal (if run in this clone) must have measured the same layout.
  let shape = null;
  if (existsSync(join(root, SENTINEL_RECORD))) {
    const sentinel = readJson(join(root, SENTINEL_RECORD), 'the sentinel record');
    shape = {sentinelCommit: sentinel.commit, sameLayout: sentinel.commit === approved.head && JSON.stringify(sentinel.realLayout) === JSON.stringify(layout(output.entries))};
  }
  const vite = JSON.parse(readFileSync(join(root, 'node_modules/vite/package.json'), 'utf8')).version;
  const record = {
    schema: 'atlas-web-candidate-record/1', status: 'packaged; not deployed (W3 and W4 pending); not a web release',
    commit: approved.head, approvalCommit: approved.approvalCommit, approval: approved.approval,
    lockfileSha256: approved.lockfileSha256, modules: approved.modules,
    checks: ['web-candidate verify (before and after the build)', 'validate-provenance.mjs --release', 'output validation (scripts/web-candidate-package.mjs)', ...VALIDATORS.map(args => args.join(' '))],
    build: {node: process.version, vite, environment: Object.keys(cleanEnv(env))},
    output: {dir: OUTPUT_DIR, manifest: MANIFEST, manifestSha256, configSha256: manifest.config.sha256, headers: HEADERS, swRelease: output.swRelease, modelDir: output.modelDir},
    accounting: account, shapeRehearsal: shape,
    packagedAt: new Date(now).toISOString(),
    deleteBy: approved.approval.expiresOn, deleteByRule: `earlier of acceptance and expiresOn (at most ${MAX_LIFETIME_DAYS} days); expiry is not revocation (design section 11)`,
    deployment: null, sweeps: [], acceptance: 'pending',
  };
  writeJson(join(root, recordPath(approved.head)), record);
  return {record, manifest};
}

// ---- check-package ----------------------------------------------------------------------------------------------

// Re-checks everything a later deploy relies on: still approved now, same inputs, same approval entry, and the
// staged directory holding exactly the manifest's bytes and the fixed config.
export function checkPackage({root = repositoryRoot(), env = process.env, now = Date.now()} = {}) {
  const approved = verify({root, env, now});
  const record = readJson(join(root, recordPath(approved.head)), `the candidate record for ${approved.head.slice(0, 12)} (run package first)`);
  if (record.schema !== 'atlas-web-candidate-record/1' || record.commit !== approved.head) fail('the candidate record is for another commit or malformed');
  if (!sameApproval(record.approval, approved.approval)) fail('the approval on main differs from the one this package was built under (stale approval); package again');
  if (record.lockfileSha256 !== approved.lockfileSha256 || record.modules?.sha256 !== approved.modules.sha256) fail('the dependencies differ from those the package was built with');
  if (!existsSync(join(root, MANIFEST)) || sha('sha256', readFileSync(join(root, MANIFEST))) !== record.output?.manifestSha256) fail('the package manifest is missing or changed after packaging');
  const manifest = readJson(join(root, MANIFEST), 'the package manifest');
  if (manifest.commit !== approved.head) fail('the package manifest is for another commit');
  return {record, manifest, ...checkStaged(root, OUTPUT_DIR, manifest.files)};
}

function checkStaged(root, outputDir, files) {
  const output = join(root, outputDir);
  if (!existsSync(output) || !lstatSync(output).isDirectory()) fail(`${outputDir} is missing`);
  const top = readdirSync(output).sort();
  if (top.join(',') !== 'config.json,static') fail(`${outputDir} must hold exactly config.json and static/ (found ${top.join(', ')}); functions, overrides or other files are refused`);
  for (const name of top) if (lstatSync(join(output, name)).isSymbolicLink()) fail(`${outputDir}/${name} is a symlink`);
  if (readFileSync(join(output, 'config.json'), 'utf8') !== CONFIG_TEXT) fail('config.json differs from the fixed header-only configuration');
  const found = inventory(join(output, 'static'));
  const want = new Map(files.map(entry => [entry.path, entry]));
  const problems = [];
  for (const entry of found) {
    const expected = want.get(entry.path);
    if (!expected) problems.push('unexpected file ' + entry.path);
    else if (expected.sha256 !== entry.sha256 || expected.sha1 !== entry.sha1 || expected.bytes !== entry.bytes) problems.push('changed file ' + entry.path);
    want.delete(entry.path);
  }
  for (const path of want.keys()) problems.push('missing file ' + path);
  if (problems.length) fail(`${outputDir} differs from the manifest:\n` + problems.slice(0, 10).map(text => '  ' + text).join('\n'));
  return {files: found.length};
}

// ---- shape (sentinel and upload-size rehearsal) -------------------------------------------------------------------

const SENTINEL_EXTRA = ['x.map', 'assets/x.js', 'models/x.bin', 'models/x.bin.gz'];
// Paths, sizes and which paths share content: everything the shape copy keeps from the real output.
export function layout(entries) {
  const group = new Map();
  return entries.map(entry => {
    if (!group.has(entry.sha1)) group.set(entry.sha1, group.size);
    return [entry.path, entry.bytes, group.get(entry.sha1)];
  });
}

// No approval is needed: nothing of the application's content leaves the build; only its layout does.
export function shapeCopy({root = repositoryRoot(), env = process.env, builder = viteBuild, randomBytes = cryptoRandomBytes, now = Date.now()} = {}) {
  rmSync(join(root, SENTINEL_DIR), {recursive: true, force: true});
  const inputs = checkInputs(root, env);
  const output = buildAndValidate(root, env, builder, {head: inputs.head, modules: inputs.installed.modules});
  const real = layout(output.entries);
  // The real bytes are not kept next to the sentinel.
  rmSync(join(root, 'dist'), {recursive: true, force: true});

  const nonce = randomBytes(32).toString('hex');
  const marker = Buffer.from(`atlas-sentinel-${nonce}\n`);
  const staticDir = join(root, SENTINEL_OUTPUT_DIR, 'static');
  const groups = new Map();
  for (const [path, bytes, group] of real) {
    const target = join(staticDir, path);
    mkdirSync(dirname(target), {recursive: true});
    if (groups.has(group)) { linkSync(groups.get(group), target); continue; }
    // Random bytes of the same size; the nonce leads every file long enough to hold it and stay unique.
    const data = randomBytes(bytes);
    if (bytes >= marker.length + 16) marker.copy(data, 0);
    writeFileSync(target, data);
    groups.set(group, target);
  }
  for (const path of SENTINEL_EXTRA) {
    mkdirSync(dirname(join(staticDir, path)), {recursive: true});
    writeFileSync(join(staticDir, path), Buffer.concat([marker, randomBytes(64)]));
  }
  writeFileSync(join(root, SENTINEL_OUTPUT_DIR, 'config.json'), CONFIG_TEXT);
  const files = inventory(staticDir);
  const shaped = files.filter(entry => !SENTINEL_EXTRA.includes(entry.path));
  if (JSON.stringify(layout(shaped)) !== JSON.stringify(real)) fail('the shape copy does not reproduce the output layout');
  const realHashes = new Set(output.entries.map(entry => entry.sha256));
  if (shaped.some(entry => entry.bytes > 0 && realHashes.has(entry.sha256))) fail('the shape copy contains real content');
  const record = {schema: 'atlas-web-candidate-sentinel/1', commit: inputs.head, createdAt: new Date(now).toISOString(), nonce,
    outputDir: SENTINEL_OUTPUT_DIR, extraPaths: SENTINEL_EXTRA, files, realLayout: real,
    realAccounting: accounting(output.entries), shapeAccounting: accounting(files)};
  writeJson(join(root, SENTINEL_RECORD), record);
  return record;
}

// ---- sweep ------------------------------------------------------------------------------------------------------

async function runSweep(root, kind, origins) {
  let files, dir, nonce = null, swShell = [], record = null;
  if (kind === 'sentinel') {
    const sentinel = readJson(join(root, SENTINEL_RECORD), 'the sentinel record (run shape first)');
    checkStaged(root, SENTINEL_OUTPUT_DIR, sentinel.files);
    ({files, nonce} = sentinel);
    dir = join(root, SENTINEL_OUTPUT_DIR, 'static');
  } else {
    // A sweep is always allowed (also after expiry or deletion); it needs only the recorded, unchanged package.
    const manifest = readJson(join(root, MANIFEST), 'the package manifest (run package first)');
    const path = join(root, recordPath(manifest.commit || ''));
    record = readJson(path, 'the candidate record');
    if (sha('sha256', readFileSync(join(root, MANIFEST))) !== record.output?.manifestSha256) fail('the package manifest changed after packaging');
    checkStaged(root, OUTPUT_DIR, manifest.files);
    ({files, shell: swShell} = manifest);
    dir = join(root, OUTPUT_DIR, 'static');
  }
  const result = await sweep({origins, files, dir, nonce, swShell});
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeJson(join(root, SWEEPS_DIR, `${kind}-${stamp}.json`), result);
  if (record) {
    record.sweeps.push({at: result.finishedAt, origins, requests: result.requests, passed: result.passed, findings: result.findings.length});
    writeJson(join(root, recordPath(record.commit)), record);
  }
  return result;
}

// ---- command line (called by scripts/web-candidate.mjs) ---------------------------------------------------------

const MB = bytes => (bytes / 1e6).toFixed(1) + ' MB';
export async function runCommand(command, args) {
  const root = repositoryRoot();
  if (command === 'package') {
    const {record} = packageCandidate({root});
    const a = record.accounting;
    console.log(`Packaged private web candidate ${record.commit} in ${record.output.dir} (not deployed, not a web release).\n` +
      `  ${a.files} files, ${MB(a.apparentBytes)} with duplicate paths, ${MB(a.uniqueBytes)} unique (${a.modelDuplicatePaths} duplicated model paths, ${MB(a.modelDuplicateBytes)}).\n` +
      `  Upload limit ${MB(a.limitBytes)}: unique margin ${MB(a.uniqueMarginBytes)}${a.marginBelow5MB ? ' (under 5 MB: review design section 14)' : ''}; with every path counted ${a.apparentFits ? 'it fits' : 'it would not fit'} (counting rule unknown; rehearse with shape).\n` +
      `  Record ${recordPath(record.commit)}, manifest ${record.output.manifestSha256.slice(0, 16)}…, delete by ${record.deleteBy}.`);
    return true;
  }
  if (command === 'check-package') {
    const r = checkPackage({root});
    console.log(`Package for ${r.record.commit} matches its manifest (${r.files} files), record, inputs and current approval.`);
    return true;
  }
  if (command === 'shape') {
    const r = shapeCopy({root});
    const s = r.shapeAccounting;
    console.log(`Sentinel shape copy for ${r.commit} in ${r.outputDir}: ${s.files} files, ${MB(s.apparentBytes)} with duplicate paths, ${MB(s.uniqueBytes)} unique; random bytes and a nonce only, no application content.`);
    return true;
  }
  const origins = parseOrigins(args);
  const result = await runSweep(root, command === 'sweep-sentinel' ? 'sentinel' : 'package', origins);
  console.log(`${result.passed ? 'Sweep passed' : 'SWEEP FAILED'}: ${result.requests} unauthenticated requests to ${origins.join(', ')}; ${result.findings.length} findings.`);
  if (!result.passed) console.log(formatFindings(result.findings));
  return result.passed;
}
