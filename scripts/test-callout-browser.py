"""Production browser contract for the selected anatomical surface callout."""
import os
import statistics
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import complete_onboarding

VIEWPORTS = ((1440, 900), (1280, 768), (834, 1112), (768, 1024),
             (390, 844), (320, 568), (844, 390), (800, 360))
OBSTACLES = ('.app-shell,.shell-nav,.detail-sheet,.layers-panel,.bottom-dock,.model-credit,'
             '.isolation-tools,.view-controls,.views-popover,[data-open-panel],.fullscreen-exit')
CHECK_BOX = """obstacles=>{
 const host=document.querySelector('.scene').getBoundingClientRect(),d=atlasRendering();
 const label=document.querySelector('.atlas-label'),line=document.querySelector('.atlas-leader');
 const hit=(x,y)=>document.elementFromPoint(x,y);
 const box=label.getBoundingClientRect(),selection=d.selectionBounds;
 const overlaps=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
 const occluders=[...document.querySelectorAll(obstacles)].filter(e=>e.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}));
 const x=host.left+parseFloat(line.style.left),y=host.top+parseFloat(line.style.top);
 const transform=new DOMMatrix(getComputedStyle(line).transform),len=parseFloat(line.style.width);
 const leaderCovers=occluders.some(e=>{
  const r=e.getBoundingClientRect();
  return [.1,.25,.5,.75,.9].some(t=>{
   const lx=x+len*t*transform.a,ly=y+len*t*transform.b;return lx>r.left&&lx<r.right&&ly>r.top&&ly<r.bottom;
  });
 });
 return {
  visible:label.checkVisibility({checkVisibilityCSS:true}),
  clipped:label.scrollWidth>label.clientWidth||label.scrollHeight>label.clientHeight,
  out:box.left<host.left||box.right>host.right||box.top<host.top||box.bottom>host.bottom,
  onSelection:selection&&overlaps(box,{left:host.left+selection.left,right:host.left+selection.right,
     top:host.top+selection.top,bottom:host.top+selection.bottom}),
  covers:occluders.filter(e=>overlaps(box,e.getBoundingClientRect())).map(e=>e.className),
  leaderCovers,anchorOnCanvas:hit(x,y)?.tagName==='CANVAS',
  mesh:label.dataset.mesh,anchor:[x,y]
 };
}"""

origin=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                              args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=browser.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce',service_workers='block')
    ctx.add_init_script("""localStorage.setItem('atlas-quality','Low');
      document.modelContext={registerTool(t){window[t.name]=t}}""")
    page=ctx.new_page()
    label=page.locator('.atlas-label')
    studio=page.locator('.studio')
    sheet=page.locator('.detail-sheet[data-open]')
    button=lambda name:page.get_by_role('button',name=name,exact=True)
    state=lambda:page.evaluate('atlasRendering()')

    def settle():
        page.wait_for_function('atlasRendering().loopIdle && atlasRendering().projection.settled',
                               polling=150,timeout=90000)

    def assert_pose(after,before,case):
        for field in ('cameraPosition','cameraTarget'):
            assert all(abs(a-b)<1e-9 for a,b in zip(after[field],before[field])), (case,field,before[field],after[field])

    def check(label_case, visible=False):
        if visible:
            expect(label).to_be_visible(timeout=15000)
        info=page.evaluate(CHECK_BOX,OBSTACLES)
        if info['visible']:
            assert info['anchorOnCanvas'] and info['mesh'], (label_case,info)
            assert not (info['clipped'] or info['out'] or info['onSelection'] or info['covers'] or info['leaderCovers']), (label_case,info)
        return info

    def inspect(id):
        return page.evaluate('id=>inspect_anatomical_structure.execute({id})',id)

    def isolate():
        control=button('Isolate structure')
        if control.is_visible():
            control.press('Enter')
        expect(button('Show surrounding anatomy')).to_be_visible()
        settle()

    def zoom_out(steps):
        point=page.evaluate("""()=>{
          const f=atlasRendering().safeFrame;
          for(const y of [.25,.5,.75])for(const x of [.25,.5,.75]){
            const p=[f.left+(f.right-f.left)*x,f.top+(f.bottom-f.top)*y];
            if(document.elementFromPoint(...p)?.tagName==='CANVAS')return p;
          }
          return null;
        }""")
        assert point, 'No canvas point available for wheel zoom'
        page.mouse.move(*point)
        # OrbitControls r159 uses one fixed dolly factor per wheel event.
        for _ in range(steps):
            before=state()['cameraPosition']
            page.mouse.wheel(0,120)
            page.wait_for_function("before=>atlasRendering().cameraPosition.some((x,i)=>Math.abs(x-before[i])>1e-5)",arg=before)
        page.evaluate('atlasSettleCamera()')
        settle()

    def draw_samples():
        samples=[]
        for _ in range(5):
            frame=state()['renderFrame']
            page.evaluate('atlasSettleCamera()')
            page.wait_for_function('seq=>atlasRendering().renderFrame>seq && atlasRendering().loopIdle',arg=frame)
            last=state()
            assert last['renderFrame']==frame+1,last
            samples.append(last)
        return samples

    try:
        held=[]
        page.route('**/body-11.bin.gz',lambda route:held.append(route))
        page.goto(origin+'/?atlasDiagnostics',wait_until='domcontentloaded')
        complete_onboarding(page)
        page.wait_for_function("window.atlasRendering?.().chunks.filter(c=>c==='resident').length===14",timeout=180000)
        expect(button('Structure labels')).to_have_attribute('aria-pressed','false')
        button('Structure labels').press('Enter')
        inspect('FMA15900')
        isolate()
        expect(label).to_be_hidden()
        held[0].continue_()
        page.wait_for_function('atlasRendering().complete!=null',timeout=90000)
        settle()
        anchor=check('progressive bladder',visible=True)
        # A real pointer tap at the marker must resolve the same rendered mesh.
        page.mouse.click(*anchor['anchor'])
        expect(sheet.locator('.structure-title')).to_have_text('Urinary bladder',ignore_case=True)
        isolate()
        assert check('anchor picking',visible=True)['mesh']==anchor['mesh']
        label.press('Enter')
        expect(sheet.locator('.structure-title')).to_have_text('Urinary bladder',ignore_case=True)
        isolate()
        assert check('keyboard label activation',visible=True)['mesh']==anchor['mesh']
        before=state()
        on=draw_samples()
        button('Structure labels').press('Enter')
        expect(label).to_be_hidden()
        off=draw_samples()
        for sample in on+off:
            assert all(sample[key]==before[key] for key in
                       ('calls','triangles','cameraPosition','cameraTarget','selectionBounds')), sample
        print(f"Draw calls on/off: {before['calls']}; triangles: {before['triangles']}; "
              f"visible annotation median: {statistics.median(s['annotationMs'] for s in on):.2f} ms",flush=True)
        button('Structure labels').press('Enter')
        settle()

        # Leave a gutter around the isolated model, including on short screens.
        zoom_out(1)
        pose=state()
        for width,height in VIEWPORTS:
            page.set_viewport_size({'width':width,'height':height})
            page.wait_for_function("w=>parseFloat(document.querySelector('canvas').style.width)===w",arg=width)
            for theme in ('day','night'):
                page.locator('html').evaluate("(el,night)=>el.classList.toggle('night',night)",theme=='night')
                settle()
                info=check(f'{width}x{height} {theme}')
                print(f'{width}x{height} {theme}: '+('positioned' if info['visible'] else 'hidden to avoid overlap'),flush=True)
                assert_pose(state(),pose,(width,height,theme))
            if sheet.get_attribute('data-detent')=='peek':
                toggle=sheet.locator('.inspector-toggle')
                for key,detent in [('ArrowUp','half'),('ArrowUp','full'),('ArrowDown','half'),('ArrowDown','peek')]:
                    toggle.press(key)
                    expect(sheet).to_have_attribute('data-detent',detent)
                    settle()
                    check(f'{width}x{height} {detent}')
                    after=state()
                    assert_pose(after,pose,(width,height,detent))
                    assert abs(after['projection']['userScale']-pose['projection']['userScale'])<1e-9
        page.set_viewport_size({'width':1440,'height':900})
        settle()
        check('restored desktop',visible=True)
        for mouse_button in ('left','right'):
            current=state()
            page.mouse.move(570,420)
            page.mouse.down(button=mouse_button)
            page.mouse.move(615,442,steps=3)
            expect(label).to_be_hidden()
            page.mouse.up(button=mouse_button)
            page.evaluate('atlasSettleCamera()')
            settle()
            check(f'{mouse_button} drag release',visible=True)
            assert state()['cameraPosition']!=current['cameraPosition']
            if mouse_button=='right':
                assert state()['cameraTarget']!=current['cameraTarget']
        # Fullscreen and real drawer changes must re-evaluate DOM obstacles.
        button('Full screen').press('Enter')
        expect(studio).to_have_attribute('data-fullscreen','true')
        settle()
        check('fullscreen',visible=True)
        button('Exit full screen').press('Enter')
        expect(studio).not_to_have_attribute('data-fullscreen','true')
        page.wait_for_function('document.fullscreenElement===null')
        expect(button('Full screen')).to_be_focused()
        button('Clinical').press('Enter')
        drawer=page.locator('.disease-panel')
        expect(drawer).to_be_visible()
        settle()
        check('clinical drawer')
        button('Explore').press('Enter')
        expect(drawer).to_have_count(0)

        for cid in ('FMA7088','FMA3874'):
            entry=inspect(cid)
            isolate()
            check(f'{cid} at the default fit')
            # A positive wrapping fixture needs a genuine gutter around the organ.
            zoom_out(12)
            check(cid,visible=True)
            expect(label).to_contain_text(entry['name'],ignore_case=True)
        # A modal covering the stage leaves no permissible label or leader.
        page.evaluate("""()=>{const cover=document.createElement('div');
          cover.className='disease-panel';cover.id='callout-test-cover';
          cover.style.cssText='position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:100';
          document.querySelector('.studio').append(cover)}""")
        assert page.locator('#callout-test-cover').bounding_box()=={'x':0,'y':0,'width':1440,'height':900}
        expect(label).to_be_hidden()
        page.locator('#callout-test-cover').evaluate('el=>el.remove()')
        check('no-space recovery',visible=True)
        settle()
        before=state()
        page.wait_for_timeout(250)
        assert state()['renderFrame']==before['renderFrame']
        assert page.evaluate("localStorage.getItem('atlas-labels')")=='true'
        print('Callout placement, progressive loading, picking, gestures, controls and draw budget passed.',flush=True)
    except Exception:
        print(page.evaluate("({render:window.atlasRendering?.(),label:document.querySelector('.atlas-label')?.outerHTML})"),flush=True)
        raise
    finally:
        browser.close()
