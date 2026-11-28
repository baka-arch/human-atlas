"""Run after npm run build. Uses the same Playwright/Chromium setup as the clinical smoke test."""
import hashlib
import json
import os
import re
from pathlib import Path
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

root = Path('dist').resolve()
worker = (root / 'sw.js').read_text()
manifest, implementation = worker.split('\n', 1)
release = json.loads(manifest.removeprefix('const release = ').removesuffix(';'))
second_html = (root / 'index.html').read_bytes().replace(b'<title>', b'<title>Release two - ')
release['release'] += '-test-update'
release['hashes']['/'] = hashlib.sha256(second_html).hexdigest()
second_worker = ('const release = ' + json.dumps(release) + ';\n' + implementation).encode()


class Host(SimpleHTTPRequestHandler):
    offline = False
    updated = False
    interrupt = False
    requests = []

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

    def log_message(self, *args):
        pass

    def do_GET(self):
        self.requests.append(self.path)
        if self.offline:
            self.send_error(503)
        elif self.interrupt and 'allen-remedies' in self.path:
            self.send_error(503)
        elif self.updated and self.path in ('/', '/sw.js'):
            data, mime = (second_html, 'text/html') if self.path == '/' else (second_worker, 'application/javascript')
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()


host = ThreadingHTTPServer(('127.0.0.1', 0), Host)
Thread(target=host.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{host.server_port}'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    context = browser.new_context(viewport={'width':1440,'height':900})
    page = context.new_page()
    page.goto(origin)
    page.wait_for_function("document.querySelector('canvas') && !document.querySelector('.loading')", timeout=90000)
    expect(page.get_by_role('button',name='Download for offline')).to_be_visible()
    assert not any('allen-remedies' in path or 'bhms-pathology-data' in path for path in Host.requests)
    Host.interrupt = True
    page.get_by_role('button',name='Download for offline').click()
    retry = page.get_by_role('button',name='Download incomplete. Reconnect and retry.')
    expect(retry).to_be_visible(timeout=60000)
    Host.interrupt = False
    sw = context.service_workers[0]
    sw.evaluate("""() => { const put = Cache.prototype.put; Cache.prototype.put = function(...args) {
      Cache.prototype.put = put; throw new DOMException('Test quota', 'QuotaExceededError');
    }; }""")
    retry.click()
    quota = page.get_by_role('button',name='Storage is full.')
    expect(quota).to_be_visible()
    quota.click()
    ready = page.get_by_role('button',name='Ready for offline use')
    expect(ready).to_be_visible(timeout=60000)
    page.reload()
    expect(ready).to_be_visible()
    page.close()
    Host.offline = True
    context.set_offline(True)
    page = context.new_page()
    page.goto(origin)
    page.wait_for_function("document.querySelector('canvas') && !document.querySelector('.loading')",timeout=90000)
    page.get_by_role('button',name='Remedy index and compare').click()
    expect(page.get_by_role('region',name='Remedy index')).to_contain_text('Compare',ignore_case=True)
    Host.offline = False
    context.set_offline(False)
    page.wait_for_function('navigator.onLine')
    page.evaluate("caches.open('unrelated-test')")
    Host.updated = True
    page.evaluate("""async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
      if (registration.waiting) return;
      const worker = registration.installing;
      if (!worker) throw Error('No update installing');
      await new Promise((resolve, reject) => worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') resolve();
        if (worker.state === 'redundant') reject(Error('Update failed to install'));
      }));
    }""")
    assert not page.title().startswith('Release two')
    # Observe activation from the waiting worker. Opening a new controlled page
    # immediately after closing the old one can legitimately keep the old worker alive.
    updated_worker = next(w for w in context.service_workers if w.evaluate(
        "typeof release !== 'undefined' && release.release.endsWith('-test-update')"))
    page.close()
    updated_worker.evaluate("""async () => {
      const worker = self.registration.installing || self.registration.waiting || self.registration.active;
      if (worker.state === 'activated') return;
      await new Promise(resolve => worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') resolve();
      }));
    }""")
    Host.offline = True
    context.set_offline(True)
    page = context.new_page()
    page.goto(origin)
    expect(page).to_have_title(re.compile('^Release two'))
    assert page.evaluate("caches.keys().then(keys=>keys.filter(k=>k.startsWith('human-atlas-release-')).length===1)")
    expect(page.get_by_role('button',name='Ready for offline use')).to_be_visible()
    assert page.evaluate("caches.has('unrelated-test')")
    browser.close()
host.shutdown()
print('Cold load, interrupted download, quota retry, offline reopen, deferred study content, reconnect and version transition passed.')
