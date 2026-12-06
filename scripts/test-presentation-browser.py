"""Pixel and full-screen regressions on the production renderer."""
import os
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import complete_onboarding

# The default WebGL framebuffer can be discarded after the browser composites it.
# Read within the rendering callback, after Three.js draws and before compositing.
# Only arm the probe for the two frames whose pixels the test compares.
PIXEL_PROBE = """() => {
    const schedule = window.requestAnimationFrame.bind(window);
    let armed = false, sample;
    window.atlasPixelProbe = {
        arm(){sample=undefined;armed=true;},
        stop(){armed=false;window.requestAnimationFrame=schedule;},
        get sample(){return sample;}
    };
    window.requestAnimationFrame = callback => schedule(time => {
        const frame = armed ? window.atlasRendering?.().renderFrame : undefined;
        callback(time);
        if(frame===undefined)return;
        const state = window.atlasRendering?.();
        if(!state?.projection.settled || state.renderFrame===frame || !state.selectionBounds)return;
        const canvas = document.querySelector('.scene canvas');
        const gl = canvas.getContext('webgl2');
        const {left,top,right,bottom} = state.selectionBounds;
        const sx = gl.drawingBufferWidth / canvas.clientWidth;
        const sy = gl.drawingBufferHeight / canvas.clientHeight;
        const x = Math.floor(left*sx), y = Math.floor(gl.drawingBufferHeight-bottom*sy);
        const width = Math.ceil(right*sx)-x;
        const height = Math.ceil(gl.drawingBufferHeight-top*sy)-y;
        if(x<0 || y<0 || width<=0 || height<=0 ||
           x+width>gl.drawingBufferWidth || y+height>gl.drawingBufferHeight){
            sample={error:'selection is outside the drawing buffer',bounds:state.selectionBounds};
            armed=false;
            return;
        }
        const pixels = new Uint8Array(width*height*4);
        gl.readPixels(x,y,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        sample={frame:state.renderFrame,x,y,width,height,pixels};
    });
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':1440,'height':900}, reduced_motion='reduce')
    page.add_init_script("""localStorage.setItem('atlas-quality','Low');
        document.modelContext={registerTool(tool){window[tool.name]=tool}};""")
    page.add_init_script("(" + PIXEL_PROBE + ")()")
    page.goto(sys.argv[1]+'/?atlasDiagnostics',wait_until='domcontentloaded')
    complete_onboarding(page)
    page.wait_for_function('window.atlasRendering?.().complete!=null',timeout=120000)

    def button(name):
        return page.get_by_role('button',name=name,exact=True)

    def settle():
        page.wait_for_function('atlasRendering().projection.settled && atlasRendering().loopIdle')


    def sampled_frame(name, frame):
        return page.evaluate("""([name,frame])=>{
            const sample=atlasPixelProbe.sample;
            if(!sample || sample.frame!==frame)
                throw new Error('Pixel readback missing for settled frame '+frame+': '+JSON.stringify(
                    {sampleFrame:sample?.frame,error:sample?.error,bounds:sample?.bounds}));
            window[name]=sample;
            return [sample.x,sample.y,sample.width,sample.height];
        }""", [name,frame])

    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    settle()
    previous = page.evaluate('atlasRendering().renderFrame')
    page.evaluate('atlasPixelProbe.arm()')
    button('Isolate structure').click()
    page.wait_for_function('frame=>atlasRendering().renderFrame>frame',arg=previous)
    settle()
    original = page.get_by_role('switch',name='Original colours')
    before = page.evaluate('atlasRendering()')
    tinted = sampled_frame('tintedPixels',before['renderFrame'])
    page.evaluate('atlasPixelProbe.arm()')
    original.click()
    expect(original).to_be_checked()
    page.wait_for_function('frame=>atlasRendering().renderFrame>frame',arg=before['renderFrame'])
    settle()
    after = page.evaluate('atlasRendering()')
    assert tinted==sampled_frame('untintedPixels',after['renderFrame'])
    page.evaluate('atlasPixelProbe.stop()')
    for key in ('selectionBounds','cameraPosition','cameraTarget','calls','triangles'):
        assert before.get(key)==after.get(key), key
    expect(page.locator('.structure-meta')).to_contain_text('FMA15900')
    changed = page.evaluate("""()=>{
        const first=tintedPixels.pixels,second=untintedPixels.pixels;
        let count=0;
        for(let i=0;i<first.length;i+=4)if(Math.abs(first[i]-second[i])+Math.abs(first[i+1]-second[i+1])+Math.abs(first[i+2]-second[i+2])>20)count++;
        return count;
    }""")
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
