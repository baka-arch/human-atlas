// The build prepends the release manifest. Only verified responses enter its cache.
const prefix = 'human-atlas-release-';
const cacheName = prefix + release.release;
const inFlight = new Map();

async function download(path) {
  const response = await fetch(path, {cache: 'reload'});
  if (!response.ok) throw new Error('Network');
  const bytes = await response.clone().arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    b => b.toString(16).padStart(2, '0')).join('');
  // Static hosts can apply Content-Encoding to a .gz asset.
  if (digest !== release.hashes[path] && !(path.endsWith('.gz') && digest === release.hashes[path.slice(0,-3)])) {
    throw new Error('ReleaseMismatch');
  }
  return response;
}

async function asset(path, requireStorage) {
  let cache;
  try {
    cache = await caches.open(cacheName);
    const cached = await cache.match(path);
    if (cached) return cached;
  } catch (error) {
    if (requireStorage) throw error;
    return download(path);
  }
  if (!inFlight.has(path)) {
    inFlight.set(path, (async () => {
      const response = await download(path);
      try {
        await cache.put(path, response.clone());
        return {response};
      } catch (storageError) {
        return {response, storageError};
      }
    })().finally(() => inFlight.delete(path)));
  }
  const {response, storageError} = await inFlight.get(path);
  if (requireStorage && storageError) throw storageError;
  return response.clone();
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await Promise.all(release.shell.map(path => asset(path, true)));
    // Carry explicit offline downloads across updates before retiring the old worker.
    for (const name of await caches.keys()) {
      if (name === cacheName || !(name.startsWith(prefix) || name === 'bhms-atlas-v2')) continue;
      const previous = await caches.open(name);
      const saved = await previous.match('/__atlas_saved_pack');
      let variant = saved && await saved.text();
      if (name === 'bhms-atlas-v2') {
        const metadata = await previous.match('/models/atlas.json');
        if (metadata) {
          const {chunks} = await metadata.json().catch(() => ({}));
          for (const format of ['gzip', 'url']) {
            if (chunks?.length && (await Promise.all(chunks.map(c => previous.match(c[format] || c.url)))).every(Boolean)) {
              variant = format === 'gzip' ? 'compressed' : 'raw';
              break;
            }
          }
        }
      }
      if (!['compressed','raw'].includes(variant)) continue;
      for (const path of [...release.assets, ...release[variant]]) await asset(path, true);
      await (await caches.open(cacheName)).put('/__atlas_saved_pack', new Response(variant));
      break;
    }
  })());
});
self.addEventListener('activate', event => {
  // The default waiting lifecycle keeps the previous release alive for open tabs.
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if ((name.startsWith(prefix) && name !== cacheName) || name === 'bhms-atlas-v2') await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  // A document navigation can target a release asset (for example the credits).
  // Reserve the shell fallback for viewer routes and the explicit index.
  let path = url.pathname;
  if (event.request.mode === 'navigate' && !Object.hasOwn(release.hashes, path) &&
      (path === '/index.html' || !path.split('/').pop().includes('.'))) path = '/';
  if (!Object.hasOwn(release.hashes, path)) return;
  const response = asset(path, false);
  if (event.request.mode === 'navigate' && path === '/ATTRIBUTION.md') {
    // Display the verified source inline even in engines without a Markdown viewer.
    event.respondWith(response.then(file => new Response(file.body, {
      headers: {'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff'}
    })));
  } else {
    event.respondWith(response);
  }
});

self.addEventListener('message', event => {
  const {type, entry, gzip} = event.data || {};
  const port = event.ports[0];
  if (!port || !['status','download'].includes(type)) return;
  event.waitUntil((async () => {
    try {
      if (!release.shell.includes(entry)) throw new Error('ReleaseMismatch');
      const files = [...new Set([...release.shell, ...release.assets, ...(gzip ? release.compressed : release.raw)])];
      const cache = await caches.open(cacheName);
      let done = 0;
      for (const path of files) {
        if (type === 'download') await asset(path, true);
        if (await cache.match(path)) done++;
        if (type === 'download') port.postMessage({progress: done, total: files.length});
      }
      if (done === files.length && !(await cache.match('/__atlas_saved_pack'))) {
        await cache.put('/__atlas_saved_pack', new Response(gzip ? 'compressed' : 'raw'));
      }
      port.postMessage({state: done === files.length ? 'ready' : 'partial'});
    } catch (e) {
      port.postMessage({state: 'error', reason: e.name === 'QuotaExceededError' ? 'Storage is full.' :
        e.message === 'ReleaseMismatch' ? 'Atlas updated. Close atlas tabs and reopen online.' : 'Download incomplete. Reconnect and retry.'});
    }
  })());
});
