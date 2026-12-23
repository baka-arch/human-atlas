from browser_profile import complete_onboarding
"""Production resident picking, recovery, submission and context lifecycle regression."""
import os
import sys
from collections import Counter
from playwright.sync_api import expect, sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":900}, service_workers="block", reduced_motion="reduce")
    page.add_init_script("window.tools=new Map();document.modelContext={registerTool:t=>tools.set(t.name,t)}")
    requests = Counter()
    held = []

    def chunk(route):
        filename = route.request.url.split("/")[-1]
        requests[filename] += 1
        if filename == "body-14.bin.gz" and requests[filename] == 1:
            held.append(route)
        else:
            route.continue_()

    page.route("**/body-*.bin.gz",chunk)
    page.goto(sys.argv[1]+"/?atlasDiagnostics",wait_until="domcontentloaded")
    complete_onboarding(page)
    page.wait_for_function("window.atlasRendering?.().chunks.filter(s=>s==='resident').length===14",timeout=90000)
    def inspect(concept):
        page.evaluate("id=>tools.get('inspect_anatomical_structure').execute({id})",concept)
    sheet = page.locator(".detail-sheet")
    page.get_by_role("button",name="Search anatomy",exact=True).click()
    page.get_by_role("combobox").fill("FMA15900")
    page.get_by_role("option").first.click()
    expect(sheet).to_contain_text("FMA15900")
    sheet.get_by_role("button",name="Isolate structure",exact=True).click()
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    page.mouse.click(678,420)
    expect(sheet.get_by_role("button",name="Isolate structure",exact=True)).to_be_visible()
    page.get_by_label("Assemble and reset").click()
    inspect("FMA3932")
    expect(sheet.get_by_role("status")).to_contain_text("selected pieces loaded")
    held.pop().abort()
    retry = page.get_by_role("button",name="Retry chunk 15")
    retry.click()
    page.wait_for_function("atlasRendering().complete!==null",timeout=90000)
    expect(sheet.locator(".structure-title")).to_have_text("brachiocephalic artery",ignore_case=True)
    expect(sheet.get_by_role("status")).to_have_count(0)
    assert len(requests)==15 and sum(requests.values())==16, requests
    slider=page.get_by_role("slider",name="Explode anatomy")
    output=page.locator(".explode-label output")
    page.evaluate("""() => {
      window.sliderEvents=[];
      for(const type of ['focusin','keydown','input','pointerdown','pointerup','click']){
        document.addEventListener(type,e=>{
          sliderEvents.push([type,e.key,e.target.tagName,e.target.getAttribute('aria-label'),e.target.value]);
          if(sliderEvents.length>30)sliderEvents.shift();
        },true);
      }
    }""")
    try:
        page.get_by_label("Assemble and reset").click()
        # Complete inspector teardown before transferring keyboard focus.
        expect(sheet).to_have_count(0)
        slider.focus()
        expect(slider).to_be_focused()
        for key,value in [('ArrowRight',1),('ArrowLeft',0),('End',100)]:
            page.keyboard.press(key)
            expect(output).to_have_text(f"{value}%")
            expect(slider).to_have_value(str(value))
        page.wait_for_function("atlasRendering().maxVisibleOffset > 0.3",timeout=30000)
        page.keyboard.press("Home")
        expect(output).to_have_text("0%")
        page.wait_for_function("atlasRendering().maxVisibleOffset < 0.001",timeout=30000)
        track=page.locator('[data-slot="slider-track"]')
        box=track.bounding_box()
        track.click(position={"x":box["width"]*.5,"y":box["height"]*.5})
        assert 40 <= int(slider.input_value()) <= 60
        expect(output).to_have_text(slider.input_value()+"%")
        page.wait_for_function("atlasRendering().maxVisibleOffset > 0.2",timeout=30000)
        expect(page.locator("canvas")).to_be_visible()
        page.get_by_label("Assemble and reset").click()
        expect(output).to_have_text("0%")
        page.wait_for_function("atlasRendering().maxVisibleOffset < 0.001",timeout=30000)
    except Exception:
        print(page.evaluate("""()=>({focus:document.activeElement.outerHTML.slice(0,500),
          output:document.querySelector('.explode-label output').textContent,
          events:sliderEvents,scene:atlasRendering(),
          dialogs:[...document.querySelectorAll('.detail-sheet')].map(e=>({
            attributes:[...e.attributes].map(a=>[a.name,a.value]),text:e.textContent.slice(0,250),
            style:{display:getComputedStyle(e).display,opacity:getComputedStyle(e).opacity},
            animations:e.getAnimations().map(a=>({state:a.playState,time:a.currentTime}))})),
          documentState:{visibility:document.visibilityState,ready:document.readyState}})"""),flush=True)
        raise
    before=page.evaluate("atlasRendering().triangles")
    page.get_by_text("Hide all",exact=True).click()
    page.wait_for_function("atlasRendering().triangles<2000")
    assert before>2000
    for _ in range(2):
        canvas=page.locator("canvas").element_handle()
        canvas.evaluate("""c=>{const ext=c.getContext('webgl2').getExtension('WEBGL_lose_context');
          ext.loseContext();setTimeout(()=>ext.restoreContext(),150)}""")
        page.wait_for_function("c=>!c.isConnected",arg=canvas,timeout=30000)
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=90000)
        expect(page.locator("canvas")).to_have_count(1)
    print("Partial resident pick/reset, compound recovery, hidden submissions and two context remounts passed.")
    page.close()

    # A dropped connection fails every chunk: one bounded message, one retry, three downloads at a time.
    page = browser.new_page(viewport={"width":360,"height":740}, service_workers="block", reduced_motion="reduce")
    offline, pending, attempts = [True], [], Counter()

    def flaky(route):
        attempts[route.request.url.split("/")[-1]] += 1
        route.abort() if offline[0] else pending.append(route)

    page.route("**/body-*.bin.gz",flaky)
    page.goto(sys.argv[1]+"/?atlasDiagnostics",wait_until="domcontentloaded")
    complete_onboarding(page)
    loading = page.locator(".loading")
    expect(loading).to_contain_text("Some anatomy did not load",timeout=30000)
    expect(loading.get_by_role("button")).to_have_count(1)
    for width,height in [(360,740),(844,390),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        box=loading.bounding_box()
        assert box["x"]>=0 and box["x"]+box["width"]<=width and box["height"]<=height/2,(width,height,box)
    offline[0]=False
    loading.get_by_role("button",name="Retry missing anatomy").click()
    done=0
    while done<15:
        page.wait_for_timeout(50)
        assert len(pending)<=3,f"{len(pending)} chunks requested at once"
        while pending:
            pending.pop(0).continue_()
            done+=1
    page.wait_for_function("atlasRendering().complete!==null",timeout=90000)
    expect(loading).to_have_count(0)
    assert len(attempts)==15 and set(attempts.values())=={2},attempts
    print("Whole-model load failure and bounded retry passed.")
    browser.close()
