"""Pixel and full-screen regressions on the production renderer."""
import base64
import os
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import complete_onboarding

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':1440,'height':900}, reduced_motion='reduce')
    page.add_init_script("""localStorage.setItem('atlas-quality','Low');
        document.modelContext={registerTool(tool){window[tool.name]=tool}};""")
    page.goto(sys.argv[1]+'/?atlasDiagnostics',wait_until='domcontentloaded')
    complete_onboarding(page)
    page.wait_for_function('window.atlasRendering?.().complete!=null',timeout=120000)

    def button(name):
        return page.get_by_role('button',name=name,exact=True)

    def settle():
        page.wait_for_function('atlasRendering().projection.settled && atlasRendering().loopIdle')

    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    button('Isolate structure').click()
    settle()
    original = page.get_by_role('switch',name='Original colours')
    before = page.evaluate('atlasRendering()')
    box = before['selectionBounds']
    clip = dict(x=box['left'],y=box['top'],width=box['right']-box['left'],height=box['bottom']-box['top'])
    tinted = page.screenshot(clip=clip)
    original.click()
    expect(original).to_be_checked()
    page.wait_for_function('frame=>atlasRendering().renderFrame>frame',arg=before['renderFrame'])
    settle()
    untinted = page.screenshot(clip=clip)
    after = page.evaluate('atlasRendering()')
    for key in ('selectionBounds','cameraPosition','cameraTarget','calls','triangles'):
        assert before.get(key)==after.get(key), key
    expect(page.locator('.structure-meta')).to_contain_text('FMA15900')
    changed = page.evaluate("""async ([a,b])=>{
        async function pixels(data){
            const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
            const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
            const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
            return ctx.getImageData(0,0,img.width,img.height).data;
        }
        const [first,second]=await Promise.all([pixels(a),pixels(b)]);
        let count=0;
        for(let i=0;i<first.length;i+=4)if(Math.abs(first[i]-second[i])+Math.abs(first[i+1]-second[i+1])+Math.abs(first[i+2]-second[i+2])>20)count++;
        return count;
    }""", [base64.b64encode(image).decode() for image in (tinted,untinted)])
    assert changed>100, changed
    print(f'Isolation colour toggle changed {changed} pixels with identical camera, selection bounds and catalogue ID.',flush=True)

    for width,height in [(1440,900),(834,1112),(390,844),(844,390)]:
        page.set_viewport_size({'width':width,'height':height})
        wait = page.locator('.studio')
        expect(wait).to_have_attribute('data-inspector', 'open' if width==1440 or height==390 else 'peek')
        opener = button('Full screen')
        opener.click()
        expect(wait).to_have_attribute('data-fullscreen','true')
        if page.evaluate('document.fullscreenEnabled'):
            page.wait_for_function('document.fullscreenElement===document.documentElement')
        expect(page.locator('.app-shell')).to_be_hidden()
        expect(page.locator('.detail-sheet')).to_be_hidden()
        expect(page.locator('.model-credit')).to_be_in_viewport()
        expect(original).to_be_in_viewport(ratio=1)
        switch_box=original.bounding_box()
        exit_box=button('Exit full screen').bounding_box()
        assert switch_box['x']+switch_box['width']<=exit_box['x'], (width,switch_box,exit_box)
        settle()
        expect(wait).to_have_attribute('data-dimmed','true',timeout=10000)
        page.mouse.move(width//2,height//2)
        expect(wait).not_to_have_attribute('data-dimmed','true')
        if width==1440:
            button('Source & credits').click()
            expect(page.get_by_text('A body, revealed.')).to_be_visible()
            page.keyboard.press('Escape')
        if height==390:
            page.evaluate('document.exitFullscreen()')
        else:
            page.keyboard.press('Escape')
        expect(wait).not_to_have_attribute('data-fullscreen','true')
        expect(page.locator('.detail-sheet')).to_be_visible()
        expect(opener).to_be_focused()
        print(f'{width}×{height} fullscreen, attribution and layout restoration passed.',flush=True)
    # Exercise a transient zero-sized host without publishing a zero GPU buffer.
    settle()
    dimensions = page.evaluate('atlasRendering().drawingBuffer')
    page.locator('.scene').evaluate("""async host=>{
        host.style.display='none';
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }""")
    assert page.evaluate('atlasRendering().drawingBuffer')==dimensions
    page.locator('.scene').evaluate("host=>host.style.removeProperty('display')")
    settle()
    assert page.evaluate('atlasRendering().cameraPosition.every(Number.isFinite)')
    button('Remove isolation').click()
    expect(original).to_have_count(0)
    expect(page.locator('.structure-meta')).to_contain_text('FMA15900')
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    button('Isolate structure').click()
    expect(page.get_by_role('switch',name='Original colours')).to_be_checked()
    browser.close()
