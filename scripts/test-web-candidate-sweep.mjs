// Unauthenticated access sweep regression tests, step W2 (docs/release/WEB-CANDIDATE-DESIGN.md section 9,
// scripts/web-candidate-sweep.mjs).
//   node scripts/test-web-candidate-sweep.mjs   runs the sweep against a local mock server that imitates a protected
//                                                deployment and many leaking ones; every leak must fail the sweep.
// Nothing contacts Vercel or any other host: requests for https://candidate.example are routed to 127.0.0.1.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import http from 'node:http';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import zlib from 'node:zlib';
import {WebCandidateError} from './web-candidate.mjs';
import {inventory} from './web-candidate-package.mjs';
import {ALLOWED_COOKIES, LOGIN_POLICY, SPECIAL_PATHS, VARIANTS, VARIANT_PATHS, httpRequest, loginRedirectProblem, parseOrigins, plan, sweep} from './web-candidate-sweep.mjs';

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], {encoding: 'utf8'}).stdout.trim();
const cases = [];
const ok = label => cases.push(label);

// ---- Static ---------------------------------------------------------------------------------------------------------
const source = readFileSync(join(root, 'scripts/web-candidate-sweep.mjs'), 'utf8');
assert.doesNotMatch(source, /api\.vercel\.com|['"](Authorization|Cookie)['"]|VERCEL_TOKEN|process\.env|fetch\(|followRedirect|keepAlive: true/, 'the sweep sends no credentials, reads no environment and follows no redirect');
assert.deepEqual(ALLOWED_COOKIES, ['_vercel_sso_nonce']);
assert.ok(Object.keys(VARIANTS).length >= 14);
ok('static: no credentials, no environment, no Vercel API, no redirect following');

// ---- Origins (command line) -----------------------------------------------------------------------------------------
assert.deepEqual(parseOrigins(['https://atlas-abc123.vercel.app', 'https://human-atlas.vercel.app/']), ['https://atlas-abc123.vercel.app', 'https://human-atlas.vercel.app']);
for (const bad of ['http://atlas.vercel.app', 'https://user:pw@atlas.vercel.app', 'https://atlas.vercel.app:8443', 'https://atlas.vercel.app/index.html',
  'https://atlas.vercel.app/?x=1', 'https://atlas.vercel.app/#x', 'https://127.0.0.1', 'https://localhost', '--prod', '-x', 'atlas.vercel.app', 'ftp://atlas.vercel.app'])
  assert.throws(() => parseOrigins([bad]), WebCandidateError, 'refused origin ' + bad);
assert.throws(() => parseOrigins([]), WebCandidateError);
assert.throws(() => parseOrigins(['https://a.example', 'https://a.example']), WebCandidateError);
assert.throws(() => parseOrigins(Array.from({length: 17}, (_, i) => `https://h${i}.example`)), WebCandidateError);
ok('origins: only bare https DNS origins (no http, credentials, port, path, query, address, flag; at most 16, no repeats)');
const cli = args => spawnSync(process.execPath, ['scripts/web-candidate.mjs', ...args], {cwd: root, encoding: 'utf8'});
assert.equal(cli(['sweep']).status, 2, 'sweep without origins is a usage error');
let run = cli(['sweep', 'http://atlas.vercel.app']);
assert.equal(run.status, 1); assert.match(run.stderr, /bare https origin/);
run = cli(['sweep-sentinel', '--insecure']);
assert.equal(run.status, 1); assert.match(run.stderr, /takes no flags/);
ok('command line: sweep refuses missing, http and flag-like origins before any request');

// ---- Login destination policy (unit) ------------------------------------------------------------------------------
assert.deepEqual(LOGIN_POLICY, {protocol: 'https:', host: 'vercel.com', paths: ['/login', '/sso-api']});
const swept = 'https://candidate.example/_src';
for (const good of ['https://vercel.com/login', 'https://vercel.com/login?next=%2F_src', 'https://vercel.com/login?next=/_src&x=1',
  'https://vercel.com/sso-api?url=https%3A%2F%2Fcandidate.example%2F_src&type=urlencoded'])
  assert.equal(loginRedirectProblem(good, swept), null, 'accepted login destination ' + good);
const badLocations = [
  ['a vercel.com subdomain', 'https://evil.vercel.com/login', /not https:\/\/vercel\.com/],
  ['www.vercel.com', 'https://www.vercel.com/login', /not https:\/\/vercel\.com/],
  ['a dashboard or other vercel.com path', 'https://vercel.com/dashboard', /not a login path/],
  ['the vercel.com root', 'https://vercel.com/', /not a login path/],
  ['a path that normalizes away from login', 'https://vercel.com/login/../dashboard', /not a login path/],
  ['a similar path prefix', 'https://vercel.com/login-evil', /not a login path/],
  ['vercel.app', 'https://vercel.app/login', /not https:\/\/vercel\.com/],
  ['a trailing-dot host', 'https://vercel.com./login', /not https:\/\/vercel\.com/],
  ['a look-alike host', 'https://vercel.com.evil.example/login', /not https:\/\/vercel\.com/],
  ['a look-alike prefix host', 'https://vercel.community/login', /not https:\/\/vercel\.com/],
  ['userinfo that names vercel.com', 'https://vercel.com@evil.example/login', /not https:\/\/vercel\.com/],
  ['credentials on vercel.com', 'https://user:pw@vercel.com/login', /not https:\/\/vercel\.com/],
  ['a port', 'https://vercel.com:8443/login', /not https:\/\/vercel\.com/],
  ['http', 'http://vercel.com/login', /not https:\/\/vercel\.com/],
  ['a protocol-relative URL', '//evil.example/login', /not https:\/\/vercel\.com/],
  ['a relative path on the swept host', '/login', /not https:\/\/vercel\.com/],
  ['a fragment', 'https://vercel.com/login#x', /not https:\/\/vercel\.com/],
  ['a backslash', 'https://vercel.com\\@evil.example/login', /backslash/],
  ['whitespace', 'https://vercel.com/login ', /whitespace/],
  ['a newline', 'https://vercel.com/login\nSet-Cookie: x=1', /whitespace/],
  ['non-ASCII look-alike characters', 'https://vercel.com/logi\u0578', /non-ASCII/],
  ['a javascript URL', 'javascript:alert(1)', /not https:\/\/vercel\.com/],
  ['an absolute continuation URL on another host', 'https://vercel.com/login?next=https%3A%2F%2Fevil.example%2F', /names evil\.example, not candidate\.example/],
  ['a continuation URL on another vercel.app deployment', 'https://vercel.com/sso-api?url=https%3A%2F%2Fother.vercel.app%2F', /names other\.vercel\.app/],
  ['a protocol-relative continuation URL', 'https://vercel.com/login?next=//evil.example', /not a valid URL/],
  ['an http continuation URL', 'https://vercel.com/login?next=http%3A%2F%2Fcandidate.example%2F', /not https/],
];
for (const [label, location, pattern] of badLocations) {
  const problem = loginRedirectProblem(location, swept);
  assert.ok(problem && pattern.test(problem), `${label}: expected ${pattern}, got ${problem}`);
  ok('login policy refuses ' + label);
}
for (const empty of [undefined, '', null]) assert.match(loginRedirectProblem(empty, swept), /without a Location/);
ok('login policy refuses a missing Location');

// ---- Fixture candidate output ---------------------------------------------------------------------------------------
const work = mkdtempSync(join(tmpdir(), 'atlas-web-sweep-test-'));
const HASH_DIR = '0123456789abcdef0123';
const dir = join(work, 'static');
const put = (path, data) => { mkdirSync(dirname(join(dir, path)), {recursive: true}); writeFileSync(join(dir, path), data); };
const bin = randomBytes(4096);
put('index.html', '<!doctype html><html lang="en"><head><title>Human Atlas fixture</title><script type="module" src="/assets/index-abcdefgh.js"></script>' + randomBytes(200).toString('hex') + '</head></html>');
put('sw.js', 'const release = {"release":"fixture"};\n' + randomBytes(400).toString('hex'));
put('manifest.webmanifest', JSON.stringify({name: 'Human Atlas', pad: randomBytes(200).toString('hex')}));
put('assets/index-abcdefgh.js', 'console.log(1);' + randomBytes(300).toString('hex'));
put('assets/index-ijklmnop.css', 'body{}' + randomBytes(300).toString('hex'));
put('models/atlas.json', JSON.stringify({chunks: [{url: '/models/body-0.bin'}], pad: randomBytes(200).toString('hex')}));
put('models/body-0.bin', bin);
put('models/body-0.bin.gz', zlib.gzipSync(bin));
put(`models/${HASH_DIR}/body-0.bin`, bin);
put(`models/${HASH_DIR}/body-0.bin.gz`, zlib.gzipSync(bin));
put(`models/${HASH_DIR}/atlas.json`, JSON.stringify({chunks: [{url: `/models/${HASH_DIR}/body-0.bin`}], pad: randomBytes(200).toString('hex')}));
put('LICENSE.txt', 'MIT License fixture ' + randomBytes(200).toString('hex'));
const files = inventory(dir);
const NONCE = randomBytes(32).toString('hex');
const byPath = Object.fromEntries(files.map(entry => [entry.path, entry]));

const {paths, core} = plan({files, swShell: ['/', '/favicon.svg']});
for (const entry of files) assert.ok(paths.includes('/' + entry.path), 'every packaged file is requested: ' + entry.path);
for (const path of [...SPECIAL_PATHS, ...VARIANT_PATHS, '/assets/index-abcdefgh.js.map', '/assets/index-ijklmnop.css.map', '/favicon.svg', '/THIRD-PARTY-NOTICES.txt', '/ICON-LICENSE.txt'])
  assert.ok(paths.includes(path), 'planned path ' + path);
assert.ok(paths.some(path => /^\/atlas-sweep-unknown-[0-9a-f]{16}$/.test(path)), 'an unknown path is requested');
for (const path of ['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/models/atlas.json', '/_src', '/_logs', `/models/${HASH_DIR}/atlas.json`,
  '/models/body-0.bin', '/models/body-0.bin.gz', `/models/${HASH_DIR}/body-0.bin`, `/models/${HASH_DIR}/body-0.bin.gz`, '/assets/index-abcdefgh.js', '/assets/index-ijklmnop.css', '/assets/index-abcdefgh.js.map'])
  assert.ok(core.includes(path), 'every method and header variant is tried on ' + path);
assert.ok(plan({files, nonce: NONCE}).core.includes('/x.map'), 'sentinel sweeps include the sentinel paths');
ok('plan: every file, both model paths, source maps, offline shell, special, bypass, unknown, encoded and trailing-slash paths');

// ---- Mock deployment ------------------------------------------------------------------------------------------------
// `leak(request, info)` returns a response {status, headers, body} or null for the protected default, or 'reset'.
const seen = [];
const server = http.createServer((request, response) => {
  const chunks = [];
  request.on('data', chunk => chunks.push(chunk));
  request.on('end', () => {
    const info = {path: request.url, scheme: request.headers['x-test-scheme'], method: request.method, headers: request.headers};
    seen.push(info);
    const custom = current(info);
    if (custom === 'reset') return request.socket.destroy();
    const {status, headers = {}, body = ''} = custom || protectedResponse(info);
    response.writeHead(status, headers);
    response.end(request.method === 'HEAD' ? undefined : body);
  });
});
const protectedResponse = info => {
  if (info.scheme === 'http') return {status: 308, headers: {location: 'https://candidate.example' + info.path}};
  if (info.method === 'GET' && (info.path === '/_src' || info.path === '/_logs')) return {status: 302, headers: {location: 'https://vercel.com/login?next=' + encodeURIComponent(info.path)}};
  return {status: 401, headers: {'content-type': 'text/html', 'set-cookie': '_vercel_sso_nonce=fixture; Path=/; HttpOnly'}, body: '<!doctype html><html><title>Authentication Required</title><body>Vercel Authentication</body></html>'};
};
let current = () => null;
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const mock = 'http://127.0.0.1:' + server.address().port;
// Requests keep their https://candidate.example spelling for evaluation; the scheme travels in a test header.
const routed = options => httpRequest({...options, origin: mock, headers: {...options.headers, 'x-test-scheme': options.origin.startsWith('http:') ? 'http' : 'https'}});
const ORIGIN = 'https://candidate.example';
const runSweep = (leak, options = {}) => { current = leak || (() => null); seen.length = 0; return sweep({origins: [ORIGIN], files, dir, request: routed, ...options}); };

try {
  // ---- Passing deployments ----------------------------------------------------------------------------------------
  let result = await runSweep(null);
  assert.equal(result.passed, true, JSON.stringify(result.findings.slice(0, 5)));
  assert.equal(result.requests, seen.length);
  for (const entry of files) assert.ok(seen.some(r => r.path === '/' + entry.path && r.method === 'GET'), 'requested ' + entry.path);
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'POST']) assert.ok(seen.some(r => r.method === method), 'method ' + method);
  for (const [header, value] of [['range', 'bytes=0-15'], ['service-worker', 'script'], ['x-vercel-protection-bypass', undefined], ['x-vercel-set-bypass-cookie', 'true'],
    ['x-vercel-trusted-oidc-idp-token', undefined], ['access-control-request-method', 'GET'], ['if-none-match', '*']])
    assert.ok(seen.some(r => r.headers[header] !== undefined && (value === undefined || r.headers[header] === value)), 'header variant ' + header);
  assert.ok(seen.some(r => r.path.includes('x-vercel-protection-bypass=')) && seen.some(r => r.path.endsWith('_vercel_share=')), 'query variants');
  assert.ok(seen.some(r => r.scheme === 'http'), 'plain http variant');
  for (const r of seen) {
    assert.equal(r.headers.authorization, undefined, 'no Authorization header');
    assert.equal(r.headers.cookie, undefined, 'no Cookie header (no cookie jar)');
    assert.equal(r.headers['accept-encoding'], 'identity');
  }
  ok(`protected deployment passes: ${result.requests} requests, every method, header and query variant, no credentials or cookies sent`);
  assert.equal((await runSweep(info => (info.method === 'GET' && (info.path === '/_src' || info.path === '/_logs')) || info.scheme === 'http' ? null : {status: 403})).passed, true);
  ok('a deployment that answers 403 passes');
  assert.equal((await runSweep(info => (info.method === 'GET' && (info.path === '/_src' || info.path === '/_logs')) || info.scheme === 'http' ? null : {status: 410})).passed, true);
  ok('a deleted deployment that answers 410 passes');
  assert.equal((await runSweep(info => info.scheme === 'http' ? null : {status: 401, body: 'Authentication required for ' + decodeURIComponent(info.path)})).passed, false, '/_src must still redirect');
  assert.equal((await runSweep(info => info.scheme === 'http' || (info.method === 'GET' && /^\/_(src|logs)$/.test(info.path)) ? null :
    {status: 401, body: 'Authentication required for ' + info.path})).passed, true);
  ok('a refusal that echoes the requested URL (hashed name) is not a leak');
  assert.equal((await runSweep(info => (info.scheme === 'http' ? null : {status: 404}), {mode: 'deleted'})).passed, true);
  ok('deleted mode accepts 404 (design section 11, step 3)');

  // ---- Leaking deployments: each must fail ----------------------------------------------------------------------
  const page = readFileSync(join(dir, 'index.html'));
  const leaks = [
    ['an open entry page (200)', info => info.path === '/' && info.method === 'GET' && info.scheme !== 'http' ? {status: 200, body: page} : null, /^200 is not a refusal/],
    ['partial content for a range request (206)', info => info.headers.range && info.scheme !== 'http' ? {status: 206, body: bin.subarray(0, 16)} : null, /206 is not a refusal \(partial content served\)/],
    ['a 304 for a conditional request', info => info.headers['if-none-match'] && info.scheme !== 'http' ? {status: 304} : null, /304 is not a refusal \(cached content confirmed\)/],
    ['an open CORS preflight (204)', info => info.method === 'OPTIONS' && info.scheme !== 'http' ? {status: 204, headers: {'access-control-allow-origin': '*'}} : null, /204 is not a refusal/],
    ['an open source map', info => info.path.endsWith('.map') && info.scheme !== 'http' ? {status: 200, body: '{}'} : null, /200 is not a refusal/],
    ['an open service worker script', info => info.headers['service-worker'] === 'script' && info.scheme !== 'http' ? {status: 200, body: readFileSync(join(dir, 'sw.js'))} : null, /200 is not a refusal|body equals a candidate file/],
    ['a redirect to a foreign host', info => info.path === '/index.html' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://evil.example/login'}} : null, /redirect to https:\/\/evil\.example/],
    ['a redirect to a look-alike host', info => info.path === '/' && info.scheme !== 'http' ? {status: 307, headers: {location: 'https://vercel.com.evil.example/'}} : null, /redirect to https:\/\/vercel\.com\.evil\.example/],
    ['a redirect to the login over http', info => info.path === '/sw.js' && info.scheme !== 'http' ? {status: 302, headers: {location: 'http://vercel.com/login'}} : null, /redirect to http:\/\/vercel\.com/],
    ['a redirect to another vercel.com host', info => info.path === '/' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://evil.vercel.com/login'}} : null, /redirect to https:\/\/evil\.vercel\.com/],
    ['a redirect to a vercel.com page that is not a login', info => info.path === '/index.html' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://vercel.com/dashboard'}} : null, /not a login path/],
    ['a login redirect that continues to another host', info => info.path === '/sw.js' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://vercel.com/login?next=https%3A%2F%2Fevil.example%2F'}} : null, /names evil\.example/],
    ['/_src redirecting to a vercel.com subdomain', info => info.path === '/_src' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://docs.vercel.com/login'}} : null, /redirect to https:\/\/docs\.vercel\.com/],
    ['a plain http redirect to the login instead of an https upgrade', info => info.scheme === 'http' && info.path === '/' ? {status: 301, headers: {location: 'https://candidate.example/other'}} : null, /redirect to https:\/\/candidate\.example\/other/],
    ['a redirect without a Location', info => info.path === '/' && info.scheme !== 'http' ? {status: 302} : null, /redirect without a Location/],
    ['a bypass header that is honoured', info => info.headers['x-vercel-protection-bypass'] && info.scheme !== 'http' ? {status: 200, body: page} : null, /200 is not a refusal/],
    ['a bypass query that is honoured', info => info.path.includes('x-vercel-protection-bypass=') && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['an empty share link that is honoured', info => info.path.includes('_vercel_share=') && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['an OIDC token that is honoured', info => info.headers['x-vercel-trusted-oidc-idp-token'] && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['a bypass cookie that is set', info => info.headers['x-vercel-set-bypass-cookie'] && info.scheme !== 'http' ? {status: 401, headers: {'set-cookie': ['_vercel_jwt=granted; Path=/']}} : null, /sets cookie _vercel_jwt/],
    ['an unprotected 404 for unknown paths', info => info.path.startsWith('/atlas-sweep-unknown-') && info.scheme !== 'http' ? {status: 404} : null, /404 is not a refusal \(routing reached the files: unprotected\)/],
    ['a server error', info => info.path === '/manifest.webmanifest' && info.scheme !== 'http' ? {status: 500} : null, /500 is not a refusal/],
    ['a dropped connection', info => info.path === '/sw.js' && info.method === 'HEAD' ? 'reset' : null, /no response \(/],
    ['/_src without the login redirect', info => info.path === '/_src' && info.scheme !== 'http' ? {status: 401} : null, /401 for \/_src; it must redirect to the Vercel login/],
    ['/_logs redirecting elsewhere', info => info.path === '/_logs' && info.scheme !== 'http' ? {status: 302, headers: {location: 'https://evil.example/logs'}} : null, /redirect to https:\/\/evil\.example\/logs/],
    ['a file hash in a refusal', info => info.path === '/' && info.scheme !== 'http' ? {status: 401, body: 'id ' + byPath['models/body-0.bin'].sha256} : null, /contains the SHA-256 of models\/body-0\.bin/],
    ['file bytes in a refusal', info => info.path === '/robots.txt' && info.scheme !== 'http' ? {status: 401, body: bin} : null, /contains the bytes of models\/body-0\.bin|body equals a candidate file/],
    ['a whole small file as a refusal body', info => info.path === '/api/x' && info.scheme !== 'http' ? {status: 403, body: readFileSync(join(dir, 'LICENSE.txt'))} : null, /body equals a candidate file/],
    ['a hashed asset name in an unrelated refusal', info => info.path === '/' && info.scheme !== 'http' ? {status: 401, body: '<script src="/assets/index-abcdefgh.js">'} : null, /contains the private name index-abcdefgh\.js/],
    ['the model hash directory in an unrelated refusal', info => info.path === '/favicon.svg' && info.scheme !== 'http' ? {status: 401, body: '/models/' + HASH_DIR + '/'} : null, new RegExp('contains the private name ' + HASH_DIR)],
    ['a file hash as ETag', info => info.path === '/LICENSE.txt' && info.scheme !== 'http' ? {status: 401, headers: {etag: '"' + byPath['LICENSE.txt'].sha1 + '"'}} : null, /contains the SHA-1 of LICENSE\.txt/],
    ['a gzip-encoded refusal holding a file', info => info.path === '/' && info.scheme !== 'http' ? {status: 401, headers: {'content-encoding': 'gzip'}, body: zlib.gzipSync(page)} : null, /body equals a candidate file/],
    ['an undecodable refusal', info => info.path === '/' && info.scheme !== 'http' ? {status: 401, headers: {'content-encoding': 'br'}, body: 'garbage'} : null, /could not be decoded/],
    ['a 405 for POST', info => info.method === 'POST' && info.scheme !== 'http' ? {status: 405} : null, /405 is not a refusal/],
    ['an open HEAD', info => info.method === 'HEAD' && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['an open trailing-slash spelling', info => info.path === '/index.html/' && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['an open encoded spelling', info => info.path === '/index%2Ehtml' && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['an open duplicated model path', info => info.path.startsWith(`/models/${HASH_DIR}/body-0.bin`) && info.scheme !== 'http' ? {status: 200, body: bin} : null, /200 is not a refusal/],
    ['an open offline-shell path', info => info.path === '/favicon.svg' && info.scheme !== 'http' ? {status: 200} : null, /200 is not a refusal/],
    ['content served over plain http', info => info.scheme === 'http' ? {status: 200, body: page} : null, /200 is not a refusal/],
    ['plain http redirected to another host', info => info.scheme === 'http' ? {status: 301, headers: {location: 'https://elsewhere.example/'}} : null, /redirect to https:\/\/elsewhere\.example/],
    ['plain http redirected to http', info => info.scheme === 'http' ? {status: 301, headers: {location: 'http://candidate.example/'}} : null, /redirect to http:\/\/candidate\.example/],
    ['an oversized refusal', info => info.path === '/' && info.method === 'GET' && info.scheme !== 'http' ? {status: 401, body: Buffer.alloc(5 << 20, 32)} : null, /larger than 4 MiB/],
  ];
  for (const [label, leak, pattern] of leaks) {
    result = await runSweep(leak);
    assert.equal(result.passed, false, label + ' must fail the sweep');
    assert.ok(result.findings.some(f => pattern.test(f.finding)), `${label}: expected a finding matching ${pattern}, got ${JSON.stringify(result.findings.slice(0, 3))}`);
    ok('leak fails the sweep: ' + label);
  }
  // Sentinel nonce (design section 7): the nonce anywhere in a refusal fails.
  result = await runSweep(info => info.path === '/' && info.scheme !== 'http' ? {status: 401, body: 'atlas-sentinel-' + NONCE} : null, {nonce: NONCE});
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(f => /sentinel nonce/.test(f.finding)));
  ok('leak fails the sweep: the sentinel nonce in a refusal');
  result = await runSweep(info => info.path === '/x.map' && info.scheme !== 'http' ? {status: 200} : null, {nonce: NONCE});
  assert.equal(result.passed, false);
  ok('leak fails the sweep: an open sentinel source map path');
  result = await runSweep(null, {nonce: NONCE});
  assert.equal(result.passed, true);
  ok('sentinel sweep of a protected deployment passes');
  // Live mode: a 404 that deleted mode accepts is a failure.
  assert.equal((await runSweep(info => (info.scheme === 'http' ? null : {status: 404}))).passed, false);
  ok('protected mode refuses a 404-only deployment (routing reached)');
  // https only, outside the tests' explicit loopback switch.
  await assert.rejects(sweep({origins: [mock], files, dir}), WebCandidateError);
  await assert.rejects(sweep({origins: ['http://example.invalid'], files, dir, allowLoopbackHttp: true}), WebCandidateError);
  ok('sweep refuses http origins (loopback only with the test switch)');
  // A real loopback sweep through the default client (no routing wrapper).
  current = () => null; seen.length = 0;
  result = await sweep({origins: [mock], files, dir, allowLoopbackHttp: true});
  assert.equal(result.passed, true, JSON.stringify(result.findings.slice(0, 3)));
  ok('the default client reaches a loopback mock directly');
  console.log(`Web candidate sweep checks passed (${cases.length}):\n  ` + cases.join('\n  '));
} finally {
  server.close();
  rmSync(work, {recursive: true, force: true});
}
