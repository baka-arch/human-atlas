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
        page=context.new_page()
        page.goto(origin+"/ATTRIBUTION.md")
        page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        button=lambda name:page.get_by_role("button",name=name,exact=True)
        for w,h in [(320,568),(360,800),(390,844),(412,915),(768,1024)]:
            for width,height in [(w,h),(h,w)]:
                page.set_viewport_size({"width":width,"height":height})
                page.wait_for_function("w=>document.documentElement.clientWidth===w",arg=width)
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                dock=page.locator(".bottom-dock").bounding_box()
                assert dock and dock["x"]>=-1 and dock["x"]+dock["width"]<=width+1,(width,height,dock)
        page.set_viewport_size({"width":390,"height":844})
        button("Study tools menu").click()
        button("About this atlas").click()
        selector=page.get_by_label("Graphics quality")
        expect(selector).to_have_value("Auto")
        for mode in ("Ultra","Balanced","Low"):
            selector.select_option(mode)
            page.wait_for_function("m=>atlasRendering().effectiveQuality===m",arg=mode)
            width=page.evaluate("atlasRendering().drawingBuffer[0]")
            assert width==int(390*min(dpr,{"Low":.75,"Balanced":1.5,"Ultra":3}[mode])),(mode,width)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        assert page.evaluate("atlasRendering().quality==='Low'")
        page.wait_for_timeout(300)
        before=page.evaluate("atlasRendering().callbacks")
        page.wait_for_timeout(300)
        assert page.evaluate("atlasRendering().callbacks") == before
        cdp=context.new_cdp_session(page)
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
        gesture([(120,420),(210,420)],[(85,420),(245,420)])
        assert abs(page.evaluate(distance)-old)>.01
        target=page.evaluate("atlasRendering().cameraTarget")
        gesture([(110,435),(190,435)],[(140,450),(220,450)])
        page.wait_for_function("p=>atlasRendering().cameraTarget.some((v,i)=>Math.abs(v-p[i])>.001)",arg=target)
        touch("touchStart",[(150,425)])
        touch("touchCancel",[])
        expect(page.locator(".detail-sheet")).to_have_count(0)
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
        page.evaluate("window.savedCanvas=document.querySelector('canvas')")
        page.go_back(wait_until="commit")
        expect(page.locator("body")).to_contain_text("Anatomy data attribution")
        page.go_forward(wait_until="commit")
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
        print("DPR",dpr,"layout, touch and quality passed; BFCache canvas retained:",
              page.evaluate("window.savedCanvas===document.querySelector('canvas')"),flush=True)
        context.close()
    browser.close()
