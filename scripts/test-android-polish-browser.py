"""Phase 8 native Android polish: bridge contract and simulated Android conditions in Chromium.

Covers predictive Back (claim synchronization with the native callback, gesture preview,
cancel, commit, examination protection, reduced motion), theme-matched system bars,
safe-area and display-cutout insets at the eight reference viewports in both themes,
software-keyboard space, bottom-sheet detent gestures (slop, fling, cancellation, repeated
transitions, background/resume) and arbitration between sheet drags and canvas gestures.

Usage: python scripts/test-android-polish-browser.py <origin of the packaged native assets>
Everything here is simulated through a mocked Capacitor bridge and Chromium emulation. It is
not Android WebView or physical-device evidence.
"""
import os
import sys
import time
from playwright.sync_api import sync_playwright, expect
from browser_profile import complete_onboarding, REFERENCE_VIEWPORTS

origin = sys.argv[1].rstrip('/')
failures = []


def check(condition, message):
    if not condition:
        failures.append(message)
        print('FAIL', message, flush=True)


MOCK = """
window.androidBridge={};
window.nativeEvents={};
window.nativeCalls=[];
window.Capacitor={
  getPlatform:()=> 'android',
  PluginHeaders:[
    {name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},
    {name:'App',methods:['getState','minimizeApp','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
    {name:'SystemBars',methods:['setStyle','hide','show'].map(name=>({name,rtype:'promise'}))},
    {name:'AtlasNativeUi',methods:['setBackEnabled','setAppearance','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
    {name:'AtlasFiles',methods:[{name:'save',rtype:'promise'}]}
  ],
  nativeCallback(plugin,method,options,callback){nativeEvents[options.eventName]=callback;return 'listener-'+options.eventName;},
  async nativePromise(plugin,method,options){
    nativeCalls.push([plugin,method,options,Math.round(performance.now())]);
    if(plugin==='Preferences'){
      const key='mockNative.'+options.key;
      if(method==='get')return {value:localStorage.getItem(key)};
      if(method==='set')localStorage.setItem(key,options.value);
      if(method==='remove')localStorage.removeItem(key);
    }
    if(method==='getState')return {isActive:true};
    return {};
  }
};
document.modelContext={registerTool(t){window[t.name]=t}};
"""

LAST_BACK = "(nativeCalls.filter(c=>c[1]==='setBackEnabled').at(-1)||[])[2]?.enabled"
CAMERA = "(()=>{const s=atlasRendering();return JSON.stringify([s.cameraPosition,s.cameraTarget])})()"


def new_context(browser, width, height, theme='day', motion='no-preference', touch=True):
    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                  reduced_motion=motion, service_workers='block')
    context.add_init_script(f"""if(!sessionStorage.getItem('polishSeeded')){{
      sessionStorage.setItem('polishSeeded','1');
      localStorage.setItem('atlas-quality','Low');localStorage.setItem('mockNative.atlas-quality','Low');
      localStorage.setItem('bhms-theme','{theme}');localStorage.setItem('mockNative.bhms-theme','{theme}');
    }}""" + MOCK)
    return context


def open_viewer(context, complete=True):
    page = context.new_page()
    page.goto(origin + '/?atlasDiagnostics', wait_until='domcontentloaded')
    complete_onboarding(page)
    if complete:
        page.wait_for_function("window.atlasRendering?.().complete!=null", timeout=120000)
    else:
        page.wait_for_function("!!window.atlasRendering?.()", timeout=60000)
    return page


BACK_DIAGNOSTICS = """async()=>{
  const frame=await Promise.race([new Promise(r=>{const t=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>r(Math.round(performance.now()-t))))}),new Promise(r=>setTimeout(()=>r('no frame in 3000 ms'),3000))]);
  return {now:Math.round(performance.now()),frame,
    calls:nativeCalls.filter(c=>c[1]==='setBackEnabled').slice(-6).map(c=>[c[2].enabled,c[3]]),
    claimed:document.documentElement.hasAttribute('data-back-claimed'),
    destination:document.querySelector('[aria-current=page]')?.textContent,
    layers:!!document.querySelector('.layers-panel.mobile-open'),
    open:[...document.querySelectorAll('[data-open],[aria-modal=true],[role=region][aria-label="Anatomy learning"]')].map(e=>(e.getAttribute('aria-label')||e.className||e.tagName).slice(0,40)),
    animations:document.getAnimations().filter(a=>a.playState==='running').map(a=>(a.animationName||a.transitionProperty||'script')+':'+(a.effect?.target?.className||'').slice(0,30)).slice(0,8),
    focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.slice(0,30)};
}"""


# Bridge state is not tied to rendering. Poll it on a timer: Playwright's default polls once per
# animation frame, and software WebGL can withhold frames for seconds after heavy scenes (measured
# 'no frame in 3000 ms' in CI's Chromium 151 before the Study exit), hiding a state already reached.
BRIDGE_POLL_MS = 100


def back_enabled(page, value):
    try:
        page.wait_for_function(f"{LAST_BACK}==={str(value).lower()}", timeout=5000, polling=BRIDGE_POLL_MS)
    except Exception:
        # Hosted runs only: record what owned Back and whether the page was still producing frames.
        print('Back claim diagnostics (expected', value, '):', page.evaluate(BACK_DIAGNOSTICS), flush=True)
        raise


def grab_point(page):
    box = page.locator('.detail-sheet .sheet-grabber').bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def timed_gesture(page, moves, release_after):
    """Mouse drag on the grabber with explicit input timestamps (CDP), so release velocity
    does not depend on how fast a busy CI runner acknowledges each event. `moves` are
    (dy, ms) pairs; the button is released `release_after` ms after the last move."""
    cdp = page.context.new_cdp_session(page)
    x, y = grab_point(page)
    base = time.time()
    def send(kind, dy, ms, **extra):
        cdp.send('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y + dy, 'button': 'left',
                                              'timestamp': base + ms / 1000, **extra})
    send('mousePressed', 0, 0, buttons=1, clickCount=1)
    for dy, ms in moves:
        send('mouseMoved', dy, ms, buttons=1)
    last_dy, last_ms = moves[-1]
    send('mouseReleased', last_dy, last_ms + release_after, buttons=0, clickCount=1)
    cdp.detach()


def drag(page, dy, steps=8):
    """Slow drag that comes to rest for 150ms before release (no fling)."""
    timed_gesture(page, [(dy * i / steps, 40 * i) for i in range(1, steps + 1)], 150)


def fling(page, dy):
    """Short, fast flick: little travel, about 1.9px/ms at release."""
    timed_gesture(page, [(dy / 2, 8), (dy, 16)], 4)


def settled_sheet(page, detent):
    sheet = page.locator('.detail-sheet[data-open]')
    expect(sheet).to_have_attribute('data-detent', detent)
    expect(sheet).not_to_have_attribute('data-sheet-dragging', '')
    page.wait_for_function("""()=>{const el=document.querySelector('.detail-sheet[data-open]');
      return el&&!el.style.transform&&!document.documentElement.hasAttribute('data-sheet-gesture')
        &&el.getAnimations().every(a=>a.playState!=='running');}""")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium', executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

    # ---------- Back, appearance, sheet gestures and arbitration (phone, motion allowed) ----------
    context = new_context(browser, 390, 844)
    page = open_viewer(context)
    # Appearance follows the app theme (not the system theme): SystemBars style, then the themed window.
    page.wait_for_function("nativeCalls.some(c=>c[1]==='setAppearance'&&c[2].dark===false&&c[2].background==='#f6f7f8')", polling=BRIDGE_POLL_MS)
    back_enabled(page, False)
    page.get_by_role('button', name='Study tools menu', exact=True).click()
    back_enabled(page, True)
    page.get_by_role('button', name='Switch to night-study theme', exact=True).click()
    page.wait_for_function("nativeCalls.some(c=>c[1]==='setAppearance'&&c[2].dark===true&&c[2].background==='#0e1317')", polling=BRIDGE_POLL_MS)
    order = page.evaluate("""()=>{const i=nativeCalls.findIndex(c=>c[1]==='setAppearance'&&c[2].dark);
      const s=nativeCalls.findLastIndex((c,j)=>j<i&&c[0]==='SystemBars'&&c[1]==='setStyle');
      return [s>=0&&nativeCalls[s][2].style, getComputedStyle(document.documentElement).getPropertyValue('--background').trim()]}""")
    check(order == ['DARK', '#0e1317'], f'night appearance order/colour {order}')
    # Back closes the menu; the root then hands Back to Android.
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role('button', name='Switch to day theme', exact=True)).to_have_count(0)
    back_enabled(page, False)
    page.get_by_role('button', name='Study tools menu', exact=True).click()
    page.get_by_role('button', name='Switch to day theme', exact=True).click()
    page.wait_for_function("nativeCalls.filter(c=>c[1]==='setAppearance').at(-1)[2].dark===false", polling=BRIDGE_POLL_MS)
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    back_enabled(page, False)
    print('Appearance: bars and window follow Day and Night; Back claimed only while something is open.', flush=True)

    # Predictive Back preview on the detail sheet: follow, cancel, commit.
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
    sheet = page.locator('.detail-sheet[data-open]')
    expect(sheet).to_be_visible()
    settled_sheet(page, 'peek')
    back_enabled(page, True)
    camera = page.evaluate(CAMERA)
    page.evaluate("nativeEvents.backStarted({edge:'left',progress:0})")
    page.evaluate("nativeEvents.backProgressed({edge:'left',progress:.5})")
    state = sheet.evaluate("el=>[el.getAttribute('data-back-preview'),el.style.scale,el.style.transformOrigin,el.dataset.detent]")
    check(state == ['left', '0.97', '50% 100%', 'peek'], f'back preview state {state}')
    page.evaluate("nativeEvents.backCancelled()")
    expect(sheet).not_to_have_attribute('data-back-preview', 'left')
    check(sheet.evaluate("el=>el.style.scale") == '', 'preview scale left after cancel')
    expect(sheet).to_be_visible()
    page.evaluate("nativeEvents.backStarted({edge:'right',progress:0})")
    page.evaluate("nativeEvents.backProgressed({edge:'right',progress:1})")
    check(sheet.evaluate("el=>el.style.scale") == '0.94', 'full-progress preview scale')
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
    check(not page.evaluate("!!document.querySelector('[data-back-preview]')"), 'preview attribute left after commit')
    back_enabled(page, False)
    check(not page.evaluate("nativeCalls.some(c=>c[1]==='minimizeApp')"), 'back minimized while closing a sheet')
    print('Predictive Back: sheet previews, cancels and commits; root releases Back to Android.', flush=True)

    # Sheet detents: slow drags, flings, cancellation, background and repeated transitions.
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
    settled_sheet(page, 'peek')
    camera = page.evaluate(CAMERA)
    full = sheet.evaluate('el=>el.offsetHeight')
    drag(page, -(full - 92 - full / 2))
    settled_sheet(page, 'half')
    fling(page, -30)
    settled_sheet(page, 'full')
    fling(page, 30)
    settled_sheet(page, 'half')
    # The same short travel with a 300ms rest before release is not a fling.
    timed_gesture(page, [(-15, 8), (-30, 16)], 300)
    settled_sheet(page, 'half')
    # Below the 8px touch-equivalent slop for mouse is 4px: a 3px wobble is not a drag.
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 3); page.mouse.up()
    settled_sheet(page, 'half')
    # pointercancel returns to the starting detent instead of snapping to the nearest one.
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y - 120, steps=6)
    expect(sheet).to_have_attribute('data-sheet-dragging', '')
    check(page.evaluate("document.documentElement.hasAttribute('data-sheet-gesture')"), 'sheet gesture flag missing')
    sheet.locator('.sheet-grabber').dispatch_event('pointercancel', {'pointerId': 1})
    settled_sheet(page, 'half')
    page.mouse.up()
    # Background during a drag (app switch, lock) also restores the starting detent.
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 140, steps=6)
    page.evaluate("nativeEvents.appStateChange({isActive:false})")
    settled_sheet(page, 'half')
    page.mouse.up()
    page.evaluate("nativeEvents.appStateChange({isActive:true})")
    back_enabled(page, True)
    # A predictive Back gesture takes over from a drag in progress.
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y - 100, steps=6)
    page.evaluate("nativeEvents.backStarted({edge:'left',progress:0})")
    settled_sheet(page, 'half')
    page.mouse.up()
    page.evaluate("nativeEvents.backCancelled()")
    # Repeated transitions leave no stale drag state or inline position.
    for i in range(10):
        if i % 2 == 0:
            fling(page, -30)
            settled_sheet(page, 'full')
        else:
            fling(page, 30)
            settled_sheet(page, 'half')
    offset = sheet.evaluate("el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m42")
    check(abs(offset - full / 2) <= 2, f'half detent position drifted ({offset} vs {full / 2})')
    check(page.evaluate(CAMERA) == camera, 'sheet gestures moved the camera')
    print('Sheet detents: slop, drag, fling, cancel, background, Back takeover and 10 repeated transitions.', flush=True)

    # Arbitration: a sheet drag owns input; a canvas gesture in progress blocks a sheet drag.
    cdp = context.new_cdp_session(page)
    canvas_point = page.evaluate("""()=>{const r=document.querySelector('canvas').getBoundingClientRect();
      const s=document.querySelector('.detail-sheet[data-open]').getBoundingClientRect();return [r.left+r.width/2, Math.max(r.top+60,(s.top-80))]}""")
    cx, cy = canvas_point
    selected_before = page.evaluate("document.querySelector('.structure-title')?.textContent")
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y + 60, steps=5)
    expect(sheet).to_have_attribute('data-sheet-dragging', '')
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx, 'y': cy, 'id': 7}]})
    for step in range(1, 6):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx + 20 * step, 'y': cy, 'id': 7}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    page.mouse.move(x, y, steps=4)
    page.wait_for_timeout(150)
    page.mouse.up()
    settled_sheet(page, 'half')
    page.wait_for_timeout(300)
    check(page.evaluate(CAMERA) == camera, 'canvas orbited during a sheet drag')
    check(page.evaluate("document.querySelector('.structure-title')?.textContent") == selected_before, 'canvas tap selected during a sheet drag')
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx, 'y': cy, 'id': 8}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx + 30, 'y': cy, 'id': 8}]})
    check(page.evaluate("!!document.querySelector('.canvas-gesture')"), 'canvas gesture not marked')
    x, y = grab_point(page)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x, y - 150, steps=6)
    check(not sheet.evaluate("el=>el.hasAttribute('data-sheet-dragging')"), 'sheet dragged during a canvas gesture')
    page.mouse.up()
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    settled_sheet(page, 'half')
    check(page.evaluate("!document.querySelector('.canvas-gesture')"), 'canvas gesture flag left behind')
    print('Arbitration: sheet drag blocks orbit and taps; canvas gesture blocks sheet drag.', flush=True)

    # Profile sheet previews above everything else; examination pause asks and never previews.
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
    page.get_by_role('button', name='Study tools menu', exact=True).click()
    page.get_by_role('button', name='Manage local profiles', exact=True).click()
    expect(page.get_by_role('heading', name='Local profiles', exact=True)).to_be_visible()
    page.evaluate("nativeEvents.backStarted({edge:'left',progress:.4})")
    check(page.evaluate("document.querySelector('[data-back-preview]')?.classList.contains('profile-sheet')"), 'profile sheet did not preview')
    check(page.evaluate("document.querySelector('.profile-sheet').style.scale") == '0.976', 'profile sheet preview scale')
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    check(page.evaluate("document.querySelector('.profile-sheet')?.getAnimations().filter(a=>a instanceof Animation&&!(a instanceof CSSTransition)&&!(a instanceof CSSAnimation)).length??0") == 0, 'commit started a script animation that holds the exit')
    try:
        expect(page.get_by_role('heading', name='Local profiles', exact=True)).to_have_count(0)
    except AssertionError:
        print('Profile sheet Back diagnostics:', page.evaluate(BACK_DIAGNOSTICS), flush=True)
        raise
    page.get_by_role('button', name='Open system layers', exact=True).click()
    page.get_by_role('button', name='Study & Spotter', exact=True).click()
    page.get_by_role('button', name='Examination', exact=True).click()
    page.get_by_label('Questions', exact=True).fill('1')
    page.get_by_label('Minutes (0 for untimed)', exact=True).fill('10')
    page.get_by_role('button', name='Start session', exact=True).click()
    expect(page.get_by_role('button', name='Submit examination', exact=True)).to_be_visible()
    back_enabled(page, True)
    page.evaluate("nativeEvents.backStarted({edge:'left',progress:.6})")
    check(not page.evaluate("!!document.querySelector('[data-back-preview]')"), 'examination previewed a dismissal')
    page.once('dialog', lambda dialog: dialog.dismiss())
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role('region', name='Anatomy learning')).to_be_visible()
    page.once('dialog', lambda dialog: dialog.accept())
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role('region', name='Anatomy learning')).to_have_count(0)
    print('Back: profile sheet preview; examination asks before pausing and never previews.', flush=True)

    # Keyboard: adjustResize shrinks the WebView; the bottom navigation yields its space.
    # Back from Study returns to Explore, where Android owns Back again.
    if page.evaluate(LAST_BACK):
        page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    back_enabled(page, False)
    nav = page.locator('.shell-nav')
    expect(nav).to_be_visible()
    page.get_by_role('button', name='Search anatomy', exact=True).first.click()
    field = page.get_by_label('Search named anatomical structures')
    field.focus()
    page.set_viewport_size({'width': 390, 'height': 844 - 336})
    page.wait_for_function("document.documentElement.hasAttribute('data-keyboard')")
    expect(nav).to_be_hidden()
    box = field.bounding_box()
    check(box and box['y'] >= 0 and box['y'] + box['height'] <= 844 - 336, f'search field hidden by keyboard {box}')
    overflow = page.evaluate("document.scrollingElement.scrollWidth>innerWidth")
    check(not overflow, 'sideways overflow with keyboard')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_function("!document.documentElement.hasAttribute('data-keyboard')")
    expect(nav).to_be_visible()
    # A resize without a focused editable control is not a keyboard.
    page.locator('body').evaluate("()=>document.activeElement?.blur()")
    page.set_viewport_size({'width': 390, 'height': 600})
    page.wait_for_timeout(200)
    check(not page.evaluate("document.documentElement.hasAttribute('data-keyboard')"), 'plain resize marked as keyboard')
    page.set_viewport_size({'width': 390, 'height': 844})
    print('Keyboard: field stays above a 336px keyboard, navigation yields and returns.', flush=True)
    context.close()

    # ---------- Reduced motion: Back still dismisses, nothing previews ----------
    context = new_context(browser, 390, 844, motion='reduce')
    page = open_viewer(context, complete=False)
    page.wait_for_function("typeof inspect_anatomical_structure!=='undefined'", timeout=60000)
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
    expect(page.locator('.detail-sheet[data-open]')).to_be_visible()
    page.evaluate("nativeEvents.backStarted({edge:'left',progress:0});nativeEvents.backProgressed({edge:'left',progress:.8})")
    check(not page.evaluate("!!document.querySelector('[data-back-preview]')"), 'preview under reduced motion')
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
    context.close()
    print('Reduced motion: no Back preview, dismissal unchanged.', flush=True)

    # ---------- Edge-to-edge insets and cutouts at the eight reference viewports, both themes ----------
    INSET_AUDIT = """(inset)=>{
      const W=innerWidth,H=innerHeight,bad=[];
      const shown=el=>{const s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>.05&&el.checkVisibility?.()!==false;};
      for(const el of document.querySelectorAll('button,a[href],input,select,textarea,[role=tab]')){
        if(!shown(el)||el.closest('.atlas-label,[aria-hidden=true],[inert]'))continue;
        // Clip to scrolling ancestors: rows scrolled out of a panel are not on screen.
        const b=el.getBoundingClientRect(),r={left:b.left,top:b.top,right:b.right,bottom:b.bottom};
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){
          const s=getComputedStyle(p);
          if(s.overflowX==='visible'&&s.overflowY==='visible')continue;
          const c=p.getBoundingClientRect();
          r.left=Math.max(r.left,c.left);r.top=Math.max(r.top,c.top);r.right=Math.min(r.right,c.right);r.bottom=Math.min(r.bottom,c.bottom);
        }
        r.width=r.right-r.left;r.height=r.bottom-r.top;
        if(r.width<2||r.height<2||r.right<=0||r.bottom<=0||r.left>=W||r.top>=H)continue;
        if(r.left<inset.left-1||r.top<inset.top-1||r.right>W-inset.right+1||r.bottom>H-inset.bottom+1)
          bad.push((el.getAttribute('aria-label')||el.textContent||el.tagName).trim().slice(0,40)+' '+[r.left,r.top,r.right,r.bottom].map(Math.round));
      }
      const shell=document.querySelector('.app-shell')?.getBoundingClientRect();
      const nav=document.querySelector('.shell-nav');const navBox=nav&&shown(nav)?nav.getBoundingClientRect():null;
      return {bad,overflow:document.scrollingElement.scrollWidth>W,shell:shell&&{top:shell.top,height:shell.height,left:shell.left,width:shell.width},
        nav:navBox&&{bottom:navBox.bottom},layout:document.querySelector('.studio')?.dataset.layout,
        background:getComputedStyle(document.body).backgroundColor};
    }"""
    for theme in ('day', 'night'):
        for width, height in REFERENCE_VIEWPORTS:
            landscape = width > height
            # Phone-like insets: status bar + gesture bar in portrait; cutout on the left in landscape.
            inset = ({'left': 44, 'right': 0, 'top': 0, 'bottom': 20} if landscape and height <= 600
                     else {'left': 0, 'right': 0, 'top': 40, 'bottom': 24})
            context = new_context(browser, width, height, theme=theme, touch=width < 1100)
            page = context.new_page()
            cdp = context.new_cdp_session(page)
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': inset})
            page.goto(origin + '/?atlasDiagnostics', wait_until='domcontentloaded')
            complete_onboarding(page)
            page.wait_for_function("!!window.atlasRendering?.()", timeout=60000)
            page.wait_for_function("typeof inspect_anatomical_structure!=='undefined'", timeout=60000)
            label = f'{theme} {width}x{height} insets {inset}'
            for state in ('explore', 'selected'):
                if state == 'selected':
                    page.evaluate("inspect_anatomical_structure.execute({id:'FMA7148'})")
                    expect(page.locator('.detail-sheet[data-open]')).to_be_visible()
                    page.wait_for_function("!document.querySelector('[data-starting-style]')")
                page.wait_for_timeout(250)
                result = page.evaluate(INSET_AUDIT, inset)
                check(not result['bad'], f'{label} {state}: controls inside insets {result["bad"][:6]}')
                check(not result['overflow'], f'{label} {state}: sideways overflow')
                if result['layout'] == 'phone' and result['shell']:
                    check(result['shell']['height'] <= 52 + inset['top'] + 1, f'{label}: app bar taller than 52px + inset {result["shell"]}')
                if result['nav'] and result['layout'] == 'phone':
                    check(abs(result['nav']['bottom'] - height) <= 1, f'{label}: navigation does not reach the bottom edge {result["nav"]}')
                if result['layout'] == 'landscape' and result['shell']:
                    check(result['shell']['left'] <= 0.5, f'{label}: rail leaves a band at the cutout {result["shell"]}')
            expected = '#0e1317' if theme == 'night' else '#f6f7f8'
            page.wait_for_function(f"nativeCalls.some(c=>c[1]==='setAppearance'&&c[2].background==='{expected}'&&c[2].dark==={str(theme == 'night').lower()})", polling=BRIDGE_POLL_MS)
            context.close()
        print(f'Insets and cutouts: 8 viewports, {theme}, explore and selected.', flush=True)
    browser.close()

if failures:
    print(f'{len(failures)} Android polish failure(s)', flush=True)
    sys.exit(1)
print('Android polish contracts passed (simulated; not WebView or device evidence).', flush=True)
