from browser_profile import complete_onboarding
"""Run after npm run build. Uses the same Playwright/Chromium setup as the clinical smoke test."""
import hashlib
import json
import os
import re
import sys
from collections import deque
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


# Software WebGL and CacheStorage run on shared CI CPUs. Bound document
# delivery separately from the observable, fully loaded atlas.
NAVIGATION_MS = 60000
READY_MS = 90000


def open_atlas(page, origin, *, reload=False, controlled=True):
    options = dict(wait_until='domcontentloaded', timeout=NAVIGATION_MS)
    response = page.reload(**options) if reload else page.goto(origin, **options)
    complete_onboarding(page)
    assert response and response.ok, f'Atlas navigation returned {response}'
    if controlled:
        assert response.from_service_worker, 'Expected a worker-served navigation'
    page.wait_for_function(
        "navigator.serviceWorker.controller?.state === 'activated' && "
        "document.querySelector('canvas') && !document.querySelector('.loading')",
        timeout=READY_MS)
    if controlled:
        expect(page.get_by_role('button', name='Ready for offline use')).to_be_visible(timeout=READY_MS)


def run(context, origin):
    page = context.new_page()
    open_atlas(page, origin, controlled=False)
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
    open_atlas(page, origin, reload=True)
    page.close()
    Host.offline = True
    context.set_offline(True)
    page = context.new_page()
    open_atlas(page, origin)
    assert page.evaluate("""async () => {
        const faces = await document.fonts.load('400 14px Inter', 'Human Atlas');
        return faces.some(face => face.family === 'Inter' && face.status === 'loaded');
    }"""), 'The bundled Inter face must load in a new offline page'
    assert page.evaluate("async () => (await fetch('/fonts/Inter-LICENSE.txt')).ok"), 'The font licence must be cached'
    for notice in ('/LICENSE.txt','/THIRD-PARTY-NOTICES.txt','/ATTRIBUTION.md','/ICON-LICENSE.txt'):
        assert page.evaluate("async path => (await fetch(path)).ok",notice), notice+' must be cached'
    # Licence notices open from About without a network.
    if not page.get_by_role('button',name='About this atlas',exact=True).first.is_visible():
        page.get_by_role('button',name='Study tools menu',exact=True).click()
    page.get_by_role('button',name='About this atlas',exact=True).first.click()
    page.locator('.licence-notice summary',has_text='Human Atlas licence').click()
    expect(page.get_by_label('Human Atlas licence text')).to_contain_text('Copyright (c) 2026 ashemag')
    page.locator('.licence-notice summary',has_text='Open-source notices').click()
    expect(page.get_by_label('Open-source notices text')).to_contain_text('androidx.webkit:webkit:1.14.0')
    # The privacy summary and educational notice are part of the bundle and open offline too.
    expect(page.get_by_role('heading',name='Educational use',exact=True)).to_be_visible()
    expect(page.get_by_role('heading',name='Privacy',exact=True)).to_be_attached()
    page.locator('.about-notice summary',has_text='Export and removal').click()
    expect(page.locator('.about-notice[open]')).to_contain_text('uninstall Human Atlas')
    page.locator('.about-notice summary',has_text='Historical texts and modern summaries').click()
    expect(page.locator('.about-notice[open]').first).to_contain_text('not evidence-based medical guidance')
    page.keyboard.press('Escape')
    expect(page.locator('.about-sheet')).to_have_count(0)
    page.get_by_role('button',name='Study & Spotter').click()
    page.get_by_role('button',name='Study cards',exact=True).click()
    expect(page.get_by_role('article')).to_contain_text('BodyParts3D 4.0')
    page.get_by_role('button',name='Spotter',exact=True).click()
    page.get_by_label('Mode',exact=True).select_option('Examination')
    page.get_by_role('button',name='Start session').click()
    page.get_by_role('radio').first.check()
    page.get_by_role('button',name='Submit examination').click()
    expect(page.get_by_role('heading',name='Results')).to_be_visible()
    page.get_by_role('button',name='Close learning').click()
    page.get_by_role('button',name='Labels and dissection').click()
    page.get_by_label('Selected structure label').check()
    page.get_by_label('Enable section plane').check()
    page.get_by_label('Orientation').select_option('transverse')
    expect(page.get_by_role('region',name='Labels and dissection')).to_contain_text('superior')
    page.get_by_role('button',name='Close dissection').click()
    page.get_by_role('button',name='Materia Medica',exact=True).click()
    expect(page.get_by_role('region',name='Remedy index')).to_contain_text('Compare',ignore_case=True)
    credits=context.new_page()
    document=credits.goto(origin+'/ATTRIBUTION.md',wait_until='commit')
    assert document and document.ok and document.from_service_worker
    assert document.headers["content-type"].split(";")[0] == "text/plain"
    expect(credits.locator('body')).to_contain_text('Anatomy data attribution')
    expect(credits.locator('canvas')).to_have_count(0)
    credits.close()
    Host.offline = False
    context.set_offline(False)
    page.wait_for_function('navigator.onLine')
    page.evaluate("caches.open('unrelated-test')")
    Host.updated = True
    page.evaluate("""timeout => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Update installation timed out')), timeout);
      async function install() {
        const registration = await navigator.serviceWorker.ready;
        await registration.update();
        const candidate = registration.waiting || registration.installing;
        if (!candidate) throw Error('No update candidate');
        await new Promise((installed, failed) => {
          function check() {
            if (candidate.state === 'installed') installed();
            if (candidate.state === 'redundant') failed(Error('Update failed to install'));
          }
          candidate.addEventListener('statechange', check);
          check();
        });
      }
      install().then(resolve, reject).finally(() => clearTimeout(timer));
    })""", READY_MS)
    assert not page.title().startswith('Release two')
    # Observe activation from the waiting worker. Opening a new controlled page
    # immediately after closing the old one can legitimately keep the old worker alive.
    updated_worker = next(w for w in context.service_workers if w.evaluate(
        "typeof release !== 'undefined' && release.release.endsWith('-test-update')"))
    updated_worker.evaluate("""() => {
      self.activationTarget = self.registration.waiting;
      if (self.activationTarget?.state !== 'installed') throw Error('Expected installed update');
    }""")
    page.close()
    updated_worker.evaluate("""timeout => new Promise((resolve, reject) => {
      const worker = self.activationTarget;
      const timer = setTimeout(() => reject(Error('Activation timeout: ' + worker.state)), timeout);
      function check() {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          clearTimeout(timer);
          worker.removeEventListener('statechange', check);
          if (worker.state === 'activated') resolve(); else reject(Error('Update became redundant'));
        }
      }
      worker.addEventListener('statechange', check);
      check();
    })""", READY_MS)
    Host.offline = True
    context.set_offline(True)
    page = context.new_page()
    open_atlas(page, origin)
    expect(page).to_have_title(re.compile('^Release two'))
    assert page.evaluate("caches.keys().then(keys=>keys.filter(k=>k.startsWith('human-atlas-release-')).length===1)")
    expect(page.get_by_role('button',name='Ready for offline use')).to_be_visible()
    assert page.evaluate("caches.has('unrelated-test')")


def exercise(browser, origin):
    context = browser.new_context(viewport={'width':1440,'height':900})
    pending = set()
    recent = deque(maxlen=30)
    context.on('request', lambda r: pending.add(r))
    context.on('requestfinished', lambda r: pending.discard(r))

    def failed(request):
        pending.discard(request)
        recent.append(f'{request.failure}: {request.url}')

    def response_received(response):
        if response.request.is_navigation_request() or not response.ok:
            recent.append(f'{response.status} worker={response.from_service_worker} {response.url}')

    context.on('requestfailed', failed)
    context.on('response', response_received)
    context.on('page', lambda page: page.on('pageerror', lambda error: recent.append(str(error))))
    try:
        run(context, origin)
    except Exception:
        print('Navigation/errors:', list(recent), 'pending:', [r.url for r in pending],
              'last server requests:', Host.requests[-15:], 'offline:', Host.offline,
              'update served:', Host.updated, file=sys.stderr)
        for page in context.pages:
            try:
                print('Page state:', page.locator('html').evaluate("""async () => Promise.race([
                  (async () => {
                    const r = await navigator.serviceWorker.getRegistration();
                    const cachesSeen = {};
                    for (const key of await caches.keys()) {
                      const cache = await caches.open(key);
                      cachesSeen[key] = {files:(await cache.keys()).length,
                        shell:!!await cache.match('/'), saved:!!await cache.match('/__atlas_saved_pack')};
                    }
                    return {url:location.href, document:document.readyState, loading:document.querySelector('.loading')?.textContent,
                      controller:navigator.serviceWorker.controller?.state, installing:r?.installing?.state,
                      waiting:r?.waiting?.state, active:r?.active?.state, cachesSeen};
                  })(), new Promise(resolve => setTimeout(() => resolve('storage inspection timed out'), 3000))
                ])""", timeout=5000), file=sys.stderr)
            except Exception as error:
                print('Diagnostic page unavailable:', error, file=sys.stderr)
        raise
    finally:
        context.close()


host = ThreadingHTTPServer(('127.0.0.1', 0), Host)
Thread(target=host.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                    args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        exercise(browser, f'http://127.0.0.1:{host.server_port}')
        browser.close()
finally:
    host.shutdown()
    host.server_close()
print('Cold load, interrupted download, quota retry, offline reopen, deferred study content, reconnect and version transition passed.')
