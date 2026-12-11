"""Privacy and educational notices in About, and the app's own network footprint.

1. A fresh guest goes through onboarding, loads the anatomy, opens About, every privacy, educational
   and licence disclosure: every request (page and service worker) must stay on the app's origin.
2. At the eight reference viewports in day and night: the notices are present and reachable by
   keyboard, text meets AA contrast, disclosures and links have 44px targets, nothing overflows,
   and the existing licence notices and record-level historical notice remain.
Offline access to the same notices is covered by scripts/test-offline-browser.py.
"""
import json
import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_profile import REFERENCE_VIEWPORTS, complete_onboarding, assert_focus_ring, wait_surface_settled

origin = sys.argv[1].rstrip('/')
app_origin = '{0.scheme}://{0.netloc}'.format(urlsplit(origin))
failures = []
DISCLOSURES = ['Historical texts and modern summaries', 'What is stored on this device', 'Export and removal',
               'Network, backup and accounts']
LICENCES = ['Sources and attribution', 'Human Atlas licence', 'Open-source notices', 'Inter typeface licence',
            'Lucide icon licence']


def check(condition, message):
    if not condition:
        failures.append(message)
        print('FAIL', message, flush=True)


def open_about(page):
    about = page.get_by_role('button', name='About this atlas', exact=True).first
    if not about.is_visible():
        page.get_by_role('button', name='Study tools menu', exact=True).click()
    about.click()
    expect(page.locator('.about-sheet')).to_be_visible()
    wait_surface_settled(page, '.about-sheet')


AUDIT = """() => {
    const sheet = document.querySelector('.about-sheet');
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    const rgba = c => { ctx.clearRect(0,0,1,1); ctx.fillStyle = c; ctx.fillRect(0,0,1,1); return [...ctx.getImageData(0,0,1,1).data]; };
    const blend = (u, o) => u.map((v, i) => v * (1 - o[3] / 255) + o[i] * o[3] / 255);
    const lum = rgb => rgb.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126,.7152,.0722][i], 0);
    const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
    const problems = [];
    const box = sheet.getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) problems.push({sheetOutside: [box.left, box.right, innerWidth]});
    if (sheet.scrollWidth > sheet.clientWidth + 1) problems.push({overflowX: sheet.scrollWidth - sheet.clientWidth});
    const scope = [...sheet.querySelectorAll('.about-notices, .licence-notices')];
    for (const root of scope) {
        const r = root.getBoundingClientRect();
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5) problems.push({sectionOutside: root.className});
        for (const e of root.querySelectorAll('summary, a[href]')) {
            if (!shown(e)) continue;
            const t = e.getBoundingClientRect();
            if (t.height < 43.5) problems.push({target: e.textContent.trim().slice(0, 40), h: t.height});
        }
        for (const e of root.querySelectorAll('h3, p, li, summary span, summary small, strong, a')) {
            if (!shown(e) || !e.textContent.trim()) continue;
            let bg = [255,255,255]; const chain = [];
            for (let n = e; n; n = n.parentElement) chain.unshift(n);
            for (const n of chain) bg = blend(bg, rgba(getComputedStyle(n).backgroundColor));
            const fg = blend(bg, rgba(getComputedStyle(e).color));
            const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
            if (ratio < 4.5) problems.push({contrast: e.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100});
        }
    }
    return {problems, sections: scope.length, pageOverflow: document.documentElement.scrollWidth > innerWidth};
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

    # 1. Network footprint of a fresh session, including the service worker's own fetches.
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
    seen = []
    context.on('request', lambda request: seen.append(request.url))
    page = context.new_page()
    page.goto(origin, wait_until='domcontentloaded', timeout=60000)
    complete_onboarding(page)
    page.wait_for_function("document.querySelector('canvas') && !document.querySelector('.loading')", timeout=120000)
    open_about(page)
    for title in DISCLOSURES:
        page.locator('.about-notice summary', has_text=title).click()
    for title in LICENCES:
        page.locator('.licence-notice summary', has_text=title).click()
        expect(page.get_by_label(title + ' text')).to_be_visible(timeout=30000)
    expect(page.locator('.about-notice[open]')).to_have_count(len(DISCLOSURES))
    check(page.get_by_text('Sign-in is turned off in this version.').is_visible(), 'unconfigured build must say sign-in is off')
    page.keyboard.press('Escape')
    page.wait_for_timeout(1500)
    foreign = sorted({url for url in seen if not url.startswith(app_origin + '/') and not url.startswith(('data:', 'blob:'))})
    check(not foreign, f'requests left the app origin: {foreign}')
    print(f'Network: {len(seen)} requests, all to {app_origin} (no other origin).', flush=True)
    # External links carry no referrer and open a new browsing context only when tapped.
    check(page.evaluate("document.querySelector('meta[name=referrer]')?.content") == 'no-referrer', 'no-referrer policy missing')
    context.close()

    # 2. Reference viewports in both themes.
    registry = json.dumps({'version': 1, 'activeId': 'privacy-profile', 'legacyOwnerId': None, 'profiles': [
        {'id': 'privacy-profile', 'displayName': 'Dr. Riya', 'kind': 'local', 'createdAt': '2026-12-09T00:00:00Z'}]})
    for width, height in REFERENCE_VIEWPORTS:
        for theme in ('day', 'night'):
            label = f'{width}x{height} {theme}'
            touch = width < 768 or height < 600
            context = browser.new_context(viewport={'width': width, 'height': height}, reduced_motion='reduce',
                                          service_workers='block', has_touch=touch)
            # The model is not needed for About; aborting it keeps every viewport fast.
            context.route('**/models/**', lambda route: route.abort())
            context.add_init_script(f"""localStorage.setItem('human-atlas.profiles.v1',{json.dumps(registry)});
                localStorage.setItem('bhms-theme','{theme}');""")
            page = context.new_page()
            page.goto(origin, wait_until='domcontentloaded')
            expect(page.locator('[data-atlas-entry="viewer"]')).to_be_visible(timeout=30000)
            open_about(page)
            sheet = page.locator('.about-sheet')
            expect(sheet.get_by_role('heading', name='Educational use', exact=True)).to_be_attached()
            expect(sheet.get_by_role('heading', name='Privacy', exact=True)).to_be_attached()
            expect(sheet.get_by_role('heading', name='Licences and notices', exact=True)).to_be_attached()
            expect(sheet.locator('.historical-notice')).to_have_count(1)
            expect(sheet.locator('.licence-notice:not(.about-notice)')).to_have_count(len(LICENCES))
            expect(sheet).to_contain_text('not a diagnostic or surgical tool')
            # Keyboard: each disclosure is focusable with a visible ring and opens with Enter.
            page.keyboard.press('Shift')  # keyboard modality, so :focus-visible applies as it does for Tab users
            for title in DISCLOSURES:
                summary = sheet.locator('.about-notice summary', has_text=title)
                summary.scroll_into_view_if_needed()
                assert_focus_ring(page, summary, label + ' ' + title)
                page.keyboard.press('Enter')
            expect(sheet.locator('.about-notice[open]')).to_have_count(len(DISCLOSURES))
            result = page.evaluate(AUDIT)
            check(result['sections'] == 3, f'{label} expected 3 notice sections, got {result["sections"]}')
            check(not result['problems'] and not result['pageOverflow'], f'{label} {result}')
            print(f'{label}: notices present, keyboard and focus ok, {len(result["problems"])} problems', flush=True)
            page.keyboard.press('Escape')
            expect(page.locator('.about-sheet')).to_have_count(0)
            context.close()
    browser.close()

if failures:
    print(f'{len(failures)} privacy notice checks failed', flush=True)
    sys.exit(1)
print('Privacy and educational notice checks passed.', flush=True)
