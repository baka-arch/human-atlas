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
    page.wait_for_function("window.atlasRendering?.().chunks.filter(s=>s==='resident').length===14",timeout=90000)
    def inspect(concept):
        page.evaluate("id=>tools.get('inspect_anatomical_structure').execute({id})",concept)
    sheet = page.locator(".detail-sheet")
    page.get_by_role("button",name="Search anatomy",exact=True).click()
    page.get_by_role("combobox").fill("FMA15900")
    page.get_by_role("option").first.click()
    expect(sheet).to_contain_text("FMA15900")
    sheet.get_by_text("Isolate structure").click()
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    page.mouse.click(678,420)
    expect(sheet.get_by_text("Isolate structure")).to_be_visible()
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
    page.get_by_label("Assemble and reset").click()
    slider=page.get_by_role("slider",name="Explode anatomy")
    slider.press("End")
    expect(page.locator(".explode-label output")).to_have_text("100%")
    page.wait_for_selector("canvas",state="visible")
    page.get_by_label("Assemble and reset").click()
    expect(page.locator(".explode-label output")).to_have_text("0%")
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
    browser.close()
