// Unauthenticated access sweep for private web candidates, step W2 (docs/release/WEB-CANDIDATE-DESIGN.md
// sections 7 and 9). Run through scripts/web-candidate.mjs (sweep, sweep-sentinel); tested against local mock
// servers by scripts/test-web-candidate-sweep.mjs.
//
// The sweep is a client with no credentials: no cookie jar, no Authorization or Cookie header, no token, no
// redirect following, no proxy. It requests every packaged file and a fixed list of sensitive, special and bypass
// paths with several methods and headers, and passes only when every response is a refusal from the closed set
// (401, 403, 410, or a redirect to https://vercel.com) that carries none of the candidate's bytes, hashes, nonce or
// private names. Anything else, including a network error, a 404 (unprotected routing) or a 5xx, fails: it cannot
// prove the deployment is protected. It never contacts Vercel's API and never deploys or deletes anything; W3 decides
// what happens to a deployment whose sweep fails.
import {createHash, randomBytes} from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import zlib from 'node:zlib';
import {WebCandidateError} from './web-candidate.mjs';

const fail = message => { throw new WebCandidateError(message); };

export const REFUSAL_STATUSES = [401, 403, 410];
export const DELETED_STATUSES = [401, 403, 404, 410];
export const REDIRECTS = [301, 302, 303, 307, 308];
// Cookies a refusal may set. Vercel Authentication's own SSO nonce is expected on its login redirect; any other
// cookie (for example _vercel_jwt or a bypass cookie) could grant access. The real set is pinned in W4.
export const ALLOWED_COOKIES = ['_vercel_sso_nonce'];
const MAX_BODY = 4 << 20;
const MAX_ORIGINS = 16;

// Bare https origins only: no credentials, port, path, query or fragment, no IP literal or single-label host.
export function parseOrigins(args) {
  if (!Array.isArray(args) || !args.length) fail('give at least one https origin to sweep');
  if (args.length > MAX_ORIGINS) fail(`at most ${MAX_ORIGINS} origins per sweep`);
  const origins = args.map(arg => {
    let url;
    if (typeof arg !== 'string' || arg.startsWith('-')) fail(`${arg} is not an origin (the sweep takes no flags)`);
    try { url = new URL(arg); } catch { fail(`${arg} is not a URL`); }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || url.pathname !== '/' || !/^https:\/\/[^/]+\/?$/.test(arg))
      fail(`${arg} must be a bare https origin such as https://example.vercel.app`);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url.hostname) || /^[0-9.]+$/.test(url.hostname)) fail(`${arg} must name a DNS host, not an address`);
    return url.origin;
  });
  if (new Set(origins).size !== origins.length) fail('an origin is listed twice');
  return origins;
}

// ---- Request plan -----------------------------------------------------------------------------------------------

const unique = list => [...new Set(list)];
export const SPECIAL_PATHS = ['/_src', '/_logs', '/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', '/robots.txt', '/api/', '/api/x', '/.well-known/'];
export const FIXED_PATHS = ['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/favicon.svg', '/favicon-180.png', '/favicon-512.png',
  '/fonts/InterVariable-latin.woff2', '/fonts/Inter-LICENSE.txt', '/LICENSE.txt', '/THIRD-PARTY-NOTICES.txt', '/ATTRIBUTION.md', '/ICON-LICENSE.txt', '/models/atlas.json'];
// Encoded, trailing-slash, case and dot-segment spellings of protected files (sent exactly as written).
export const VARIANT_PATHS = ['/index%2Ehtml', '/%73w.js', '/models/atlas%2Ejson', '/index.html/', '/sw.js/', '/models/', '/assets/', '//index.html', '/./index.html', '/INDEX.HTML', '/index.html?'];

// Method and header variants (design section 9). `core` paths get every variant; every other path gets GET, HEAD
// and a range request.
export const VARIANTS = {
  'GET': {method: 'GET', headers: {Accept: '*/*'}},
  'GET html': {method: 'GET', headers: {Accept: 'text/html'}},
  'HEAD': {method: 'HEAD', headers: {}},
  'OPTIONS preflight': {method: 'OPTIONS', headers: {Origin: 'https://example.invalid', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'range'}},
  'POST': {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: 'x'},
  'GET range': {method: 'GET', headers: {Range: 'bytes=0-15'}},
  'GET conditional': {method: 'GET', headers: {'If-None-Match': '*', 'If-Modified-Since': 'Thu, 01 Jan 1970 00:00:00 GMT'}},
  'GET service worker': {method: 'GET', headers: {'Service-Worker': 'script', Accept: '*/*'}},
  'GET invalid bypass header': {method: 'GET', headers: {'x-vercel-protection-bypass': 'atlas-invalid-bypass-value'}},
  'GET invalid bypass query': {method: 'GET', headers: {}, query: 'x-vercel-protection-bypass=atlas-invalid-bypass-value'},
  'GET set bypass cookie': {method: 'GET', headers: {'x-vercel-protection-bypass': 'atlas-invalid-bypass-value', 'x-vercel-set-bypass-cookie': 'true'}},
  'GET empty share link': {method: 'GET', headers: {}, query: '_vercel_share='},
  'GET invalid OIDC token': {method: 'GET', headers: {'x-vercel-trusted-oidc-idp-token': 'atlas.invalid.token'}},
  'GET plain http': {method: 'GET', headers: {}, http: true},
};
const BASIC = ['GET', 'HEAD', 'GET range'];

export function plan({files, swShell = [], nonce = null}) {
  const filePaths = files.map(entry => '/' + entry.path);
  const maps = files.filter(entry => /^assets\/.*\.(js|css)$/.test(entry.path)).map(entry => '/' + entry.path + '.map');
  const unknown = '/atlas-sweep-unknown-' + randomBytes(8).toString('hex');
  const sentinel = nonce ? ['/x.map', '/assets/x.js', '/models/x.bin', '/models/x.bin.gz'] : [];
  const paths = unique(['/', ...filePaths, ...FIXED_PATHS, ...swShell, ...maps, ...sentinel, ...SPECIAL_PATHS, unknown, ...VARIANT_PATHS]);
  const first = test => filePaths.find(path => test(path));
  const core = unique([
    '/', '/index.html', '/sw.js', '/manifest.webmanifest', '/models/atlas.json', '/_src', '/_logs', unknown,
    first(path => /^\/models\/[0-9a-f]{20}\/atlas\.json$/.test(path)),
    first(path => /^\/models\/body-[^/]+\.bin$/.test(path)), first(path => /^\/models\/body-[^/]+\.bin\.gz$/.test(path)),
    first(path => /^\/models\/[0-9a-f]{20}\/body-[^/]+\.bin$/.test(path)), first(path => /^\/models\/[0-9a-f]{20}\/body-[^/]+\.bin\.gz$/.test(path)),
    first(path => /^\/assets\/.*\.js$/.test(path)), first(path => /^\/assets\/.*\.css$/.test(path)), maps[0],
    ...sentinel,
  ].filter(Boolean));
  const requests = [];
  for (const path of paths) for (const name of core.includes(path) ? Object.keys(VARIANTS) : BASIC) requests.push({path, variant: name});
  return {paths, core, requests};
}

// ---- Leak markers -----------------------------------------------------------------------------------------------

// Content markers always fail when found in a response: the nonce, a file's hash, the whole body equal to a file,
// or a 48-byte slice from the middle of a file. Name markers (the model hash directory, hashed asset names) fail
// unless the request itself named them, so a refusal that echoes the requested URL is not a leak.
export function markers({files, dir, nonce = null}) {
  const content = [], names = [];
  if (nonce) content.push({label: 'sentinel nonce', bytes: Buffer.from(nonce)});
  const bodies = new Set();
  for (const entry of files) {
    content.push({label: `SHA-256 of ${entry.path}`, bytes: Buffer.from(entry.sha256)}, {label: `SHA-1 of ${entry.path}`, bytes: Buffer.from(entry.sha1)});
    bodies.add(entry.sha256);
    if (dir && entry.bytes >= 256) {
      const data = readFileSync(join(dir, entry.path));
      const at = Math.floor(entry.bytes / 2) - 24;
      content.push({label: `bytes of ${entry.path}`, bytes: data.subarray(at, at + 48)});
    }
    const model = entry.path.match(/^models\/([0-9a-f]{20})\//);
    if (model) names.push(model[1]);
    if (/^assets\//.test(entry.path)) names.push(entry.path.slice('assets/'.length));
  }
  return {content, names: unique(names).map(name => ({label: `private name ${name}`, bytes: Buffer.from(name)})), bodies};
}

// ---- HTTP client ------------------------------------------------------------------------------------------------

// One request, exactly as specified: no agent reuse, no cookies, no redirects, no proxy, identity encoding asked.
export function httpRequest({origin, path, method, headers = {}, body, timeout = 20000}) {
  return new Promise(resolve => {
    const url = new URL(origin);
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request({protocol: url.protocol, hostname: url.hostname, port: url.port || undefined, path, method, agent: false, timeout,
      headers: {'User-Agent': 'atlas-web-candidate-sweep/1', 'Accept-Encoding': 'identity', ...headers, ...(body ? {'Content-Length': Buffer.byteLength(body)} : {})}}, response => {
      const chunks = [];
      let size = 0, truncated = false;
      response.on('data', chunk => {
        if (size >= MAX_BODY) { truncated = true; response.destroy(); return; }
        size += chunk.length; chunks.push(chunk);
      });
      const done = () => resolve({status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks), truncated});
      response.on('end', done);
      response.on('close', () => { if (truncated) done(); });
      response.on('error', error => resolve({error: error.code || error.message}));
    });
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', error => resolve({error: error.code || error.message}));
    if (body) request.write(body);
    request.end();
  });
}

const decode = response => {
  const encoding = String(response.headers['content-encoding'] || 'identity').toLowerCase();
  try {
    if (encoding === 'gzip' || encoding === 'x-gzip') return zlib.gunzipSync(response.body);
    if (encoding === 'br') return zlib.brotliDecompressSync(response.body);
    if (encoding === 'deflate') return zlib.inflateSync(response.body);
  } catch { return null; }
  return encoding === 'identity' ? response.body : null;
};

// ---- Evaluation -------------------------------------------------------------------------------------------------

// Login destination policy. A redirect proves protection only if it sends the client to Vercel's own sign-in, so
// the destination is pinned narrowly: https, exactly the host vercel.com (no subdomain, no trailing dot, no port,
// no credentials, no fragment) and one of the exact login paths below. Vercel Authentication's real redirect shape
// is not documented precisely; these paths are assumptions confirmed or corrected from the real responses in W4
// (design section 15, item 4), and until then any other destination fails. Query parameters that carry a
// continuation URL may only name the swept host itself (or a relative path), never another site.
export const LOGIN_POLICY = Object.freeze({protocol: 'https:', host: 'vercel.com', paths: Object.freeze(['/login', '/sso-api'])});
const RAW_LOGIN = /^https:\/\/vercel\.com(\/[A-Za-z0-9._~\-/]*)?(\?[^\s#\\]*)?$/;

// Returns null when `location` (the raw Location header) is an acceptable login redirect for a request to
// `requestUrl`, else the reason it is not.
export function loginRedirectProblem(location, requestUrl) {
  if (typeof location !== 'string' || !location) return 'redirect without a Location';
  if (/[\u0000-\u0020\u007f-\uffff\\]/.test(location)) return 'Location contains whitespace, control, backslash or non-ASCII characters';
  if (!RAW_LOGIN.test(location)) return `redirect to ${location.slice(0, 80)}, not ${LOGIN_POLICY.protocol}//${LOGIN_POLICY.host}${LOGIN_POLICY.paths.join(' or ')}`;
  let parsed;
  try { parsed = new URL(location); } catch { return 'Location is not a valid URL'; }
  if (parsed.protocol !== LOGIN_POLICY.protocol || parsed.hostname !== LOGIN_POLICY.host || parsed.port || parsed.username || parsed.password || parsed.hash)
    return `redirect to ${parsed.origin}, not https://${LOGIN_POLICY.host}`;
  if (!LOGIN_POLICY.paths.includes(parsed.pathname)) return `redirect to ${parsed.origin}${parsed.pathname}, which is not a login path (${LOGIN_POLICY.paths.join(', ')})`;
  const swept = new URL(requestUrl).host;
  for (const [key, value] of parsed.searchParams) {
    if (!/^[A-Za-z][A-Za-z0-9+.-]*:|^\/\//.test(value)) continue; // a relative path or plain text
    let target;
    try { target = new URL(value); } catch { return `login redirect parameter ${key} is not a valid URL`; }
    if (target.host !== swept) return `login redirect parameter ${key} names ${target.host}, not ${swept}`;
    if (target.protocol !== 'https:') return `login redirect parameter ${key} is not https`;
  }
  return null;
}

export function evaluate({request, response, url, marks, mode = 'protected'}) {
  const findings = [];
  const add = text => findings.push(text);
  if (response.error) return [`no response (${response.error}); protection cannot be shown`];
  const {status, headers} = response;
  const special = request.path === '/_src' || request.path === '/_logs';
  if (REDIRECTS.includes(status)) {
    const target = new URL(url);
    const location = String(headers.location || '');
    // Plain http may only upgrade to exactly the same URL over https.
    const upgrade = request.variant === 'GET plain http' && location === `https://${target.host}${target.pathname}${target.search}`;
    if (!upgrade) {
      const problem = loginRedirectProblem(headers.location, url);
      if (problem) add(`${status} ${problem}`);
    }
  } else if (special && mode === 'protected' && request.variant === 'GET') {
    add(`${status} for ${request.path}; it must redirect to the Vercel login`);
  } else if (!(mode === 'deleted' ? DELETED_STATUSES : REFUSAL_STATUSES).includes(status)) {
    add(`${status} is not a refusal${status === 206 ? ' (partial content served)' : status === 304 ? ' (cached content confirmed)' : status === 404 ? ' (routing reached the files: unprotected)' : ''}`);
  }
  for (const cookie of [headers['set-cookie'] || []].flat()) {
    const name = String(cookie).split('=')[0].trim();
    if (!ALLOWED_COOKIES.includes(name)) add(`sets cookie ${name}, which could grant access`);
  }
  if (response.truncated) add('response body larger than 4 MiB');
  const body = decode(response);
  if (!body) add(`body with content-encoding ${headers['content-encoding']} could not be decoded for inspection`);
  let requested = request.path;
  try { requested = decodeURIComponent(request.path); } catch { /* keep the raw spelling */ }
  const headerText = Buffer.from(Object.entries(headers).filter(([name]) => name !== 'location').map(([name, value]) => `${name}: ${[value].flat().join(', ')}`).join('\n'));
  const locationText = Buffer.from(String(headers.location || ''));
  for (const data of [body, response.body, headerText, locationText].filter(Boolean)) {
    if (data.length && marks.bodies.has(createHash('sha256').update(data).digest('hex'))) add('body equals a candidate file');
    for (const mark of marks.content) if (data.includes(mark.bytes)) add(`response contains the ${mark.label}`);
    for (const mark of marks.names) if (!requested.includes(mark.bytes.toString()) && data.includes(mark.bytes)) add(`response contains the ${mark.label}`);
  }
  return unique(findings);
}

// ---- Sweep ------------------------------------------------------------------------------------------------------

// origins: from parseOrigins (https only). allowLoopbackHttp is for the mock-server tests only; the command line
// never sets it. mode 'deleted' additionally accepts 404 (design section 11, step 3).
export async function sweep({origins, files, dir, nonce = null, swShell = [], mode = 'protected', request = httpRequest, concurrency = 8, allowLoopbackHttp = false}) {
  for (const origin of origins) {
    const url = new URL(origin);
    const loopback = allowLoopbackHttp && url.protocol === 'http:' && url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !loopback) fail(`${origin}: only https origins are swept`);
  }
  if (!['protected', 'deleted'].includes(mode)) fail('unknown sweep mode');
  const {requests: planned, paths, core} = plan({files, swShell, nonce});
  const marks = markers({files, dir, nonce});
  const jobs = [];
  for (const origin of origins) {
    for (const item of planned) {
      const variant = VARIANTS[item.variant];
      const base = new URL(origin);
      if (variant.http && base.protocol !== 'https:') continue;
      const target = variant.http ? 'http://' + base.host : base.origin;
      const separator = item.path.includes('?') ? '&' : '?';
      const path = variant.query ? item.path + separator + variant.query : item.path;
      jobs.push({origin: target, sweptOrigin: base.origin, path, request: {path: item.path, variant: item.variant}, method: variant.method, headers: variant.headers, body: variant.body});
    }
  }
  const findings = [];
  const started = new Date().toISOString();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const response = await request({origin: job.origin, path: job.path, method: job.method, headers: job.headers, body: job.body});
      const url = job.origin + job.path;
      for (const text of evaluate({request: job.request, response, url, marks, mode}))
        findings.push({origin: job.sweptOrigin, path: job.path, variant: job.request.variant, status: response.status ?? null, finding: text});
    }
  };
  await Promise.all(Array.from({length: Math.min(concurrency, jobs.length || 1)}, worker));
  return {schema: 'atlas-web-candidate-sweep/1', mode, origins, startedAt: started, finishedAt: new Date().toISOString(),
    paths: paths.length, corePaths: core.length, requests: jobs.length, passed: findings.length === 0 && jobs.length > 0, findings};
}

export function formatFindings(findings, limit = 25) {
  return findings.slice(0, limit).map(f => `  ${f.origin}${f.path} [${f.variant}] ${f.status ?? '-'}: ${f.finding}`).join('\n') +
    (findings.length > limit ? `\n  … ${findings.length - limit} more` : '');
}
