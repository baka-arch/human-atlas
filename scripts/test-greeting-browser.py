"""Header greeting and profile initials: fit at the reference viewports, accessible text, clock boundaries."""
from datetime import datetime
import json
import os
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import REFERENCE_VIEWPORTS, greeting

origin = sys.argv[1].rstrip('/')
LONG = 'Professor Annapurna Venkataraghavan-Iyer'
assert len(LONG) == 40
NAMES = ['', 'Dr. Riya', LONG]
failures = []


def check(condition, message):
    if not condition:
        failures.append(message)
        print('FAIL', message, flush=True)


def registry(name):
    profile = {'id': 'greeting-profile', 'displayName': name, 'kind': 'local', 'createdAt': '2026-12-08T00:00:00Z'}
    return json.dumps({'version': 1, 'activeId': profile['id'], 'legacyOwnerId': None, 'profiles': [profile]})


def seed(context, name, theme):
    # The model is not needed for the header; aborting it keeps every viewport fast and deterministic.
    context.route('**/models/**', lambda route: route.abort())
    context.add_init_script(f"""localStorage.setItem('human-atlas.profiles.v1',{json.dumps(registry(name))});
        localStorage.setItem('bhms-theme','{theme}');""")


MEASURE = """element => {
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    const name = element.querySelector('.profile-greeting-name');
    const range = document.createRange();
    let nameRight = null;
    if (name) { range.selectNodeContents(name); nameRight = range.getBoundingClientRect().right; }
    const shell = document.querySelector('.app-shell').getBoundingClientRect();
    return {text: element.textContent, compact: element.dataset.compact === 'true', visible: box.width > 0,
        right: box.right, nameRight, scroll: element.scrollWidth, client: element.clientWidth,
        nameScroll: name ? name.getBoundingClientRect().width : 0,
        fontSize: style.fontSize, shellHeight: Math.round(shell.height), shellWidth: Math.round(shell.width),
        salutationWidth: name ? name.previousElementSibling.getBoundingClientRect().width : null,
        shown: element.dataset.compact === 'true' ? name.textContent : element.textContent};
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    rows = []
    for width, height in REFERENCE_VIEWPORTS:
        for theme in ('day', 'night'):
            baseline = None
            for name in NAMES:
                label = f'{width}x{height} {theme} {name or "guest"!r}'
                context = browser.new_context(viewport={'width': width, 'height': height}, reduced_motion='reduce',
                                              service_workers='block')
                seed(context, name, theme)
                page = context.new_page()
                page.goto(origin, wait_until='domcontentloaded')
                node = page.locator('.profile-greeting')
                expect(node).to_have_text(greeting(name))
                page.evaluate('document.fonts.ready')
                page.wait_for_timeout(50)
                m = node.evaluate(MEASURE)
                if baseline is None:
                    baseline = m
                check(m['fontSize'] == baseline['fontSize'], label + ' greeting font size changed')
                check(m['shellHeight'] == baseline['shellHeight'] and m['shellWidth'] == baseline['shellWidth'],
                      label + ' header size changed')
                if m['visible']:
                    if name == 'Dr. Riya':
                        # The whole name is always visible: either the full greeting fits, or the name is shown alone.
                        check(m['nameRight'] <= m['right'] + 0.5, label + ' name is truncated')
                        check(m['compact'] or m['scroll'] <= m['client'], label + ' full greeting clipped without compacting')
                    if not name:
                        check(m['scroll'] <= m['client'], label + ' guest salutation clipped')
                    if name and not m['compact']:
                        check(m['scroll'] <= m['client'], label + ' full greeting shown but clipped')
                    if m['compact']:
                        check(m['salutationWidth'] <= 1, label + ' compact greeting still shows the salutation')
                rows.append(f"{label}: {'hidden (rail)' if not m['visible'] else ('name only' if m['compact'] else 'full')}"
                            f" {m['client']}px, shown {m['shown']!r}")
                print(rows[-1], flush=True)
                context.close()

    # Clock boundaries: the timer crosses noon, and a resume after a long background updates on visibility.
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Asia/Kolkata',
                                  reduced_motion='reduce', service_workers='block')
    seed(context, 'Dr. Riya', 'day')
    page = context.new_page()
    page.clock.install(time=datetime.fromisoformat('2026-12-08T11:59:50+05:30'))
    page.goto(origin, wait_until='domcontentloaded')
    node = page.locator('.profile-greeting')
    expect(node).to_have_text('Good morning, Dr. Riya')
    page.clock.run_for(15000)
    expect(node).to_have_text('Good afternoon, Dr. Riya')
    page.clock.set_system_time(datetime.fromisoformat('2026-12-08T17:05:00+05:30'))
    page.evaluate("""() => {
        Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    expect(node).to_have_text('Good evening, Dr. Riya')
    # Overnight in the background: resume at 04:59:50 still says evening, then the boundary timer reaches 05:00.
    page.clock.set_system_time(datetime.fromisoformat('2026-12-09T04:59:50+05:30'))
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(node).to_have_text('Good evening, Dr. Riya')
    page.clock.run_for(15000)
    expect(node).to_have_text('Good morning, Dr. Riya')
    print('Clock boundaries 11:59:50 to noon (timer), 17:05 on resume (visibility), 04:59:50 resume then 05:00 (timer) passed.', flush=True)

    # Profile manager initials ignore honorifics; guests keep G.
    page.get_by_role('button', name='Manage local profiles').click()
    avatar = page.locator('.profile-identity .profile-avatar')
    expect(avatar).to_have_text('R')
    page.get_by_label('New local profile').fill('Prof. Meera')
    page.get_by_role('button', name='Add local profile').click()
    expect(node).to_have_text('Good morning, Prof. Meera')
    page.get_by_role('button', name='Manage local profiles').click()
    expect(page.locator('.profile-identity .profile-avatar')).to_have_text('M')
    initials = page.locator('.profile-list .profile-avatar').all_inner_texts()
    check(sorted(initials) == ['M', 'R'], f'profile list initials {initials}')
    print(f'Profile initials: Dr. Riya R, Prof. Meera M, list {sorted(initials)}.', flush=True)
    context.close()
    browser.close()

if failures:
    raise SystemExit(f'{len(failures)} greeting failures')
print(f'Greeting passed: {len(REFERENCE_VIEWPORTS)} viewports x 2 themes x guest, Dr. Riya and 40 characters; '
      'full accessible text, no font or header change, name never truncated when shown alone.', flush=True)
