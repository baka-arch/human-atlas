"""Pixel and full-screen regressions on the production renderer."""
import os
import sys

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright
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

# Settled means the page thread is idle and the GPU has finished every submitted frame.
# The hosted CI browser (Playwright 1.62's Chromium 151 headless shell) composites in software
# and does not hold WebGL back while SwiftShader falls behind, so a page-thread idle check alone can leave tens of seconds of
# queued frames. The next synchronous GPU point (a resize, a pixel readback, a compositor
# copy) then waits behind them, which stalls clicks and media-query updates. A WebGL fence
# placed after the last rendered frame signals once that work is complete, without blocking
# the page thread. Polled on a timer, not requestAnimationFrame, which is what a backlog starves.
SETTLED = """() => {
    const state = window.atlasRendering?.();
    const gl = document.querySelector('.scene canvas')?.getContext('webgl2');
    const gpu = window.presentationGpuFence ??= {fence: null, frame: -1};
    const drop = () => { if (gpu.fence) gl?.deleteSync(gpu.fence); gpu.fence = null; };
    if (!state || !gl || !state.projection.settled || !state.loopIdle) { drop(); return false; }
    if (gpu.fence && gpu.frame === state.renderFrame) {
        if (gl.getSyncParameter(gpu.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
        drop();
        return true;
    }
    drop();
    gpu.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gpu.frame = state.renderFrame;
    gl.flush();
    return false;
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

    def button(name):
        return page.get_by_role('button',name=name,exact=True)

    def settle(timeout=None):
        page.wait_for_function(SETTLED,polling=100,timeout=timeout)

    def loaded():
        """Every chunk is resident and the GPU has finished its progressive frames."""
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        # Loading submits one full-body frame per arriving chunk; let them drain within the
        # same budget as the load itself before the first interaction.
        try:
            settle(timeout=120000)
        except PlaywrightTimeout:
            print('Loaded frames did not finish on the GPU within 120s:', page.evaluate(
                """()=>{const r=atlasRendering();return {renderFrame:r.renderFrame,loopIdle:r.loopIdle,
                  settled:r.projection.settled,complete:r.complete}}"""), flush=True)
            raise

    loaded()

    def diagnosed_click(locator, what):
        """Click unchanged; if the browser never acknowledges it, report whether the page
        thread still answers, so a stalled compositor or GPU process can be told apart from
        a blocked page or a covered control. Always re-raises."""
        try:
            locator.click()
        except PlaywrightTimeout:
            try:
                # Timer polling probes the page thread; requestAnimationFrame needs a frame.
                page.wait_for_function('true', polling=100, timeout=5000)
                state = page.evaluate("""async()=>{const r=atlasRendering(),b=document.activeElement;
                    const gl=document.querySelector('.scene canvas')?.getContext('webgl2');
                    const fence=gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl?.flush();
                    const frame=await Promise.race([new Promise(done=>requestAnimationFrame(()=>done('delivered'))),
                      new Promise(done=>setTimeout(()=>done('none within 2s'),2000))]);
                    const gpu=fence?(gl.getSyncParameter(fence,gl.SYNC_STATUS)===gl.SIGNALED?'idle':'busy after 2s'):'no context';
                    if(fence)gl.deleteSync(fence);
                    return {pageThread:'responsive',animationFrame:frame,gpu,renderFrame:r.renderFrame,loopIdle:r.loopIdle,
                      settled:r.projection.settled,focus:b&&(b.getAttribute('aria-label')||b.tagName),
                      visibility:document.visibilityState}}""")
                box = locator.bounding_box()
                if box:
                    state['topmost'] = page.evaluate("([x,y])=>{const e=document.elementFromPoint(x,y);return e&&(e.closest('button')?.getAttribute('aria-label')||e.className||e.tagName)}",
                                                     [box['x']+box['width']/2, box['y']+box['height']/2])
            except PlaywrightTimeout:
                state = {'pageThread': 'unresponsive for 5s'}
            except Exception as error:  # Diagnostics must never replace the original failure.
                state = {'diagnosticError': str(error)[:200]}
            print(f'{what} click was not acknowledged:', state, flush=True)
            raise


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
    diagnosed_click(button('Isolate structure'), 'Isolate')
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
        if height==390 and page.evaluate('document.fullscreenElement!==null'):
            button('Show camera views').click()
            expect(page.locator('.views-popover')).to_be_visible()
            page.evaluate('document.exitFullscreen()')
        else:
            page.keyboard.press('Escape')
        expect(wait).not_to_have_attribute('data-fullscreen','true')
        expect(page.locator('.views-popover')).to_have_count(0)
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
    loaded()
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    settle()
    button('Isolate structure').click()
    expect(page.get_by_role('switch',name='Original colours')).to_be_checked()
    # Exercise the approved in-page fallback even on browsers with the Fullscreen API.
    page.evaluate("Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false})")
    studio = page.locator('.studio')
    isolation = page.locator('.isolation-tools')
    sheet = page.locator('.detail-sheet')
    controls = page.locator('.views-popover')
    remove = button('Remove isolation')

    def isolate(concept):
        selected = page.evaluate('id=>inspect_anatomical_structure.execute({id})',concept)
        button('Isolate structure').click()
        settle()
        expect(isolation).to_be_visible()
        return selected

    for theme in ('day','night'):
        page.evaluate("(night)=>document.documentElement.classList.toggle('night',night)",theme=='night')
        for w,h,layout in [(1280,768,'desktop'),(844,390,'landscape'),(800,360,'landscape'),(320,568,'phone')]:
            page.set_viewport_size({'width':w,'height':h})
            expect(studio).to_have_attribute('data-layout',layout)
            selected = isolate('FMA15900' if w==320 else 'FMA3874')
            expect(sheet).to_be_visible()
            chip, inspector = isolation.bounding_box(), sheet.bounding_box()
            assert chip['x']+chip['width']<=inspector['x']+1 or chip['y']+chip['height']<=inspector['y']+1, (theme,w,chip,inspector)
            expect(remove).to_have_accessible_description(f"Isolated: {selected['name']}")
            assert remove.bounding_box()['width']>=44 and remove.bounding_box()['height']>=44
            expect(original).to_be_in_viewport(ratio=1)
            assert original.evaluate("""el=>['width','height'].every(prop=>
                parseFloat(getComputedStyle(el,'::after')[prop])>=44)""")
            # Hit-test the actual switch and prove the long name remains out of its way.
            was_original=original.is_checked()
            original.click()
            expect(original).to_be_checked(checked=not was_original)
            assert chip['height']<=48, (theme,w,chip)
            if w==320:
                frame=page.evaluate('atlasRendering().safeFrame')
                assert frame['bottom']-frame['top']>=220,(theme,frame)

        page.set_viewport_size({'width':390,'height':844})
        button('Search anatomy').click()
        expect(page.get_by_role('combobox')).to_be_focused()
        expect(isolation).to_have_count(0)
        page.get_by_role('combobox').press('Escape')
        expect(isolation).to_be_visible()
        assert original.is_checked()==(not was_original)

        for w,h,layout in [(844,390,'landscape'),(1280,768,'desktop')]:
            page.set_viewport_size({'width':w,'height':h})
            expect(studio).to_have_attribute('data-layout',layout)
            if layout=='desktop':
                expect(page.locator('.stage-hint')).to_be_visible()
                expect(button('Dissection tools')).to_be_visible()
            button('Full screen').click()
            expect(studio).to_have_attribute('data-fullscreen','true')
            assert page.evaluate('document.fullscreenElement===null')
            expect(page.locator('.stage-hint')).to_be_hidden()
            button('Show camera views').click()
            expect(controls).to_be_visible()
            expect(button('Dissection tools')).to_have_count(0)
            expect(page.get_by_role('region',name='Labels and dissection')).to_have_count(0)
            page.keyboard.press('Escape')
            expect(controls).to_have_count(0)
            expect(button('Show camera views')).to_be_focused()
            expect(studio).to_have_attribute('data-fullscreen','true')
            page.keyboard.press('Escape')
            expect(studio).not_to_have_attribute('data-fullscreen','true')
            expect(button('Full screen')).to_be_focused()
            button('Full screen').click()
            button('Show camera views').click()
            button('Exit full screen').click()
            expect(controls).to_have_count(0)
            expect(button('Full screen')).to_be_focused()
        print(f'{theme}: long name, narrow phone, search and fallback fullscreen regressions passed.',flush=True)
    browser.close()
