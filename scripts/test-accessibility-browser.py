"""Keyboard, focus, persisted data, audio lifecycle and native Back on the production UI."""
from collections import deque
import json
import os
import sys
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1].rstrip("/")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(reduced_motion="reduce", color_scheme="light")
    # Preserve real Audio elements and React lifecycles without contacting radio stations.
    page.add_init_script("""
      window.audioEvents = [];
      for (const method of ['play','pause','load']) {
        HTMLMediaElement.prototype[method] = function() {
          window.audioEvents.push([method,this.getAttribute('src')]);
          if(method==='play')return Promise.resolve();
        };
      }
    """)
    navigation = deque(maxlen=30)
    pending = set()
    page.on("request", lambda r:pending.add(r))
    page.on("requestfinished", lambda r:pending.discard(r))
    def failed(request):
        pending.discard(request)
        navigation.append(("failed",request.url,request.failure))
    page.on("requestfailed", failed)
    page.on("framenavigated",lambda f:navigation.append(("frame",f.url)))
    page.on("domcontentloaded",lambda:navigation.append(("domcontentloaded",page.url)))
    page.on("response",lambda r:navigation.append(("document",r.url,r.status,
        r.headers.get("content-type"),r.from_service_worker)) if r.request.is_navigation_request() else None)
    cdp=page.context.new_cdp_session(page)
    referrer=origin + "/ATTRIBUTION.md"
    page.goto(referrer)
    reference=page.locator("body").inner_text()
    assert "BodyParts3D" in reference and "Anatomy data attribution" in reference
    history=cdp.send("Page.getNavigationHistory")
    entry=history["entries"][history["currentIndex"]]["id"]
    page.evaluate("localStorage.setItem('bhms-exam-favorites', '{}')")
    page.goto(origin, wait_until="domcontentloaded")
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    button("Exam favorites").click()
    expect(page.get_by_text("Nothing starred yet", exact=False)).to_be_visible()
    page.keyboard.press("Escape")
    expect(button("Exam favorites")).to_be_focused()
    record = {"organ":"Ear","key":"Ear::"}
    saved = json.dumps([None, {"key": "bad"}, record, record])
    page.evaluate("v=>localStorage.setItem('bhms-exam-favorites',v)", saved)
    page.reload(wait_until="domcontentloaded")
    button("Exam favorites").click()
    expect(page.locator(".fav-row")).to_have_count(1)
    button("Close exam favorites").press("Enter")
    expect(button("Exam favorites")).to_be_focused()

    for theme in ("day","night"):
        if theme == "night":
            button("Switch to night-study theme").click()
        for width,height in [(1440,900),(390,844),(844,390)]:
            page.set_viewport_size({"width":width,"height":height})
            menu = button("Study tools menu")
            mobile_menu = menu.is_visible()
            if mobile_menu:
                menu.press("Enter")
            opener = button("Browse diseases")
            opener.press("Space")
            first = page.locator(".disease-group button").first
            first.press("Enter")
            row = page.locator(".clinical-disclosure").first
            trigger = row.locator('[data-slot="accordion-trigger"]')
            favorite = row.get_by_role("button", name="Favorite ", exact=False)
            expect(trigger).to_have_attribute("aria-expanded","true")
            expect(trigger.locator("button")).to_have_count(0)
            trigger.press("Space")
            expect(trigger).to_have_attribute("aria-expanded","false")
            page.keyboard.press("Tab")
            expect(favorite).to_be_focused()
            favorite.press("Enter")
            expect(favorite).to_have_attribute("aria-pressed","true")
            expect(trigger).to_have_attribute("aria-expanded","false")
            favorite.press("Space")
            expect(favorite).to_have_attribute("aria-pressed","false")
            page.keyboard.press("Shift+Tab")
            expect(trigger).to_be_focused()
            trigger.press("Enter")
            expect(trigger).to_have_attribute("aria-expanded","true")
            page.keyboard.press("Escape")
            expect(menu if mobile_menu else opener).to_be_focused()
            print(f"{theme} {width}x{height} keyboard controls and focus passed", flush=True)

    page.set_viewport_size({"width":1440,"height":900})
    button("Ambient study sound").click()
    button("Soft rain").click()
    button("Library").click()
    events = page.evaluate("audioEvents")
    assert [event[0] for event in events] == ["play","pause","load","play"], events
    assert events[0][1] == events[1][1] and "somafm.com" in events[-1][1], events
    button("Hide ambience widget").click()
    expect(button("Ambient study sound")).to_be_focused()
    try:
        page.wait_for_function("navigator.serviceWorker.controller?.state==='activated' && "
                               "document.querySelector('canvas') && !document.querySelector('.loading')",timeout=90000)
        history=cdp.send("Page.getNavigationHistory")
        assert history["entries"][history["currentIndex"]-1]["id"]==entry, history
        # Observe actual cleanup during departure. The production pagehide handler runs first.
        page.evaluate("""() => {
          const canvas=document.querySelector('canvas');
          const released={buffers:0,frames:0,events:[]};
          const gl=canvas.getContext('webgl2');
          const del=gl.deleteBuffer.bind(gl),cancel=window.cancelAnimationFrame;
          const remove=canvas.removeEventListener.bind(canvas);
          gl.deleteBuffer=b=>{released.buffers++;del(b)};
          window.cancelAnimationFrame=id=>{released.frames++;cancel.call(window,id)};
          canvas.removeEventListener=(type,...rest)=>{released.events.push(type);remove(type,...rest)};
          window.addEventListener('pagehide',e=>sessionStorage.setItem('departure',JSON.stringify({
            ...released,persisted:e.persisted,canvas:canvas.isConnected,
            label:!!document.querySelector('.atlas-label,.atlas-leader')
          })),{once:true});
        }""")
        page.go_back(wait_until="commit")
        expect(page).to_have_url(referrer)
        expect(page.locator("body")).to_have_text(reference,use_inner_text=True,timeout=30000)
        history=cdp.send("Page.getNavigationHistory")
        assert history["entries"][history["currentIndex"]]["id"]==entry, history
        departure=page.evaluate("JSON.parse(sessionStorage.getItem('departure'))")
        if not departure["persisted"]:
            assert not departure["canvas"] and not departure["label"],departure
            assert departure["buffers"] and departure["frames"],departure
            assert {"pointerup","webglcontextrestored"} <= set(departure["events"]),departure
        print("Native Back verified original history entry and attribution contents.",departure,flush=True)
    except Exception:
        print("Back failure:",page.url,"events:",list(navigation),"pending:",
              [(r.method,r.url) for r in pending],flush=True)
        try:
            print("History:",cdp.send("Page.getNavigationHistory"),flush=True)
            print("Document:",page.locator("html").evaluate("""async()=>({
              state:document.readyState,type:document.contentType,viewer:!!document.querySelector('canvas'),
              controller:navigator.serviceWorker.controller?.state,worker:navigator.serviceWorker.controller?.scriptURL,
              caches:await Promise.race([caches.keys(),new Promise(r=>setTimeout(()=>r('timeout'),1500))])
            })""",timeout=4000),flush=True)
        except Exception as diagnostic_error:
            print("Document diagnostics unavailable:",diagnostic_error,flush=True)
        raise
    print("Storage recovery, stream replacement and browser Back passed")
    browser.close()
