from browser_profile import complete_onboarding, profile_key
"""Keyboard, focus, persisted data, audio lifecycle and native Back on the production UI."""
from collections import deque
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1].rstrip("/")

class Navigation:
    def __init__(self, page, browser):
        self.page = page
        self.cdp = page.context.new_cdp_session(page)
        self.pending = {}
        self.events = deque(maxlen=60)
        self.loader = None
        def committed(event):
            if "parentId" not in event["frame"]:
                self.loader = event["frame"]["loaderId"]
                self.events.append(("commit", self.loader, event["frame"]["url"]))
        self.cdp.on("Page.frameNavigated", committed)
        self.cdp.send("Page.enable")
        self.cdp.on("Network.requestWillBeSent", lambda e: self.pending.update(
            {e["requestId"]: (e["loaderId"], e["request"]["url"])}))
        for name in ("loadingFinished", "loadingFailed"):
            self.cdp.on("Network."+name, lambda e: self.pending.pop(e["requestId"], None))
        self.cdp.send("Network.enable")
        for event in ("close", "crash"):
            page.on(event, lambda *_, name=event: self.events.append((name,)))
        browser.on("disconnected", lambda *_: self.events.append(("browser disconnected",)))
        self.cdp.on("Inspector.detached", lambda e: self.events.append(("detached",e)))
        page.on("download",lambda download:self.events.append(("download",download.url,download.suggested_filename)))
        page.on("console",lambda msg:self.events.append((msg.text,)) if msg.text.startswith("atlas departure") else None)
        page.on("response",lambda r:self.events.append(("document", r.url, r.status,
            r.headers.get("content-type"), r.from_service_worker)) if r.request.is_navigation_request() else None)
        page.add_init_script("""addEventListener('pagehide', e=>{
            window.departureStarted=performance.now();
            console.info('atlas departure start persisted='+e.persisted);
        },{capture:true})""")

    def enter(self, origin, install=False):
        self.referrer = origin + "/ATTRIBUTION.md"
        response = self.page.goto(self.referrer)
        self.source = (Path(__file__).resolve().parents[1] / "public" / "ATTRIBUTION.md").read_bytes()
        assert response and response.ok
        assert self.page.request.get(self.referrer).body() == self.source
        self.check_document()
        history = self.cdp.send("Page.getNavigationHistory")
        self.entry = history["entries"][history["currentIndex"]]["id"]
        if install:
            self.page.evaluate("navigator.serviceWorker.register('/sw.js')")
            self.page.wait_for_function("navigator.serviceWorker.controller?.state==='activated'")

    def check_document(self):
        # SimpleHTTPRequestHandler can omit the charset. A restored history entry
        # may use the original decoder, while the worker explicitly serves UTF-8.
        charset = self.page.evaluate("document.characterSet")
        expected = self.source.decode(charset)
        expect(self.page.locator("body")).to_have_text(expected,use_inner_text=True,timeout=30000)

    def back(self, partial_load=False):
        page, cdp = self.page, self.cdp
        referrer, entry = self.referrer, self.entry
        ready = ("s.complete===null && s.chunks.filter(c=>c==='resident').length===s.chunks.length-1"
                 if partial_load else "s.complete!==null && s.chunks.every(c=>c==='resident') && !document.querySelector('.loading')")
        try:
            page.wait_for_function("()=>{const s=window.atlasRendering?.();return "
                "navigator.serviceWorker.controller?.state==='activated' && s && ("+ready+")}", timeout=90000)
            print("Before Back:", page.evaluate("atlasRendering().chunks"),
                  "viewer loader", self.loader, "unsettled requests", dict(self.pending), flush=True)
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
              window.addEventListener('pagehide',e=>{
                const departure={
                  ...released,persisted:e.persisted,canvas:canvas.isConnected,
                  lost:gl.isContextLost(),ms:performance.now()-window.departureStarted,
                  label:!!document.querySelector('.atlas-label,.atlas-leader')
                };
                console.info('atlas departure end '+JSON.stringify(departure));
                sessionStorage.setItem('departure',JSON.stringify(departure));
              },{once:true});
            }""")
            page.go_back(wait_until="commit")
            expect(page).to_have_url(referrer)
            self.check_document()
            history=cdp.send("Page.getNavigationHistory")
            assert history["entries"][history["currentIndex"]]["id"]==entry, history
            departure=page.evaluate("JSON.parse(sessionStorage.getItem('departure'))")
            if departure["persisted"]:
                assert departure["canvas"] and not departure["lost"], departure
            else:
                assert not departure["canvas"] and not departure["label"],departure
                assert departure["buffers"] and departure["frames"],departure
                assert {"pointerup","webglcontextrestored"} <= set(departure["events"]),departure
            print("Native Back verified original history entry and attribution contents.",departure,flush=True)
        except Exception:
            print("Back failure", page.url, "events", list(self.events), "last committed loader",
                  self.loader, "unsettled requests by loader", self.pending, flush=True)
            for name, read in [
                ("history",lambda:cdp.send("Page.getNavigationHistory")),
                ("document",lambda:page.locator("html").evaluate("""async()=>({
                    url:location.href,ready:document.readyState,geometry:window.atlasRendering?.()?.chunks,
                    controller:navigator.serviceWorker.controller?.state,
                    caches:await Promise.race([caches.keys(),new Promise(r=>setTimeout(()=>r('timeout'),1000))])
                })""",timeout=3000))]:
                try:
                    print(name, read(), flush=True)
                except Exception as error:
                    print(name, error, flush=True)
            raise


def partial_departure(browser):
    # Hold the origin response behind the real release worker, on a fresh origin.
    requested, release = Event(), Event()
    class HeldChunk(SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.endswith("/body-14.bin.gz"):
                requested.set()
                if not release.wait(120):
                    self.send_error(503)
                    return
            super().do_GET()

        def log_message(self, *args):
            pass

    directory = Path(__file__).resolve().parents[1] / "dist"
    with ThreadingHTTPServer(("127.0.0.1",0),partial(HeldChunk,directory=str(directory))) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        context = browser.new_context()
        try:
            page = context.new_page()
            test = Navigation(page,browser)
            origin = f"http://127.0.0.1:{server.server_port}"
            test.enter(origin,install=True)
            page.evaluate("localStorage.setItem('atlas-quality','Low')")
            page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
            complete_onboarding(page)
            page.wait_for_function("window.atlasRendering?.().firstVisible!=null",timeout=90000)
            assert requested.wait(30), "Final geometry request did not reach the origin"
            assert page.evaluate("atlasRendering().effectiveQuality==='Low'")
            test.back(partial_load=True)
        finally:
            release.set()
            context.close()
            server.shutdown()


with sync_playwright() as playwright:
    # Exercise browser history with the full Chromium browser, also in headless CI.
    # Playwright's default headless shell uses a separate embedding.
    browser = playwright.chromium.launch(channel="chromium", executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(reduced_motion="reduce", color_scheme="light")
    # Record the generated-ambience AudioContext lifecycle and any media element use.
    page.add_init_script("""
      window.audioEvents = [];
      for (const method of ['play','pause','load']) {
        HTMLMediaElement.prototype[method] = function() {
          window.audioEvents.push(['media-'+method,this.getAttribute('src')]);
          if(method==='play')return Promise.resolve();
        };
      }
      const RealContext = window.AudioContext;
      let contexts = 0;
      window.AudioContext = class extends RealContext {
        constructor(...args) { super(...args); this.serial = ++contexts; window.lastAudioContext = this; window.audioEvents.push(['create',this.serial]); }
        resume() { window.audioEvents.push(['resume',this.serial]); return super.resume(); }
        close() { window.audioEvents.push(['close',this.serial]); return super.close(); }
      };
    """)
    navigation = Navigation(page,browser)
    navigation.enter(origin)
    page.evaluate("localStorage.setItem('bhms-exam-favorites', '{}')")
    page.goto(origin+"/?atlasDiagnostics", wait_until="domcontentloaded")
    complete_onboarding(page)
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    button("Exam favorites").click()
    expect(page.get_by_text("Nothing starred yet", exact=False)).to_be_visible()
    page.keyboard.press("Escape")
    expect(button("Exam favorites")).to_be_focused()
    record = {"organ":"Ear","key":"Ear::"}
    saved = json.dumps([None, {"key": "bad"}, record, record])
    page.evaluate("([key,v])=>localStorage.setItem(key,v)",[profile_key(page,"bhms-exam-favorites"),saved])
    page.reload(wait_until="domcontentloaded")
    button("Exam favorites").click()
    expect(page.locator(".fav-row")).to_have_count(1)
    button("Close exam favorites").press("Enter")
    expect(button("Exam favorites")).to_be_focused()

    def check_contrast(selector):
        failures, count = page.evaluate("""selector => {
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.canvas.width = ctx.canvas.height = 1;
          const rgba = color => {
            ctx.clearRect(0,0,1,1);
            ctx.fillStyle = color;
            ctx.fillRect(0,0,1,1);
            return [...ctx.getImageData(0,0,1,1).data];
          };
          const blend = (under, over) => under.map((value, i) =>
            value * (1-over[3]/255) + over[i] * over[3]/255);
          const luminance = rgb => rgb.reduce((total,channel,i) => {
            const s = channel/255;
            return total + [0.2126,0.7152,0.0722][i] * (s<=0.04045 ? s/12.92 : ((s+0.055)/1.055)**2.4);
          },0);
          const failures = [];
          let count = 0;
          for (const element of document.querySelectorAll(selector)) {
            const style = getComputedStyle(element);
            if (!element.getClientRects().length || style.visibility!=='visible' ||
                element.closest(':disabled,[aria-disabled="true"]')) continue;
            const chain = [];
            for(let node = element; node; node = node.parentElement) chain.unshift(node);
            const background = chain.reduce((bg,node) =>
              blend(bg,rgba(getComputedStyle(node).backgroundColor)), [255,255,255]);
            const isThumb = element.matches('[data-slot=switch-thumb]');
            const track = isThumb ? chain.slice(0,-1).reduce((bg,node) =>
              blend(bg,rgba(getComputedStyle(node).backgroundColor)), [255,255,255]) : background;
            const foreground = isThumb ? background : blend(background,rgba(style.color));
            const light = [luminance(track),luminance(foreground)];
            const ratio = (Math.max(...light)+0.05)/(Math.min(...light)+0.05);
            const size = parseFloat(style.fontSize);
            const minimum = isThumb || size>=24 || (size>=18.67 && Number(style.fontWeight)>=700) ? 3 : 4.5;
            if(ratio<minimum) failures.push({text:element.textContent.trim().slice(0,80),ratio,minimum});
            count++;
          }
          return [failures,count];
        }""", selector)
        assert count and not failures, (selector,failures,count)
        return count

    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=90000)
    for theme in ("day","night"):
        if theme == "night":
            page.set_viewport_size({"width":1440,"height":900})
            button("Switch to night-study theme").click()
        # Browser and PWA chrome follow the theme (UI-UX-AUDIT P1-6).
        expect(page.locator('meta[name="theme-color"]')).to_have_attribute("content","#0e1317" if theme=="night" else "#f6f7f8")
        for width,height in [(1440,900),(390,844),(844,390)]:
            page.set_viewport_size({"width":width,"height":height})
            menu = button("Study tools menu")
            mobile_menu = menu.is_visible()
            if mobile_menu:
                expect(menu).to_be_visible()
                menu.press("Enter")
                expect(button("About this atlas")).to_be_visible()
                menu.press("Escape")
                expect(menu).to_be_focused()
            else:
                expect(button("Clinical")).to_be_visible()
            chrome_count = check_contrast(".identity h1,.layer-presets button,.system-row [data-slot=switch-thumb],.explode-label,.explode-label output,.tools-menu button,.model-credit span,.shell-nav button span")
            opener = button("Clinical")
            opener.press("Space")
            first = page.locator(".disease-group button").first
            first.press("Enter")
            row = page.locator(".clinical-disclosure").first
            trigger = row.locator('[data-slot="accordion-trigger"]')
            favorite = row.get_by_role("button", name="Favorite ", exact=False)
            expect(trigger).to_have_attribute("aria-expanded","true")
            detail_count = check_contrast(".structure-title,.detail-tab-list [role=tab],.clinical-intro p,.clinical-summary,.historical-notice,.modern-notice,.summary-source-list a,.detail-actions button")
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
            expect(page.locator(".detail-sheet[data-open]")).to_have_count(0)
            try:
                expect(page.locator(".detail-sheet")).to_have_count(0,timeout=30000)
            except AssertionError:
                print(page.evaluate("""()=>({focus:document.activeElement.outerHTML.slice(0,200),
                    sheet:document.querySelector('.detail-sheet')?.outerHTML.slice(0,1600),
                    visibility:document.visibilityState,
                    animations:document.querySelector('.detail-sheet')?.getAnimations().map(a=>a.playState)
                })"""),flush=True)
                raise
            expect(opener).to_be_focused()
            print(f"{theme} {width}x{height} keyboard and focus passed; {chrome_count+detail_count} visible text and switch targets met AA", flush=True)

    page.set_viewport_size({"width":1440,"height":900})
    button("Ambient study sound").click()
    button("Soft rain").click()
    button("Library").click()
    expect(button("Library")).to_have_attribute("aria-pressed","true")
    page.wait_for_function("window.lastAudioContext && window.lastAudioContext.state !== 'suspended'")
    assert page.evaluate("lastAudioContext.state") == "running", page.evaluate("lastAudioContext.state")
    expect(page.get_by_text("audio unavailable")).to_have_count(0)
    button("Library").click()
    expect(button("Library")).to_have_attribute("aria-pressed","false")
    page.wait_for_function("window.lastAudioContext.state === 'closed'")
    events = page.evaluate("audioEvents")
    assert events == [["create",1],["resume",1],["close",1],["create",2],["resume",2],["close",2]], events
    button("Hide ambience widget").click()
    expect(button("Ambient study sound")).to_be_focused()
    navigation.back()
    page.context.close()
    partial_departure(browser)
    print("Storage recovery, generated ambience lifecycle and browser Back passed")
    browser.close()
