// Phase A1 static server. The executable entry point supports loopback fixtures only.
import {createHash} from 'node:crypto';
import {constants, createReadStream, closeSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const SHA256 = /^[0-9a-f]{64}$/;
export const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.azurewebsites\.net$/;
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export const exactKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
export const safePath = path => typeof path === 'string' && path.length <= 512 &&
  path.split('/').every(segment => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(segment) && !segment.endsWith('.'));
export const deadline = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)) throw new Error('expected a UTC deadline to seconds');
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value.replace('Z', '.000Z')) throw new Error('invalid UTC deadline');
  return time;
};

export function parseManifest(text) {
  const data = JSON.parse(text);
  if (!exactKeys(data, ['schema', 'kind', 'commit', 'targetSha256', 'hostname', 'expiresAt', 'serverSha256', 'files']) ||
      data.schema !== 'atlas-azure-candidate-manifest/1' || !['placeholder', 'sentinel'].includes(data.kind) ||
      !matches(/^[0-9a-f]{40}$/, data.commit) || !matches(SHA256, data.targetSha256) || !matches(HOSTNAME, data.hostname) ||
      !matches(SHA256, data.serverSha256) || !Array.isArray(data.files) || !data.files.length)
    throw new Error('invalid A1 candidate manifest');
  deadline(data.expiresAt);
  let previous = '';
  for (const file of data.files) {
    if (!exactKeys(file, ['path', 'bytes', 'sha256']) || !safePath(file.path) || file.path <= previous ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !matches(SHA256, file.sha256))
      throw new Error('invalid or duplicate static inventory entry');
    previous = file.path;
  }
  if (!data.files.some(file => file.path === 'index.html')) throw new Error('static inventory is missing index.html');
  return data;
}

const fileFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const signature = stat => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

async function verifyDirectory(root, expected) {
  if (!lstatSync(root).isDirectory()) throw new Error('candidate root must be a directory');
  const manifestPath = join(root, 'manifest.json');
  const stat = lstatSync(manifestPath);
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw new Error('invalid manifest file');
  const text = readFileSync(manifestPath);
  if (sha256(text) !== expected.manifestSha256) throw new Error('manifest differs from the external seal');
  const manifest = parseManifest(text.toString('utf8'));
  if (manifest.targetSha256 !== expected.targetSha256 || manifest.expiresAt !== expected.expiresAt ||
      manifest.hostname !== expected.hostname) throw new Error('manifest does not match the independent target and expiry seal');

  const remaining = new Map([
    ['manifest.json', {bytes: text.length, sha256: expected.manifestSha256}],
    ['server.mjs', {sha256: manifest.serverSha256}],
    ...manifest.files.map(file => ['static/' + file.path, file]),
  ]);
  const dirs = new Set();
  for (const path of remaining.keys()) {
    for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) dirs.add(dir);
  }
  const verified = new Map();
  async function walk(relative = '') {
    for (const name of readdirSync(join(root, relative))) {
      const path = relative ? relative + '/' + name : name;
      if (!safePath(path)) throw new Error('unexpected path in candidate tree');
      const location = join(root, path);
      const stat = lstatSync(location);
      if (stat.isDirectory() && dirs.has(path)) { await walk(path); continue; }
      const entry = remaining.get(path);
      if (!stat.isFile() || !entry || (entry.bytes !== undefined && stat.size !== entry.bytes))
        throw new Error('unexpected file, directory, or size in candidate tree');
      const fd = openSync(location, fileFlags);
      try {
        const before = fstatSync(fd, {bigint: true});
        if (!before.isFile()) throw new Error('candidate file is not regular');
        const stream = createReadStream(location, {fd, autoClose: false});
        const hash = createHash('sha256');
        for await (const chunk of stream) hash.update(chunk);
        if (hash.digest('hex') !== entry.sha256 || signature(fstatSync(fd, {bigint: true})) !== signature(before))
          throw new Error('candidate file failed integrity verification');
        verified.set(path, signature(before));
      } finally { closeSync(fd); }
      remaining.delete(path);
    }
  }
  await walk();
  if (remaining.size) throw new Error('candidate tree is missing expected files');
  return {manifest, verified};
}

const TYPES = new Map(Object.entries({
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json',
  wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2',
  md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', map: 'application/json',
}));
const HEADERS = {
  'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};
const singleRange = (raw, size) => {
  const match = /^bytes=(\d+)-(\d*)$/.exec(raw);
  if (!match || size === 0) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) return null;
  return {start, end: Math.min(end, size - 1)};
};

// No incoming header is a credential by default. A future Azure adapter must establish
// the Easy Auth trust boundary before providing a trusted identity to this function.
export async function createCandidateServer({root, expected, authenticate = () => null, clock = Date.now}) {
  if (!matches(SHA256, expected?.manifestSha256) || !matches(SHA256, expected.targetSha256) || !matches(HOSTNAME, expected.hostname) ||
      !matches(GUID, expected.tenantId) || !matches(GUID, expected.principalId)) throw new Error('invalid independent server seal');
  const until = deadline(expected.expiresAt);
  if (clock() >= until) throw new Error('candidate has expired');
  if (until - clock() > 14 * 86_400_000) throw new Error('candidate expiry exceeds its maximum lifetime');
  const {manifest, verified} = await verifyDirectory(root, expected);
  if (clock() >= until) throw new Error('candidate expired during integrity checks');
  const files = new Map(manifest.files.map(file => [file.path, file]));
  let failed = false;
  return createServer(async (req, res) => {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    const deny = status => { res.statusCode = status; res.end(); };
    if (failed) return deny(503);
    if (clock() >= until) return deny(410);
    if (req.headersDistinct.host?.length !== 1 || req.headers.host !== expected.hostname) return deny(421);
    let identity;
    try { identity = await authenticate(req); } catch { return deny(401); }
    if (!identity) return deny(401);
    if (identity.tenantId !== expected.tenantId || identity.objectId !== expected.principalId) return deny(403);
    if (clock() >= until) return deny(410);
    if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); return deny(405); }

    // Match the raw request path. URL normalization could otherwise turn dot segments
    // or escaped separators into a resource name before the exact-path check.
    const path = req.url.split('?', 1)[0];
    if (path === '/__candidate') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({manifestSha256: expected.manifestSha256, expiresAt: expected.expiresAt}));
    }
    const name = path === '/' ? 'index.html' : path.slice(1);
    const file = path.startsWith('/') && safePath(name) ? files.get(name) : undefined;
    if (!file) return deny(404);
    const range = req.headers.range === undefined ? null : singleRange(req.headers.range, file.bytes);
    if (req.headers.range !== undefined && !range) {
      res.setHeader('Content-Range', `bytes */${file.bytes}`);
      return deny(416);
    }

    const location = join(root, 'static', name);
    let fd;
    try {
      fd = openSync(location, fileFlags);
      if (signature(fstatSync(fd, {bigint: true})) !== verified.get('static/' + name)) throw new Error('file changed');
    } catch {
      if (fd !== undefined) closeSync(fd);
      failed = true;
      return deny(503);
    }
    if (clock() >= until) { closeSync(fd); return deny(410); }
    res.setHeader('Content-Type', TYPES.get(name.split('.').at(-1)) ?? 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', range ? range.end - range.start + 1 : file.bytes);
    if (range) {
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${file.bytes}`);
    }
    if (req.method === 'HEAD' || file.bytes === 0) { closeSync(fd); return res.end(); }
    const stream = createReadStream(location, {fd, ...range});
    const timer = setTimeout(() => res.destroy(), Math.max(0, until - clock()));
    timer.unref();
    res.on('close', () => { clearTimeout(timer); stream.destroy(); });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
}

export const FIXTURE_TENANT = '00000000-0000-4000-8000-000000000001';
export const FIXTURE_PRINCIPAL = '00000000-0000-4000-8000-000000000002';
export const FIXTURE_HOST = 'atlas-a1-fixture.azurewebsites.net';

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    if (process.argv.length !== 2 || process.env.AZURE_A1_LOCAL_FIXTURE !== '1') throw new Error('A1 enables loopback fixtures only');
    const port = Number(process.env.PORT || 4179);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid loopback port');
    const server = await createCandidateServer({
      root: dirname(fileURLToPath(import.meta.url)),
      expected: {manifestSha256: process.env.AZURE_A1_MANIFEST_SHA256, targetSha256: process.env.AZURE_A1_TARGET_SHA256,
        expiresAt: process.env.AZURE_A1_EXPIRES_AT, hostname: FIXTURE_HOST, tenantId: FIXTURE_TENANT, principalId: FIXTURE_PRINCIPAL},
      authenticate: req => req.socket.remoteAddress === '127.0.0.1' && req.headersDistinct['x-atlas-a1-fixture']?.length === 1 &&
        req.headers['x-atlas-a1-fixture'] === 'synthetic' ? {tenantId: FIXTURE_TENANT, objectId: FIXTURE_PRINCIPAL} : null,
    });
    server.on('error', () => { console.error('Azure A1 loopback listener failed'); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log('Azure A1 loopback fixture listening'));
  } catch (error) {
    console.error('Azure A1 startup refused: ' + error.message);
    process.exitCode = 1;
  }
}
