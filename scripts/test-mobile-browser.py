from browser_profile import complete_onboarding
from gpu_idle import wait_for_gpu_idle
"""Production mobile layout, GPU resolution, touch, suspension and history."""
import os
import sys
from playwright.sync_api import expect, sync_playwright

origin=sys.argv[1].rstrip("/")
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chromium",executable_path=os.getenv("CHROMIUM_PATH"),
        ignore_default_args=["--disable-back-forward-cache"],
        args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    for dpr in (1,2,3):
        context=browser.new_context(viewport={"width":390,"height":844},device_scale_factor=dpr,
                                    has_touch=True,is_mobile=True,reduced_motion="reduce")
        context.add_init_script("document.modelContext={registerTool(t){window[t.name]=t}}")
        page=context.new_page()
        page.goto(origin+"/ATTRIBUTION.md")
        page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
        complete_onboarding(page)
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        print("Loaded DPR",dpr,flush=True)
        if dpr==2:
            # Base UI opens and closes the menu on animation frames; let the progressive load's
            # frames finish on the software GPU first (scripts/gpu_idle.py, HANDOFF.md H2).
            wait_for_gpu_idle(page)
            # Quick graphics control on the viewer: one shared preference, no renderer remount.
            canvas=page.locator(".scene canvas").element_handle()
            quick=page.locator(".quality-quick")
            expect(quick).to_have_accessible_name("Graphics: Auto")
            box=quick.bounding_box()
            assert box["width"]>=44 and box["height"]>=44,box
            credit=page.locator(".model-credit").bounding_box()
            assert box["x"]+box["width"]<=credit["x"],(box,credit)
            quick.click()
            menu=page.get_by_role("menu")
            expect(menu.get_by_role("menuitemradio",name="Auto")).to_have_attribute("aria-checked","true")
            menu.get_by_role("menuitemradio",name="Ultra").click()
            expect(menu).to_have_count(0)
            page.wait_for_function("atlasRendering().effectiveQuality==='Ultra'")
            wait_for_gpu_idle(page)  # Ultra re-renders at a larger drawing buffer.
            expect(quick).to_have_accessible_name("Graphics: Ultra")
            assert page.evaluate("c=>c.isConnected&&document.querySelector('.scene canvas')===c",canvas)
            quick.focus()
            page.keyboard.press("Enter")
            expect(page.get_by_role("menuitemradio",name="Auto")).to_be_focused()
            page.keyboard.press("ArrowDown")
            expect(page.get_by_role("menuitemradio",name="Low")).to_be_focused()
            page.keyboard.press("Escape")
            expect(page.get_by_role("menu")).to_have_count(0)
            expect(quick).to_be_focused()
            quick.click()
            page.get_by_role("menuitemradio",name="Auto").click()
            page.wait_for_function("atlasRendering().quality==='Auto'")
            page.locator(".model-credit").click()
            expect(page.get_by_text("A body, revealed.")).to_be_visible()
            expect(page.get_by_label("Graphics quality")).to_have_value("Auto")
            page.keyboard.press("Escape")
            print("Quick graphics control and compact credit passed",flush=True)
        button=lambda name:page.get_by_role("button",name=name,exact=True)
        def isolate_bladder():
            page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
            button("Isolate structure").click()
            page.locator(".detail-sheet").get_by_role("button",name="Close",exact=True).click()
            page.wait_for_function("atlasRendering().triangles<20000")
        # Benchmark full-body interaction separately; use a real resident organ
        # for the repeated input and viewport matrix on software renderers.
        isolate_bladder()
        for w,h in [(320,568),(360,800),(390,844),(412,915),(768,1024)]:
            for width,height in [(w,h),(h,w)]:
                page.set_viewport_size({"width":width,"height":height})
                page.wait_for_function("w=>document.documentElement.clientWidth===w",arg=width)
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                dock=page.locator(".bottom-dock").bounding_box()
                assert dock and dock["x"]>=-1 and dock["x"]+dock["width"]<=width+1,(width,height,dock)
        if dpr==1:
            page.set_viewport_size({"width":320,"height":568})
            button("Search anatomy").click()
            search=page.get_by_label("Search named anatomical structures")
            search.fill("urinary")
            expect(search).to_be_in_viewport()
            search.press("Escape")
            expect(search).to_have_count(0)
            button("Open system layers").click()
            button("Labels and dissection").click()
            page.get_by_label("Selected structure label").check()
            button("Close dissection").click()
            anchor=page.locator(".atlas-leader")
            expect(anchor).to_be_visible()
            # Panel changes animate the projection offset; tap the settled anchor.
            page.wait_for_function("atlasRendering().projection.settled")
            page.wait_for_timeout(100)
            x,y=anchor.evaluate("el=>[parseFloat(el.style.left),parseFloat(el.style.top)]")
            page.touchscreen.tap(x,y)
            expect(page.locator(".structure-title")).to_have_text("Urinary bladder",ignore_case=True)
            page.locator(".detail-sheet").get_by_role("button",name="Close",exact=True).press("Enter")
            button("Open system layers").click()
            button("Labels and dissection").click()
            page.get_by_label("Selected structure label").uncheck()
            button("Close dissection").click()
        page.set_viewport_size({"width":390,"height":844})
        cdp=context.new_cdp_session(page)
        cdp.send("Emulation.setSafeAreaInsetsOverride",{"insets":{"left":20,"right":16,"top":28,"bottom":20}})
        button("Study tools menu").click()
        menu=page.locator(".tools-menu").bounding_box()
        assert menu and menu["x"]>=20 and menu["x"]+menu["width"]<=375,menu
        button("About this atlas").click()
        selector=page.get_by_label("Graphics quality")
        expect(selector).to_have_value("Auto")
        for mode in ("Ultra","Balanced","Low"):
            selector.select_option(mode)
            page.wait_for_function("m=>atlasRendering().effectiveQuality===m",arg=mode)
            width=page.evaluate("atlasRendering().drawingBuffer[0]")
            assert width==int(390*min(dpr,{"Low":.75,"Balanced":max(1.5,dpr*2/3),"Ultra":3}[mode],{"Low":1024,"Balanced":2048,"Ultra":4096}[mode]/844)),(mode,width)
        # A6: the read-only Display details readout reports the live buffer, and a
        # rotation resizes the buffer at the same scale (no CSS stretching).
        selector.select_option("Balanced")
        page.wait_for_function("atlasRendering().effectiveQuality==='Balanced'")
        page.locator(".graphics-details summary").click()
        details=page.locator(".graphics-details dl")
        expect(details).to_contain_text("Drawing buffer")
        scale=min(dpr,max(1.5,dpr*2/3),2048/844)
        expect(details).to_contain_text(f"{int(390*scale)} × {int(844*scale)}")
        for width,height in [(844,390),(390,844),(844,390),(390,844)]:
            page.set_viewport_size({"width":width,"height":height})
            page.wait_for_function("([w,h])=>{const c=document.querySelector('.scene canvas');return c.width===w&&c.height===h&&Math.round(c.getBoundingClientRect().width)===" + str(width) + "}",arg=[int(width*scale),int(height*scale)],polling=200)
        page.locator(".graphics-details summary").click()
        selector.select_option("Low")
        page.wait_for_function("atlasRendering().effectiveQuality==='Low'")
        print("Preset and viewport matrix passed",dpr,flush=True)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        assert page.evaluate("atlasRendering().quality==='Low'")
        isolate_bladder()
        page.wait_for_timeout(300)
        before=page.evaluate("atlasRendering().callbacks")
        page.wait_for_timeout(300)
        assert page.evaluate("atlasRendering().callbacks") == before
        def touch(kind,points):
            cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[
                {"x":x,"y":y,"id":i} for i,(x,y) in enumerate(points)]})
        def gesture(start,end):
            touch("touchStart",start)
            for n in range(1,6):
                touch("touchMove",[(x+(u-x)*n/5,y+(v-y)*n/5) for (x,y),(u,v) in zip(start,end)])
            touch("touchEnd",[])
        camera=page.evaluate("atlasRendering().cameraPosition")
        gesture([(115,450)],[(210,440)])
        page.wait_for_function("p=>atlasRendering().cameraPosition.some((v,i)=>Math.abs(v-p[i])>.01)",arg=camera)
        distance="()=>{const s=atlasRendering();return Math.hypot(...s.cameraPosition.map((v,i)=>v-s.cameraTarget[i]))}"
        old=page.evaluate(distance)
        assert page.evaluate("()=>[[120,420],[210,420]].every(([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS')"), "Pinch must start on the canvas"
        gesture([(120,420),(210,420)],[(85,420),(245,420)])
        try:
            page.wait_for_function("old=>{const s=atlasRendering();return Math.abs(Math.hypot(...s.cameraPosition.map((v,i)=>v-s.cameraTarget[i]))-old)>.01}",arg=old)
        except Exception:
            print("Pinch failure",{"before":old,"after":page.evaluate(distance),"scene":page.evaluate("atlasRendering()")},flush=True)
            raise
        target=page.evaluate("atlasRendering().cameraTarget")
        gesture([(110,435),(190,435)],[(140,450),(220,450)])
        page.wait_for_function("p=>atlasRendering().cameraTarget.some((v,i)=>Math.abs(v-p[i])>.001)",arg=target)
        touch("touchStart",[(150,425)])
        touch("touchCancel",[])
        expect(page.locator(".detail-sheet")).to_have_count(0)
        print("Three gestures and cancellation passed",dpr,flush=True)
        if dpr==2:
            canvas=page.locator("canvas").element_handle()
            canvas.evaluate("""c=>{const ext=c.getContext('webgl2').getExtension('WEBGL_lose_context');
                c.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),100),{once:true});ext.loseContext()}""")
            page.wait_for_function("c=>!c.isConnected",arg=canvas)
            page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
            assert page.evaluate("atlasRendering().effectiveQuality==='Low'")
        # Test persisted lifecycle independently of browser eligibility decisions.
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))")
        before=page.evaluate("atlasRendering().callbacks")
        page.set_viewport_size({"width":360,"height":800})
        page.wait_for_timeout(250)
        assert page.evaluate("atlasRendering().callbacks")==before
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
        page.wait_for_function("n=>atlasRendering().callbacks>n",arg=before)
        page.evaluate("""()=>{window.savedCanvas=document.querySelector('canvas');
            addEventListener('pagehide',e=>sessionStorage.setItem('mobile-persisted',String(e.persisted)),{once:true})}""")
        page.go_back(wait_until="commit")
        expect(page.locator("body")).to_contain_text("Anatomy data attribution")
        page.go_forward(wait_until="commit")
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        persisted=page.evaluate("sessionStorage.getItem('mobile-persisted')==='true'")
        assert page.evaluate("window.savedCanvas===document.querySelector('canvas')")==persisted
        print("DPR",dpr,"layout, touch and quality passed; BFCache canvas retained:",
              page.evaluate("window.savedCanvas===document.querySelector('canvas')"),flush=True)
        context.close()
    browser.close()
