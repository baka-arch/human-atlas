"""Clinical Immersion Phase 3 explorer: safe frame, inspector, detents and controls.

Checks, at the reference viewports in both themes, that the model safe frame
measured by the renderer is clear of every interface surface, that the
inspector or sheet never overlaps the model controls, that the selected
structure and the model stay inside the frame, that panel and detent changes
never move the camera, and that the BodyParts3D credit stays visible.
Software WebGL evidence only; it does not stand in for a physical device.
"""
import os
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import complete_onboarding
from gpu_idle import wait_for_gpu_idle

origin = sys.argv[1].rstrip('/')
failures = []


def check(condition, message):
    if not condition:
        failures.append(message)
        print('FAIL', message, flush=True)


# Every visible interface surface over the stage, clipped to the viewport.
SURFACES = """() => {
  const clip = r => ({left:Math.max(0,r.left),top:Math.max(0,r.top),right:Math.min(innerWidth,r.right),bottom:Math.min(innerHeight,r.bottom)});
  const shown = el => { const s=getComputedStyle(el); return s.display!=='none' && s.visibility!=='hidden' && Number(s.opacity)>.05; };
  const out = {};
  const add = (name, el) => { if(!el||!shown(el)) return; const r=clip(el.getBoundingClientRect()); if(r.right-r.left>1&&r.bottom-r.top>1) out[name]=r; };
  add('header', document.querySelector('.app-shell'));
  add('nav', document.querySelector('.shell-nav'));
  add('systems', document.querySelector('.layers-panel'));
  add('inspector', document.querySelector('.detail-sheet'));
  add('toolbar', document.querySelector('.studio-dock .bottom-dock'));
  add('credit', document.querySelector('.model-credit'));
  add('isolation', document.querySelector('.isolation-tools'));
  for (const el of document.querySelectorAll('.studio > :is(.search-panel,.disease-panel,.repertory-panel-wrap)')) add('drawer', el);
  return out;
}"""
STATE = """() => { const d=atlasRendering(); return {frame:d.safeFrame, model:d.modelBounds, selection:d.selectionBounds,
  position:d.cameraPosition, target:d.cameraTarget, projection:d.projection, content:d.fittedContent}; }"""
SETTLED = "() => atlasRendering().projection.settled"


def overlap(a, b, slack=0.5):
    return a['left'] < b['right']-slack and b['left'] < a['right']-slack and a['top'] < b['bottom']-slack and b['top'] < a['bottom']-slack


def inside(inner, outer, slack=2):
    return (inner['left'] >= outer['left']-slack and inner['right'] <= outer['right']+slack and
            inner['top'] >= outer['top']-slack and inner['bottom'] <= outer['bottom']+slack)


def settle(page):
    page.wait_for_function(SETTLED)
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    page.wait_for_function(SETTLED)


def frame_contract(page, label, selected=True, covered=False):
    settle(page)
    surfaces = page.evaluate(SURFACES)
    state = page.evaluate(STATE)
    frame = state['frame']
    width, height = frame['right']-frame['left'], frame['bottom']-frame['top']
    check(width >= 120 and height >= 120, f'{label}: safe frame too small {frame}')
    for name, box in surfaces.items():
        # At the full detent the sheet is the reading surface and may cover the stage.
        if covered and name == 'inspector':
            continue
        check(not overlap(frame, box), f'{label}: {name} {box} intrudes on the safe frame {frame}')
    tool = surfaces.get('toolbar')
    for name in ('inspector', 'systems', 'header', 'nav', 'credit'):
        if tool and name in surfaces:
            check(not overlap(tool, surfaces[name]), f'{label}: toolbar {tool} overlaps {name} {surfaces[name]}')
    if 'inspector' in surfaces and 'credit' in surfaces:
        check(not overlap(surfaces['inspector'], surfaces['credit']), f'{label}: inspector covers the credit')
    check(state['model'] is not None and inside(state['model'], frame, 6), f'{label}: model {state["model"]} leaves the frame {frame}')
    # The model is framed from its current projected bounds, never behind a surface.
    for name in ('toolbar', 'credit', 'systems'):
        if state['model'] and name in surfaces:
            check(not overlap(state['model'], surfaces[name], 6), f'{label}: model {state["model"]} runs behind {name} {surfaces[name]}')
    if tool:
        fits = page.evaluate("(()=>{const t=document.querySelector('.studio-dock .bottom-dock'),d=t.parentElement.getBoundingClientRect(),r=t.getBoundingClientRect();return t.scrollWidth<=t.clientWidth+1&&r.left>=d.left-1&&r.right<=d.right+1;})()")
        check(fits, f'{label}: toolbar {tool} is clipped or wider than the room between the panels')
    if selected and not covered:
        check(state['selection'] is not None and inside(state['selection'], frame, 2),
              f'{label}: selection {state["selection"]} leaves the frame {frame}')
    return state, surfaces


def wait_still(page, label):
    # Orbit damping decays per frame, so on software WebGL (about a frame a second on
    # hosted runners) it coasts for minutes. Stop it where it is through the diagnostics
    # hook, then wait until the render loop is idle and the pose has stopped changing.
    page.evaluate("window.atlasSettleCamera()")
    last, still = None, 0
    for _ in range(300):
        pose = page.evaluate('(()=>{const d=atlasRendering();return d.loopIdle?d.cameraPosition:null})()')
        still = still+1 if pose is not None and pose == last else 0
        if still >= 3:
            break
        last = pose
        page.wait_for_timeout(400)
    check(still >= 3, f'{label}: orbit never settled')


def credit_visible(page, label):
    credit = page.locator('.model-credit')
    expect(credit).to_contain_text('BodyParts3D')
    hit = credit.evaluate("""el => { const r=el.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2;
        return r.width>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(x,y)); }""")
    check(hit, f'{label}: BodyParts3D credit hidden or covered')


def camera_still(page, before, label):
    after = page.evaluate(STATE)
    same = all(abs(a-b) < 1e-9 for a, b in zip(before['position']+before['target'], after['position']+after['target']))
    check(same, f'{label}: camera moved {before["position"]}/{before["target"]} -> {after["position"]}/{after["target"]}')


def target_size(locator, label):
    for i in range(locator.count()):
        el = locator.nth(i)
        if not el.is_visible():
            continue
        box = el.bounding_box()
        check(box['width'] >= 44 and box['height'] >= 44, f'{label}: {el.get_attribute("aria-label") or el.inner_text()} is {box["width"]}x{box["height"]}')


CONTROL_HIT = """el => {
    const r=el.getBoundingClientRect();
    const blocked=[[.5,.5],[.5,.15],[.5,.85],[.15,.5],[.85,.5]].flatMap(([x,y])=>{
        const hit=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y);
        return el.contains(hit)?[]:[hit?.closest('button')?.getAttribute('aria-label') ?? hit?.className.baseVal ?? hit?.className ?? 'offscreen'];
    });
    return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,blocked};
}"""


def inspector_title_contract(page, label, layout, narrow):
    sheet = page.locator('.detail-sheet[data-open]')
    heading = sheet.locator('.structure-title')
    toggle = sheet.locator('.inspector-toggle')
    study = sheet.get_by_role('button', name='Study card', exact=True)
    close = sheet.get_by_role('button', name='Close', exact=True)
    isolate = sheet.get_by_role('button', name='Isolate structure', exact=True)
    clear = sheet.get_by_role('button', name='Clear selection', exact=True)
    ids = ('FMA3874', 'FMA50146', 'FMA7148') if narrow else ('FMA3874',)

    def reachable(controls, state):
        for control in controls:
            info = control.evaluate(CONTROL_HIT)
            assert not info['blocked'], (label, concept, state, control.get_attribute('aria-label') or control.inner_text(), info)
            if layout != 'desktop':
                assert min(info['width'], info['height']) >= 44, (label, concept, state, info)

    for concept in ids:
        selected = page.evaluate("id=>inspect_anatomical_structure.execute({id})", concept)
        expect(heading).to_have_accessible_name(selected['name'])
        settle(page)
        pose = page.evaluate(STATE)
        if layout in ('phone', 'tablet'):
            expect(sheet).to_have_attribute('data-detent', 'peek')
            reachable((isolate, toggle, close), 'peek')
            visible_bottom = page.locator('.shell-nav').bounding_box()['y'] if layout == 'phone' else page.viewport_size['height']
            assert abs(visible_bottom-sheet.bounding_box()['y']-92) <= 1, (label, concept, 'peek height')
            expect(study).to_be_hidden()
            toggle.press('ArrowUp')
            expect(sheet).to_have_attribute('data-detent', 'half')
            reachable((isolate, study, toggle, close), 'half')
            if narrow:
                reachable((clear, sheet.get_by_role('tab', name='Clinical & Materia Medica')), 'half')
                assert heading.evaluate("el=>parseFloat(getComputedStyle(el).fontSize)") == 22
                if concept == 'FMA7148':
                    assert heading.evaluate("el=>el.scrollWidth<=el.clientWidth"), (label, 'short title clipped')
                heading.focus()
                page.keyboard.press('Tab')
                expect(isolate).to_be_focused()
                page.keyboard.press('Tab')
                expect(study).to_be_focused()
                assert study.evaluate("el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle==='solid'")
            camera_still(page, pose, f'{label} {concept} half')
            toggle.press('ArrowUp')
            expect(sheet).to_have_attribute('data-detent', 'full')
            camera_still(page, pose, f'{label} {concept} full')
            assert page.evaluate(STATE)['projection']['userScale'] == pose['projection']['userScale'], (label, concept, 'zoom changed')
            assert heading.evaluate("el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1"), (label, concept, 'full title clipped')
        reachable((isolate, study, toggle, close), 'full or docked')
        if narrow and concept == 'FMA3874':
            toggle.press('ArrowDown')
            expect(sheet).to_have_attribute('data-detent', 'half')
            isolate.click()
            restore = sheet.get_by_role('button', name='Show surrounding anatomy', exact=True)
            reachable((restore, study, clear, toggle, close), 'half isolated')
            restore.click()
            if label.endswith('night'):
                study.press('Enter')
            else:
                study.click()
            expect(page.get_by_role('region', name='Anatomy learning')).to_be_visible()
            page.get_by_role('button', name='Close learning', exact=True).press('Enter')
        close.press('Enter')
        expect(sheet).to_have_count(0)


VIEWPORTS = [(1440, 900, 'desktop'), (1366, 768, 'desktop'), (1280, 768, 'desktop'), (834, 1112, 'tablet'), (768, 1024, 'tablet'),
             (390, 844, 'phone'), (320, 568, 'phone'), (844, 390, 'landscape'), (800, 360, 'landscape')]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for width, height, layout in VIEWPORTS:
        touch = layout != 'desktop'
        context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                      reduced_motion='reduce', service_workers='block')
        context.add_init_script("""localStorage.setItem('atlas-quality','Low');
            document.modelContext={registerTool(t){window[t.name]=t}};""")
        page = context.new_page()
        page.goto(origin+'/?atlasDiagnostics', wait_until='domcontentloaded')
        complete_onboarding(page)
        page.wait_for_function('window.atlasRendering?.().complete!=null', timeout=180000)
        button = lambda name: page.get_by_role('button', name=name, exact=True)
        expect(page.locator('.studio')).to_have_attribute('data-layout', layout)
        for theme in ('day', 'night'):
            label = f'{width}x{height} {theme}'
            if theme == 'night':
                page.evaluate("document.documentElement.classList.add('night')")
            inspector_title_contract(page, label, layout, narrow=width == 320)
            if width == 320:
                print(f'{label}: long and short titles, three detents, controls and Study card passed', flush=True)
                continue
            # Explore with nothing selected.
            frame_contract(page, label+' explore', selected=False)
            credit_visible(page, label+' explore')
            if layout == 'landscape' and theme == 'day':
                state = page.evaluate(STATE)
                model, frame = state['model'], state['frame']
                share = (model['bottom']-model['top'])/(frame['bottom']-frame['top'])
                check(share >= .8, f'{label}: assembled body fills {share:.2f} of the safe frame height (A4 needs 0.8)')
            # Select from outside the canvas (search equivalent): the camera keeps its pose.
            before = page.evaluate(STATE)
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
            sheet = page.locator('.detail-sheet')
            expect(sheet).to_be_visible()
            camera_still(page, before, label+' selection')
            state, surfaces = frame_contract(page, label+' selected')
            credit_visible(page, label+' selected')
            target_size(page.locator('.studio-dock .bottom-dock button'), label+' toolbar')
            if touch:
                target_size(sheet.locator('.detail-header button,[data-slot=sheet-close]'), label+' inspector')
            if layout in ('phone', 'tablet'):
                expect(sheet).to_have_attribute('data-detent', 'peek')
                nav_top = surfaces['nav']['top'] if layout == 'phone' else height
                visible = nav_top-sheet.bounding_box()['y']
                check(abs(visible-92) <= 1, f'{label}: collapsed sheet shows {visible}px (P-6k needs 92)')
                check(page.locator('.detail-body[inert]').count() == 1, f'{label}: hidden sheet content stays focusable at peek')
                expect(button('Isolate structure')).to_be_visible()
                toggle = sheet.locator('.inspector-toggle')
                for detent in ('half', 'full'):
                    before = page.evaluate(STATE)
                    toggle.click()
                    expect(sheet).to_have_attribute('data-detent', detent)
                    camera_still(page, before, f'{label} {detent}')
                    if detent == 'full':
                        # The camera nav explicitly sets visibility, so checking its parent
                        # alone would miss an exposed, focusable child.
                        expect(page.locator('.studio-dock .views-toggle')).to_be_hidden()
                        expect(page.get_by_role('navigation', name='Camera controls')).to_have_count(0)
                    else:
                        frame_contract(page, f'{label} {detent}')
                        expect(button('Show camera views')).to_be_visible()
                        target_size(button('Show camera views'), f'{label} {detent}')
                    credit_visible(page, f'{label} {detent}')
                    check(page.locator('.detail-body[inert]').count() == 0, f'{label}: content inert at {detent}')
                expect(toggle).to_have_attribute('aria-label', 'Collapse details')
                toggle.press('ArrowDown')
                expect(sheet).to_have_attribute('data-detent', 'half')
                camera_controls = button('Show camera views')
                camera_controls.press('Enter')
                expect(page.locator('.views-popover')).to_be_visible()
                button('Hide camera views').press('Enter')
                expect(camera_controls).to_be_focused()
                toggle.press('ArrowDown')
                expect(sheet).to_have_attribute('data-detent', 'peek')
            else:
                expect(sheet).not_to_have_attribute('data-detent', 'peek')
                toggle = button('Collapse inspector')
                before = page.evaluate(STATE)
                toggle.click()
                expect(button('Show inspector')).to_be_focused()
                camera_still(page, before, label+' inspector collapse')
                frame_contract(page, label+' inspector collapsed')
                rail = sheet.bounding_box()
                check(rail['width'] <= 57, f'{label}: collapsed inspector is {rail["width"]}px wide')
                button('Show inspector').click()
                camera_still(page, before, label+' inspector restore')
                frame_contract(page, label+' inspector restored')
            if layout in ('desktop', 'tablet'):
                panel = page.locator('.layers-panel')
                collapse = panel.locator('.panel-collapse')
                before = page.evaluate(STATE)
                collapse.click()
                camera_still(page, before, label+' systems toggle')
                frame_contract(page, label+' systems toggled')
                collapse.click()
                camera_still(page, before, label+' systems toggle back')
                frame_contract(page, label+' systems restored')
            if layout == 'tablet':
                # The folded systems rail is a button, not a column behind the sheet; showing it keeps the counts.
                panel = page.locator('.layers-panel')
                expect(panel).to_have_attribute('data-collapsed', 'true')
                rail, top = panel.bounding_box(), sheet.bounding_box()['y']
                check(rail['height'] <= 72 and rail['y']+rail['height'] <= top, f'{label}: systems rail {rail} runs behind the sheet at {top}')
                button('Show systems panel').click()
                expect(panel).not_to_have_attribute('data-collapsed', 'true')
                counts = panel.locator('.system-count').evaluate_all("es=>es.filter(e=>e.getClientRects().length&&e.textContent.trim()).length")
                check(counts >= 10, f'{label}: system counts hidden ({counts} shown)')
                frame_contract(page, label+' systems shown with sheet')
                surfaces = page.evaluate(SURFACES)
                check(not overlap(surfaces['systems'], surfaces['inspector']), f'{label}: systems panel overlaps the sheet')
                button('Collapse systems panel').click()
            # Isolation is an explicit fit: the selection fills the frame without crossing it.
            button('Isolate structure').click()
            expect(button('Show surrounding anatomy')).to_be_visible()
            frame_contract(page, label+' isolated')
            button('Assemble and reset').click()
            expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
            frame_contract(page, label+' after reset', selected=False)
            # Drawers open clear of the credit, which stays visible.
            for opener, drawer in ((('Search anatomy', 'search'), ('Clinical', 'disease'), ('Materia Medica', 'remedies')) if theme == 'day' else ()):
                page.get_by_role('button', name=opener, exact=True).first.click()
                page.wait_for_function("document.querySelector('.studio > :is(.search-panel,.disease-panel,.repertory-panel-wrap)')")
                surfaces = page.evaluate(SURFACES)
                check('drawer' in surfaces and not overlap(surfaces['drawer'], surfaces['credit']),
                      f'{label}: {drawer} drawer {surfaces.get("drawer")} overlaps the credit {surfaces.get("credit")}')
                credit_visible(page, f'{label} {drawer} drawer')
                page.keyboard.press('Escape')
                if opener != 'Search anatomy':
                    page.get_by_role('button', name='Explore', exact=True).first.click()
                expect(page.locator('.studio > :is(.search-panel,.disease-panel,.repertory-panel-wrap)')).to_have_count(0)
        if layout == 'phone' and width != 320:
            # Pointer drag: follows the finger, snaps by position and velocity, camera untouched.
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
            sheet = page.locator('.detail-sheet')
            expect(sheet).to_have_attribute('data-detent', 'peek')
            before = page.evaluate(STATE)
            grab = sheet.locator('.sheet-grabber').bounding_box()
            x, y = grab['x']+grab['width']/2, grab['y']+grab['height']/2
            page.mouse.move(x, y)
            page.mouse.down()
            for step in range(1, 11):
                page.mouse.move(x, y-30*step)
            page.wait_for_timeout(200)
            page.mouse.move(x, y-300)
            mid = sheet.evaluate("el=>[el.hasAttribute('data-sheet-dragging'),el.getBoundingClientRect().top]")
            check(mid[0] and mid[1] < y-200, f'{label}: sheet did not follow the drag {mid}')
            page.mouse.up()
            expect(sheet).to_have_attribute('data-detent', 'half')
            expect(sheet).not_to_have_attribute('data-sheet-dragging', '')
            camera_still(page, before, label+' drag')
            frame_contract(page, label+' after drag')
            sheet.locator('[data-slot=sheet-close]').click()
            # Safe-area insets: surfaces and frame stay inside them.
            cdp = context.new_cdp_session(page)
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'left': 0, 'right': 0, 'top': 47, 'bottom': 34}})
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
            # Selecting re-renders the scene; Base UI clears the opening style on the next
            # animation frame, which waits behind those frames on the software GPU (HANDOFF.md H2).
            wait_for_gpu_idle(page)
            expect(sheet).to_be_visible()
            expect(sheet).not_to_have_attribute('data-starting-style','')
            page.wait_for_function("""()=>atlasRendering().safeFrame.bottom<=
                document.querySelector('.detail-sheet[data-open]').getBoundingClientRect().top""")
            state, surfaces = frame_contract(page, label+' insets')
            check(state['frame']['top'] >= 47 and state['frame']['bottom'] <= height-34, f'{label}: frame ignores insets {state["frame"]}')
            for name in ('toolbar', 'credit', 'header'):
                box = surfaces.get(name)
                check(box and box['top'] >= (0 if name == 'header' else 47) and box['bottom'] <= height-34, f'{label}: {name} ignores insets {box}')
            # Hold the opening style across a frame measurement, then clear it without
            # resizing or transitioning. The now-visible sheet must invalidate the fit.
            sheet.evaluate("""el=>{
                el.setAttribute('data-starting-style','');
                el.classList.add('sheet-visibility-fixture');
            }""")
            page.wait_for_function("""()=>atlasRendering().safeFrame.bottom>
                document.querySelector('.detail-sheet[data-open]').getBoundingClientRect().top""")
            sheet.evaluate("el=>el.removeAttribute('data-starting-style')")
            page.wait_for_function("""()=>atlasRendering().safeFrame.bottom<=
                document.querySelector('.detail-sheet[data-open]').getBoundingClientRect().top""")
            frame_contract(page, label+' inset sheet opening style cleared')
            camera_still(page, state, label+' inset sheet visibility')
            sheet.evaluate("el=>el.classList.remove('sheet-visibility-fixture')")
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {}})
        if layout == 'landscape' and width == 844:
            cdp = context.new_cdp_session(page)
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'left': 32, 'right': 32, 'top': 0, 'bottom': 16}})
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
            state, surfaces = frame_contract(page, f'{width}x{height} insets')
            for name in ('toolbar', 'inspector', 'credit'):
                box = surfaces.get(name)
                check(box and box['left'] >= 32 and box['right'] <= width-32 and box['bottom'] <= height-16,
                      f'{width}x{height}: {name} ignores insets {box}')
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {}})
        print(f'{width}x{height} {layout} explorer contracts checked', flush=True)
        context.close()

    # Manual camera: an orbit survives every panel and detent change (desktop and phone).
    for width, height, touch in ((1440, 900, False), (390, 844, True)):
        context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, service_workers='block')
        context.add_init_script("""localStorage.setItem('atlas-quality','Low');
            document.modelContext={registerTool(t){window[t.name]=t}};""")
        page = context.new_page()
        page.goto(origin+'/?atlasDiagnostics', wait_until='domcontentloaded')
        complete_onboarding(page)
        page.wait_for_function('window.atlasRendering?.().complete!=null', timeout=180000)
        canvas = page.locator('.scene canvas').bounding_box()
        cx, cy = canvas['x']+canvas['width']*.45, canvas['y']+canvas['height']*.45
        page.mouse.move(cx, cy)
        page.mouse.down()
        page.mouse.move(cx+60, cy+10, steps=6)
        page.mouse.up()
        wait_still(page, f'{width}x{height}')
        before = page.evaluate(STATE)
        page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
        expect(page.locator('.detail-sheet')).to_be_visible()
        page.wait_for_function(SETTLED)
        if width > 1000:
            page.get_by_role('button', name='Collapse inspector', exact=True).click()
            page.wait_for_function(SETTLED)
            page.get_by_role('button', name='Show inspector', exact=True).click()
        else:
            page.get_by_role('button', name='Expand details', exact=True).click()
            page.get_by_role('button', name='Expand details', exact=True).click()
            page.get_by_role('button', name='Collapse details', exact=True).click()
        page.wait_for_function(SETTLED)
        camera_still(page, before, f'{width}x{height} manual orbit')
        print(f'{width}x{height} manual camera preserved with motion enabled', flush=True)
        if width > 1000:
            # Post-orbit resizing: the projection uses the current projected bounds, so the
            # orbited body still fills the new safe frame and the camera does not move.
            for size, layout in (((800, 360), 'landscape'), ((834, 1112), 'tablet'), ((1280, 768), 'desktop')):
                before = page.evaluate(STATE)
                page.set_viewport_size({'width': size[0], 'height': size[1]})
                expect(page.locator('.studio')).to_have_attribute('data-layout', layout, timeout=60000)
                if layout == 'tablet':
                    page.locator('.detail-sheet .inspector-toggle').click()
                    expect(page.locator('.detail-sheet')).to_have_attribute('data-detent', 'half', timeout=30000)
                settle(page)
                state = page.evaluate(STATE)
                same = all(abs(a-b) < 1e-6 for a, b in zip(before['position']+before['target'], state['position']+state['target']))
                check(same, f'orbit then {size}: camera moved')
                model, frame = state['model'], state['frame']
                check(inside(model, frame, 6), f'orbit then {size}: model {model} leaves the frame {frame}')
                surfaces = page.evaluate(SURFACES)
                for name in ('toolbar', 'credit', 'inspector'):
                    if name in surfaces:
                        check(not overlap(model, surfaces[name], 6), f'orbit then {size}: model runs behind {name}')
                if layout == 'landscape':
                    share = (model['bottom']-model['top'])/(frame['bottom']-frame['top'])
                    check(share >= .8, f'orbit then {size}: body fills {share:.2f} of the safe frame height (needs 0.8)')
                print(f'orbit then {size[0]}x{size[1]} framed from current bounds', flush=True)
            # Intentional zoom survives a panel change: the user scale is kept, the camera is not moved.
            page.set_viewport_size({'width': 1440, 'height': 900})
            settle(page)
            page.mouse.move(720, 450)
            for _ in range(6):
                page.mouse.wheel(0, -240)
                page.wait_for_timeout(80)
            wait_still(page, 'wheel zoom')
            settle(page)
            zoomed = page.evaluate(STATE)
            check(zoomed['projection']['userScale'] > 1, f'wheel zoom not kept as user scale {zoomed["projection"]}')
            page.get_by_role('button', name='Collapse inspector', exact=True).click()
            settle(page)
            after = page.evaluate(STATE)
            camera_still(page, zoomed, 'zoom then inspector collapse')
            # The projection may follow the frame's own change in size, never shrink the user's zoom further.
            fa, fb = zoomed['frame'], after['frame']
            ratio = min(1, (fb['right']-fb['left'])/(fa['right']-fa['left']), (fb['bottom']-fb['top'])/(fa['bottom']-fa['top']))
            check(after['projection']['zoom'] >= zoomed['projection']['zoom']*ratio-.02,
                  f'intentional zoom reduced beyond the frame change {zoomed["projection"]} -> {after["projection"]} (frame ratio {ratio:.3f})')
        context.close()
    browser.close()

if failures:
    print(f'{len(failures)} explorer contract failures', flush=True)
    sys.exit(1)
print('Explorer safe frame, inspector, detents, controls, insets and credit passed.')
