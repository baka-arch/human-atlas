from browser_profile import complete_onboarding
"""Production smoke test. Serve dist and pass its URL. Requires Playwright and Chromium."""
import json
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright


def test_navigation(browser, url):
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
    favorite = {"organ": "Stomach", "pathology": "Chronic Gastritis / Dyspepsia",
                "key": "Stomach::Chronic Gastritis / Dyspepsia"}
    # The worker, canvas and controls are real. Only the optional tool host is simulated.
    page.add_init_script("""
        window.atlasTestTools = new Map();
        document.modelContext = {registerTool(tool) { window.atlasTestTools.set(tool.name, tool); }};
    """)
    page.add_init_script("localStorage.setItem('bhms-exam-favorites', %s)" %
                         json.dumps(json.dumps([favorite])))
    page.goto(url)
    complete_onboarding(page)
    page.locator('canvas').wait_for()
    expect(page.locator('.loading')).to_have_count(0, timeout=90000)
    sheet = page.locator('.detail-sheet')
    isolate = sheet.get_by_role('button', name='Isolate structure')
    anatomy = sheet.get_by_role('tab', name='Anatomy', exact=True)

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def disease(organ):
        button('Clinical').click()
        group = page.locator('.disease-group').filter(has=page.get_by_role('heading', name=organ, exact=True))
        item = group.get_by_role('button').first
        pathology = item.locator('span').first.inner_text()
        item.click()
        expect(sheet.get_by_role('button', name=pathology, exact=False).first).to_have_attribute('aria-expanded', 'true')

    disease('Ear')
    expect(sheet).to_contain_text('Clinical study only.')
    expect(anatomy).to_be_disabled()
    expect(isolate).to_be_disabled()
    disease('Eye')
    anatomy.click()
    expect(sheet).to_contain_text('FMA12514, FMA12515')
    expect(sheet.locator('.member-list button')).to_have_count(17)
    disease('Urinary Bladder')
    anatomy.click()
    expect(sheet).to_contain_text('FMA15900')
    isolate.click()
    expect(sheet).to_have_class(re.compile('is-isolated'))
    # The isolated bladder is framed in the unobscured viewport at this desktop size.
    # React commits the sheet before the scene consumes its new state on RAF.
    page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    page.mouse.click(678, 420)
    expect(isolate).to_be_visible()
    expect(sheet).to_contain_text('FMA15900')

    button('Exam favorites').click()
    page.locator('.fav-row button').first.click()
    expect(sheet.get_by_role('button', name=favorite['pathology'], exact=False).first).to_have_attribute('aria-expanded', 'true')
    available = page.get_by_role('button', name='Search anatomy', exact=True)
    available.click()
    page.get_by_role('combobox').fill('femur')
    page.get_by_role('option').filter(has_text='2 pieces').first.click()
    expect(sheet.locator('.structure-title')).to_have_text('femur', ignore_case=True)
    expect(sheet.locator('.member-list button')).to_have_count(2)
    sheet.locator('.member-list button').first.click()
    expect(sheet.locator('.structure-meta')).to_contain_text('Selected pieces1')
    isolate.click()
    button('Assemble and reset').click()
    expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
    expect(page.locator('.explode-label output')).to_contain_text('0%')

    result = page.evaluate("""() => {
      const find = atlasTestTools.get('find_anatomy');
      const bladder = find.execute({query:'FMA15900'})[0];
      return atlasTestTools.get('inspect_anatomical_structure').execute({id:bladder.id});
    }""")
    assert result['id'] == 'FMA15900'
    expect(sheet).to_contain_text('FMA15900')
    sheet.get_by_role('tab', name='Clinical & Materia Medica').click()
    expect(sheet.locator('.clinical-intro')).to_contain_text('urinary bladder')
    button('Assemble and reset').click()
    print('Desktop disease, favorite, canvas, search, isolate/reset and WebMCP routes passed.', flush=True)
    button('Switch to night-study theme').click()
    for width, height in [(390, 844), (844, 390)]:
        page.set_viewport_size({'width': width, 'height': height})
        disease('Ear')
        expect(isolate).to_be_disabled()
        expect(sheet).to_contain_text('Otitis Media & Ear Conditions')
        sheet.locator('[data-slot="sheet-close"]').click()
        print(f'{width}×{height} night theme navigation passed.', flush=True)


# Clinical Immersion Phase 4: drawer, clinical tab and comparison layout contracts.
AUDIT = r"""(root) => {
  const parse = c => {
    let m = c.match(/rgba?\(([^)]+)\)/);
    if (m) { const v = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
    m = c.match(/color\(srgb ([^)]+)\)/);
    if (m) { const v = m[1].split(/[ \/]+/).filter(Boolean).map(Number); return [v[0]*255, v[1]*255, v[2]*255, v[3] ?? 1]; }
    return [0, 0, 0, 0];
  };
  const blend = (top, under) => { const a = top[3]; return [0,1,2].map(i => top[i]*a + under[i]*(1-a)).concat(1); };
  const background = el => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; }
    let out = [255, 255, 255, 1];
    for (const c of layers.reverse()) out = blend(c, out);
    return out;
  };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v/12.92 : ((v+.055)/1.055)**2.4; }; return .2126*f(c[0]) + .7152*f(c[1]) + .0722*f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const box = root.getBoundingClientRect();
  const failures = [], small = [], clipped = [];
  for (const el of root.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    if (!r.width || !r.height || st.visibility === 'hidden' || r.bottom < box.top || r.top > box.bottom) continue;
    if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
      const fg = blend(parse(st.color), background(el)), bg = background(el);
      const large = parseFloat(st.fontSize) >= 18.66 || (parseFloat(st.fontSize) >= 14 && Number(st.fontWeight) >= 700);
      const need = large ? 3 : 4.5, value = ratio(fg, bg);
      if (value < need && !el.closest('button:disabled')) failures.push(`${el.className || el.tagName}: ${value.toFixed(2)} "${el.textContent.trim().slice(0, 30)}"`);
    }
    if (el.matches('button,select,input,summary,a') && !el.closest('.provenance-page,.summary-source-list,.anatomy-sources')) {
      if (el.matches('a')) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        if (matchMedia('(pointer:coarse)').matches) small.push(`${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      if (r.right > box.right + 1 || r.left < box.left - 1) clipped.push(el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24));
    }
  }
  return {failures, small, clipped, overflow: root.scrollWidth - root.clientWidth};
}"""


def rect(page, selector):
    return page.locator(selector).first.evaluate("e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom}}")


def overlap(a, b):
    return a['l'] < b['r'] - 1 and b['l'] < a['r'] - 1 and a['t'] < b['b'] - 1 and b['t'] < a['b'] - 1


def test_clinical_immersion(browser, url):
    """Drawers, the clinical tab and the comparison at the four review sizes in both themes."""
    for width, height in [(1440, 900), (834, 1112), (390, 844), (844, 390)]:
        touch = width < 1100 or height <= 600
        for theme in ('day', 'night'):
            label = f'{width}x{height} {theme}'
            context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                          reduced_motion='reduce', service_workers='block')
            context.add_init_script("localStorage.setItem('bhms-theme', %s)" % json.dumps(theme))
            page = context.new_page()
            page.goto(url)
            complete_onboarding(page)
            expect(page.locator('.loading')).to_have_count(0, timeout=120000)
            expect(page.locator('.studio[data-layout]')).to_have_count(1)
            nav = lambda name: page.locator('.shell-nav').get_by_role('button', name=name, exact=True)
            problems = []

            def audit(selector, what):
                result = page.locator(selector).first.evaluate(AUDIT)
                problems.extend(f'{label} {what} contrast {f}' for f in result['failures'])
                problems.extend(f'{label} {what} target {f}' for f in result['small'])
                problems.extend(f'{label} {what} clipped {f}' for f in result['clipped'])
                if result['overflow'] > 1:
                    problems.append(f'{label} {what} scrolls sideways by {result["overflow"]}px')

            def drawer_fits(name):
                drawer = rect(page, '.studio > .clinical-drawer')
                for other in ('.studio-footer .model-credit', '.app-shell', '.shell-nav'):
                    if page.locator(other).first.is_visible() and overlap(drawer, rect(page, other)):
                        problems.append(f'{label} {name} drawer overlaps {other}')
                if drawer['r'] > width + 1 or drawer['b'] > height + 1 or drawer['l'] < -1:
                    problems.append(f'{label} {name} drawer leaves the viewport {drawer}')
                systems = '.layers-panel:not(.mobile-open)'
                if page.locator(systems).first.is_visible() and overlap(drawer, rect(page, systems)):
                    problems.append(f'{label} {name} drawer overlaps the systems panel')
                # The list keeps a usable height in every layout (the short-landscape list once showed one row).
                usable = page.locator('.studio > .clinical-drawer').evaluate(
                    "d=>{const list=d.querySelector('.disease-list,.remedy-index,.repertory-panel');return list.getBoundingClientRect().height}")
                if usable < 150:
                    problems.append(f'{label} {name} list is only {usable:.0f}px tall')

            # Disease index from the destination tab: notice-free index, grouped, 40/44px rows.
            nav('Clinical').click()
            drawer = page.locator('.studio > .clinical-drawer[data-drawer=diseases]')
            expect(drawer).to_be_visible()
            expect(drawer.locator('.disease-group h3').first).to_be_visible()
            drawer_fits('disease index')
            audit('.studio > .clinical-drawer', 'disease index')
            # Escape (or Back) closes the destination's own index and returns to Explore.
            page.keyboard.press('Escape')
            expect(drawer).to_have_count(0)
            expect(nav('Explore')).to_have_attribute('aria-current', 'page')
            nav('Clinical').click()
            drawer.locator('.disease-group').filter(has=page.get_by_role('heading', name='Heart', exact=True)).get_by_role('button').first.click()
            sheet = page.locator('.detail-sheet')
            expect(sheet.get_by_role('tab', name='Clinical & Materia Medica')).to_have_attribute('aria-selected', 'true')
            panel = sheet.locator('.clinical-panel')
            expect(panel.locator('.historical-notice')).to_be_visible()
            expect(panel.locator('.clinical-grade')).to_have_text('2nd Year BHMS')
            expect(panel.locator('.modern-notice').first).to_be_attached()
            expect(panel.locator('.provenance-badge').first).to_be_attached()
            expect(panel.locator('.clinical-foot')).to_contain_text('Boericke')
            tab = sheet.get_by_role('tab', name='Clinical & Materia Medica')
            fits = tab.evaluate("t=>t.scrollWidth<=t.clientWidth+1&&t.getBoundingClientRect().right<=t.parentElement.getBoundingClientRect().right+1")
            if not fits:
                problems.append(f'{label} clinical tab label runs past its tab')
            for name in ('Open disease index', 'Open remedy comparison', 'Open repertory matcher', 'Open exam favorites'):
                expect(sheet.locator('.clinical-links').get_by_role('button', name=name)).to_be_attached()
            if sheet.get_attribute('data-detent') in (None, 'full'):
                audit('.detail-sheet .clinical-scroll', 'clinical tab')
            quiz = sheet.get_by_role('button', name='Quiz Mode', exact=True)
            quiz.scroll_into_view_if_needed()
            quiz.click()
            expect(sheet.get_by_role('button', name='Exit Quiz Mode', exact=True)).to_have_attribute('aria-pressed', 'true')
            sheet.get_by_role('button', name='Exit Quiz Mode', exact=True).click()
            # Closing the inspector ends the clinical visit: Explore is selected, never a tab without its panel.
            # (Android Back instead steps back to the index; the native suite covers that.)
            sheet.locator('[data-slot="sheet-close"]').click()
            expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
            expect(nav('Explore')).to_have_attribute('aria-current', 'page')
            # The clinical tab links open the comparison under Materia Medica.
            nav('Clinical').click()
            drawer.locator('.disease-group button').first.click()
            link = sheet.locator('.clinical-links').get_by_role('button', name='Open remedy comparison')
            link.scroll_into_view_if_needed()
            link.click()
            remedies = page.locator('.studio > .clinical-drawer[data-drawer=remedies]')
            expect(remedies).to_be_visible()
            expect(nav('Materia Medica')).to_have_attribute('aria-current', 'page')
            compare = remedies.get_by_role('button', name='Compare', exact=True)
            expect(compare).to_have_attribute('aria-pressed', 'true')
            expect(remedies.locator('.historical-notice')).to_be_visible()
            cards = remedies.locator('.compare-card')
            expect(cards).to_have_count(2)
            drawer_fits('comparison')
            audit('.studio > .clinical-drawer', 'comparison')
            boxes = [cards.nth(i).bounding_box() for i in range(2)]
            body = rect(page, '.studio > .clinical-drawer')
            for b in boxes:
                if b['x'] < body['l'] - 1 or b['x'] + b['width'] > body['r'] + 1:
                    problems.append(f'{label} comparison card clipped by the drawer')
            side_by_side = abs(boxes[0]['y'] - boxes[1]['y']) < 2
            if width >= 834 and not side_by_side:
                problems.append(f'{label} comparison stacks although the drawer has room')
            remedies.get_by_role('button', name='Index', exact=True).click()
            expect(remedies.get_by_role('button', name='Index', exact=True)).to_have_attribute('aria-pressed', 'true')
            drawer_fits('remedy index')
            audit('.studio > .clinical-drawer', 'remedy index')
            # Repertory: from the tools, with a removable 44px symptom chip on touch.
            repertory = page.get_by_role('button', name='Repertory matcher', exact=True)
            if not repertory.first.is_visible():
                page.get_by_role('button', name='Study tools menu', exact=True).click()
            [b for b in repertory.all() if b.is_visible()][0].click()
            field = page.get_by_label('Add a symptom to match')
            field.fill('burning')
            field.press('Enter')
            expect(page.locator('.studio > .clinical-drawer[data-drawer=repertory] .remedy-card').first).to_be_visible()
            expect(page.get_by_role('button', name='Remove burning')).to_be_visible()
            drawer_fits('repertory')
            audit('.studio > .clinical-drawer', 'repertory')
            page.get_by_role('button', name='Remove burning').click()
            page.keyboard.press('Escape')
            context.close()
            assert not problems, '\n'.join(problems)
            print(f'{label} clinical immersion layout passed.', flush=True)


CAMERA = "() => { const d=atlasRendering(); return {position:d.cameraPosition, target:d.cameraTarget, userScale:d.projection.userScale}; }"


def test_qa_corrections(browser, url):
    """PR #34 QA: favourites rows, isolation chip under drawers, origin-aware drawer closing."""
    sizes = [(1440, 900), (1280, 768), (834, 1112), (390, 844), (844, 390), (800, 360), (320, 568)]
    for width, height in sizes:
        touch = width < 1100 or height <= 600
        for theme in ('day', 'night'):
            label = f'{width}x{height} {theme}'
            context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                          reduced_motion='reduce', service_workers='block')
            context.add_init_script("localStorage.setItem('bhms-theme', %s);"
                                    "document.modelContext={registerTool(t){window[t.name]=t}};" % json.dumps(theme))
            page = context.new_page()
            page.goto(url + '/?atlasDiagnostics', wait_until='domcontentloaded')
            complete_onboarding(page)
            expect(page.locator('.loading')).to_have_count(0, timeout=120000)
            expect(page.locator('.studio[data-layout]')).to_have_count(1)
            nav = lambda name: page.locator('.shell-nav').get_by_role('button', name=name, exact=True)
            sheet = page.locator('.detail-sheet')
            drawer = page.locator('.studio > .clinical-drawer')
            problems = []

            # 1. Populated favourites: names readable, remove controls 44px circles inside the drawer.
            nav('Clinical').click()
            page.locator('.disease-group').filter(has=page.get_by_role('heading', name='Heart', exact=True)).get_by_role('button').first.click()
            sheet.get_by_role('button', name='Favorite Heart', exact=True).click()
            sheet.get_by_role('button', name='Favorite Hypertensive', exact=False).first.click()
            link = sheet.get_by_role('button', name='Open exam favorites (2)', exact=True)
            link.scroll_into_view_if_needed()
            link.click()
            expect(drawer).to_have_attribute('data-drawer', 'favorites')
            expect(drawer.locator('.panel-heading')).to_contain_text('Exam Favorites')
            rows = drawer.locator('.fav-row')
            expect(rows).to_have_count(2)
            body = rect(page, '.studio > .clinical-drawer')
            for i in range(2):
                name = rows.nth(i).locator('button').first.bounding_box()
                remove = rows.nth(i).locator('.icon-button').bounding_box()
                if not (43.5 <= remove['width'] <= 48 and 43.5 <= remove['height'] <= 48):
                    problems.append(f'{label} favourite remove control is {remove["width"]:.0f}x{remove["height"]:.0f}')
                if remove['x'] + remove['width'] > body['r'] + 1 or name['x'] < body['l'] - 1:
                    problems.append(f'{label} favourite row leaves the drawer')
                if name['x'] + name['width'] > remove['x'] + 1:
                    problems.append(f'{label} favourite name runs under its remove control')
                if name['width'] < 120:
                    problems.append(f'{label} favourite name squeezed to {name["width"]:.0f}px')
            # 3. A drawer opened from the clinical tab closes back to that tab (close, Escape and Back).
            for close in ('button', 'escape', 'back'):
                if close == 'button':
                    drawer.get_by_role('button', name='Close exam favorites').click()
                elif close == 'escape':
                    page.keyboard.press('Escape')
                else:
                    page.evaluate("document.dispatchEvent(new Event('atlas-back',{cancelable:true}))")
                expect(drawer).to_have_count(0)
                expect(sheet.get_by_role('tab', name='Clinical & Materia Medica')).to_have_attribute('aria-selected', 'true')
                expect(nav('Clinical')).to_have_attribute('aria-current', 'page')
                if close != 'back':
                    link = sheet.get_by_role('button', name='Open exam favorites (2)', exact=True)
                    link.scroll_into_view_if_needed()
                    link.click()
                    expect(drawer).to_have_attribute('data-drawer', 'favorites')
            # The inspector-to-index contract is unchanged: Back from the inspector shows the disease index.
            page.evaluate("document.dispatchEvent(new Event('atlas-back',{cancelable:true}))")
            expect(page.locator('.studio > .clinical-drawer[data-drawer=diseases]')).to_be_visible()
            page.keyboard.press('Escape')
            expect(nav('Explore')).to_have_attribute('aria-current', 'page')
            for row in range(2):
                # The toolbar button may sit in the collapsed tools menu; activate it directly.
                page.locator('button[aria-label="Exam favorites"]').first.evaluate('b=>b.click()')
                drawer.locator('.fav-row .icon-button').first.click()
                page.keyboard.press('Escape')

            # 2. Isolation controls step aside for every drawer and return unchanged.
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA3874'})")
            sheet.get_by_role('button', name='Isolate structure').click()
            chip = page.locator('.isolation-tools')
            expect(chip).to_be_visible()
            page.locator('.isolation-tools [role=switch]').click()
            chip_name = chip.locator('#isolation-name').inner_text()
            page.wait_for_function("atlasRendering().projection.settled")
            if not touch:
                page.mouse.move(width / 2, height / 2)
                page.mouse.wheel(0, -240)
            page.evaluate("atlasSettleCamera()")
            page.wait_for_function("atlasRendering().projection.settled && atlasRendering().loopIdle")
            before = page.evaluate(CAMERA)
            openers = [('Clinical', 'diseases'), ('Materia Medica', 'remedies'), ('compare', 'remedies'), ('repertory', 'repertory'), ('favorites', 'favorites')]
            for opener, kind in openers:
                if opener in ('Clinical', 'Materia Medica'):
                    nav(opener).click()
                elif opener == 'compare':
                    nav('Materia Medica').click()
                    drawer.get_by_role('button', name='Compare', exact=True).click()
                else:
                    name = 'Repertory matcher' if opener == 'repertory' else 'Exam favorites'
                    page.locator(f'button[aria-label="{name}"]').first.evaluate('b=>b.click()')
                expect(page.locator(f'.studio > .clinical-drawer[data-drawer={kind}]')).to_be_visible()
                if chip.count() and chip.is_visible() and overlap(rect(page, '.isolation-tools'), rect(page, '.studio > .clinical-drawer')):
                    problems.append(f'{label} isolation chip overlaps the {opener} drawer')
                expect(chip).to_have_count(0)
                page.keyboard.press('Escape')
                if page.locator('.studio > .clinical-drawer').count():
                    page.keyboard.press('Escape')
                expect(page.locator('.studio > .clinical-drawer')).to_have_count(0)
                expect(chip).to_be_visible()
                expect(chip.locator('#isolation-name')).to_have_text(chip_name)
                expect(page.locator('.isolation-tools [role=switch]')).to_have_attribute('aria-checked', 'true')
            page.wait_for_function("atlasRendering().projection.settled")
            after = page.evaluate(CAMERA)
            for key in ('position', 'target'):
                if any(abs(a - b) > 1e-6 for a, b in zip(before[key], after[key])):
                    problems.append(f'{label} camera {key} moved: {before[key]} -> {after[key]}')
            if abs(before['userScale'] - after['userScale']) > 1e-6:
                problems.append(f'{label} manual zoom changed {before["userScale"]} -> {after["userScale"]}')
            context.close()
            assert not problems, '\n'.join(problems)
            print(f'{label} favourites, isolation chip and drawer origin passed.', flush=True)


def test_study_text_entry(browser, url):
    """Typed searches tolerate phone-keyboard spacing, and the quiz keeps keyboard focus and an honest count."""
    # No model is needed; the catalogue alone enables the study tools.
    context = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True,
                                  reduced_motion='reduce', service_workers='block')
    context.route(re.compile(r'/models/.*\.(gz|bin)$'), lambda route: route.abort())
    page = context.new_page()
    page.goto(url, wait_until='domcontentloaded')
    complete_onboarding(page)
    nav = lambda name: page.locator('.shell-nav').get_by_role('button', name=name, exact=True)
    expect(nav('Study')).to_be_enabled(timeout=30000)

    nav('Materia Medica').click()
    drawer = page.locator('.studio > .clinical-drawer')
    search = page.get_by_label('Search remedies')
    names = drawer.locator('.remedy-index-name')
    search.fill('pulsatilla ')
    expect(names.filter(has_text=re.compile('^Pulsatilla$'))).to_have_count(1)
    # Searching while comparing shows its results.
    drawer.get_by_role('button', name='Compare', exact=True).click()
    search.fill('belladonna')
    expect(names).to_have_count(1)
    expect(search).to_be_focused()
    page.keyboard.press('Escape')

    page.get_by_role('button', name='Study tools menu', exact=True).click()
    page.locator('.tools-menu').get_by_role('button', name='Repertory matcher', exact=True).click()
    field = page.get_by_label('Add a symptom to match')
    for typed in ('Burning  relieved by heat ', 'burning relieved by heat'):
        field.fill(typed)
        field.press('Enter')
        expect(field).to_have_value('')
    expect(drawer.locator('.symptom-chip')).to_have_count(1)
    expect(drawer.locator('.remedy-card').first).to_be_visible()
    expect(drawer.locator('.repertory-count')).to_contain_text('this symptom')
    page.keyboard.press('Escape')

    # The pancreas has one question, so the second answer starts another round.
    nav('Clinical').click()
    drawer.locator('.disease-group').filter(has=page.get_by_role('heading', name='Pancreas', exact=True)).get_by_role('button').first.click()
    sheet = page.locator('.detail-sheet')
    sheet.get_by_role('button', name='Quiz Mode', exact=True).click()
    for expected in ('1/1 done', '2 answered'):
        sheet.get_by_role('button', name='Show hint').press('Enter')
        expect(sheet.locator('.quiz-hint')).to_be_focused()
        sheet.get_by_role('button', name='Reveal answer').press('Enter')
        expect(sheet.get_by_role('group', name='Answer')).to_be_focused()
        sheet.get_by_role('button', name='Got it').press('Enter')
        expect(sheet.locator('.quiz-question')).to_be_focused()
        expect(sheet.locator('.quiz-score')).to_contain_text(expected)
    sheet.locator('[data-slot="sheet-close"]').click()

    nav('Study').click()
    page.get_by_role('button', name='Practice', exact=True).click()
    count = page.get_by_label('Questions', exact=True)
    count.fill('')
    expect(count).to_have_value('')
    expect(page.get_by_role('button', name='Start session')).to_be_disabled()
    count.press_sequentially('5')
    expect(count).to_have_value('5')
    context.close()


with sync_playwright() as playwright:
    groups = (
        (test_study_text_entry, 'Study text entry, quiz focus and quiz count passed.'),
        (test_navigation, 'Desktop, portrait and landscape clinical navigation passed.'),
        (test_clinical_immersion, 'Clinical Immersion drawers, clinical tab and comparison passed.'),
        (test_qa_corrections, 'PR #34 QA corrections passed.'),
    )
    # Release the previous group's pages and GPU process before opening another guest profile.
    for test, result in groups:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH'),
            args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        try:
            test(browser, sys.argv[1])
        finally:
            browser.close()
        print(result, flush=True)
