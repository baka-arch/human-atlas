from browser_profile import complete_onboarding
"""Exercise labels, removal history and clipped rendering on the production renderer."""
import base64
import os
import sys
from statistics import median
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":900}, service_workers="block", reduced_motion="reduce")
    page.add_init_script("document.modelContext={registerTool(t){window[t.name]=t}}")
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.on("console",lambda msg:errors.append(msg.text) if "Shader Error" in msg.text else None)
    button=lambda name:page.get_by_role("button",name=name,exact=True)
    label=page.locator(".atlas-label")
    panel=page.get_by_role("region",name="Labels and dissection")
    canvas=page.locator("canvas")
    def tools():
        if not button("Labels and dissection").is_visible():
            button("Open system layers").click()
        button("Labels and dissection").click()
        expect(panel).to_be_visible()
    def close():
        button("Close dissection").click()
    def inspect(id):
        page.evaluate("id=>inspect_anatomical_structure.execute({id})",id)
    def ready():
        page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=90000)
    def frames():
        page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    def drawn(orientation,position,reverse=False):
        # Labels resolve in the draw that applies the plane. SwiftShader can spend several
        # seconds compiling clipped programs, so wait for that draw rather than a wall clock.
        page.wait_for_function("""([orientation,position,reverse])=>{
            const s=window.atlasRendering?.().drawnSection;
            return !!s && s.enabled && s.orientation===orientation && s.position===position && s.reverse===reverse;
        }""",arg=[orientation,position,reverse],timeout=60000)
    try:
        delayed=[]
        page.route("**/body-14.bin.gz",lambda route:delayed.append(route))
        page.goto(sys.argv[1]+"/?atlasDiagnostics",wait_until="domcontentloaded")
        complete_onboarding(page)
        page.wait_for_function("window.atlasRendering?.().chunks.filter(s=>s==='resident').length===14",timeout=90000)
        def system_switches():
            return page.locator('.system-row [role="switch"]').evaluate_all("els=>els.map(e=>e.getAttribute('aria-checked'))")
        systems=system_switches()
        tools()
        toggle=page.get_by_label("Selected structure label")
        expect(toggle).not_to_be_checked()
        toggle.check()
        close()
        inspect("FMA3932")
        expect(page.locator(".detail-sheet")).to_contain_text("selected pieces loaded")
        button("Isolate structure").click()
        expect(label).to_be_visible(timeout=15000)
        expect(label).to_have_attribute("data-concept","FMA3932")
        tools()
        button("Remove selected pieces").click()
        expect(label).to_be_hidden()
        delayed.pop().continue_()
        page.unroute("**/body-14.bin.gz")
        ready()
        close()
        inspect("FMA3932")
        expect(page.locator(".detail-sheet")).to_contain_text("removed by dissection")
        expect(button("Isolate structure")).to_be_disabled()
        inspect("FMA15900")
        tools()
        button("Remove selected pieces").click()
        button("Undo").click()
        button("Redo").click()
        panel.locator("summary").click()
        restore=panel.get_by_role("button",name="Restore Urinary bladder",exact=False)
        restore.click()
        remaining=page.evaluate("atlasRendering().removed")
        assert remaining>1
        old=canvas.element_handle()
        old.evaluate("""c=>{const e=c.getContext('webgl2').getExtension('WEBGL_lose_context');
        c.addEventListener('webglcontextlost',()=>setTimeout(()=>e.restoreContext(),100),{once:true});e.loseContext()}""")
        page.wait_for_function("c=>!c.isConnected",arg=old)

        ready()
        assert page.evaluate("atlasRendering().removed")==remaining
        button("Reset dissection").click()
        assert systems and system_switches()==systems
        close()
        inspect("FMA15900")
        button("Isolate structure").click()
        expect(label).to_be_visible(timeout=15000)
        def anchor():
            return page.locator(".atlas-leader").evaluate("el=>[el.style.left,el.style.top]")
        before=anchor()
        page.mouse.move(630,410)
        page.mouse.down()
        page.mouse.move(670,435,steps=4)
        page.mouse.up()
        page.mouse.wheel(0,-120)
        frames()
        expect(label).to_be_visible()
        assert before!=anchor()
        tools()
        plane=page.get_by_label("Enable section plane")
        plane.check()
        for orientation in ["sagittal","transverse","coronal"]:
            page.get_by_label("Orientation").select_option(orientation)
            expect(panel).to_contain_text("uncapped")
            assert page.evaluate("atlasRendering().section.orientation")==orientation
        position=page.get_by_role("slider",name="Plane position",exact=False)
        coords=page.locator(".atlas-leader").evaluate("el=>[parseFloat(el.style.left),parseFloat(el.style.top)]")
        # Compare pixels at the same world-surface projection with controls outside the crop.
        position.press("Home")
        frames()
        expect(label).to_be_visible()
        coords=page.locator(".atlas-leader").evaluate("el=>[parseFloat(el.style.left),parseFloat(el.style.top)]")
        crop={"x":int(coords[0])-6,"y":int(coords[1])-6,"width":12,"height":12}
        def pixels():
            # OrbitControls damps after pointer release. Sample only after actual draws stop.
            page.evaluate("""async()=>{let frame=-1,stable=0;
              for(let n=0;n<600&&stable<4;n++){await new Promise(requestAnimationFrame);
                const next=atlasRendering().renderFrame;stable=next===frame?stable+1:0;frame=next;}
              if(stable<4)throw Error('Camera did not settle')}""")
            png=page.screenshot(clip=crop,style=".atlas-leader,.atlas-label{visibility:hidden!important}")
            return page.evaluate("""async encoded=>{
              const blob=await (await fetch('data:image/png;base64,'+encoded)).blob();
              const image=await createImageBitmap(blob);
              const ctx=new OffscreenCanvas(image.width,image.height).getContext('2d');
              ctx.drawImage(image,0,0);return Array.from(ctx.getImageData(0,0,image.width,image.height).data)
            }""",base64.b64encode(png).decode())
        def difference(first,second):
            return sum(abs(a-b) for a,b in zip(first,second))/len(first)
        plane.uncheck()
        frames()
        baseline=pixels()
        plane.check()
        frames()
        retained_difference=difference(pixels(),baseline)
        position.press("End")
        drawn("coronal",100)
        expect(label).to_be_hidden()
        frames()
        discarded_difference=difference(pixels(),baseline)
        print("RGBA difference from disabled:",retained_difference,discarded_difference,flush=True)
        assert retained_difference<2 and discarded_difference>retained_difference+2
        assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.tagName",coords)=="CANVAS"
        page.mouse.click(*coords)
        expect(panel).to_be_visible()
        expect(page.locator('.detail-sheet')).to_have_count(0)
        page.get_by_label("Reverse clipping direction").check()
        expect(label).to_be_visible(timeout=15000)
        coords=page.locator(".atlas-leader").evaluate("el=>[parseFloat(el.style.left),parseFloat(el.style.top)]")
        page.mouse.click(*coords)
        expect(page.locator('.structure-title')).to_have_text("Urinary bladder",ignore_case=True)
        button("Isolate structure").click()
        tools()
        button("Reset plane position").click()
        expect(position).to_have_value("50")
        # Same camera and isolated mesh. Each paired view change requests a real draw.
        for enabled in [False,True]:
            toggle.set_checked(enabled)
            plane.set_checked(enabled)
            times=[]
            for j in range(12):
                # Alternate viewport widths identically in both conditions (ResizeObserver refits).
                seq=page.evaluate("atlasRendering().renderFrame")
                width = 1441-j%2
                page.set_viewport_size({"width":width,"height":900})
                # An unrelated draw can advance the frame before ResizeObserver runs.
                # Wait for the renderer to resize its canvas and draw at that size.
                page.wait_for_function("""([seq,width])=>{
                    const canvas=document.querySelector('.scene canvas');
                    return parseFloat(canvas.style.width)===width && atlasRendering().renderFrame>seq;
                }""",arg=[seq,width])
                d=page.evaluate("atlasRendering()")
                if j>=2: times.append(d["renderSubmitMs"]+d["annotationMs"])
            print("labels+section",enabled,"median CPU submit+label ms",median(times),"calls",d["calls"],"triangles",d["triangles"],flush=True)
        plane.uncheck()
        close()
        page.unroute_all()
        delayed.clear()
        page.route("**/body-14.bin.gz",lambda route:delayed.append(route))
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("window.atlasRendering?.().chunks.filter(s=>s==='resident').length===14",timeout=90000)
        inspect("FMA4720")
        button("Isolate structure").click()
        expect(label).to_be_hidden()
        delayed.pop().continue_()
        ready()
        expect(label).to_be_visible(timeout=15000)
        expect(label).to_have_attribute("data-mesh","FJ3645")
        page.get_by_role("slider",name="Explode anatomy").press("End")
        page.wait_for_function("atlasRendering().maxVisibleOffset>.3")
        expect(label).to_be_visible(timeout=15000)
        tools()
        plane.check()
        page.get_by_label("Orientation").select_option("coronal")
        position.press("End")
        drawn("coronal",100)
        expect(label).to_be_hidden()
        page.get_by_label("Reverse clipping direction").check()
        expect(label).to_be_visible(timeout=15000)
        plane.uncheck()
        close()
        page.get_by_role("slider",name="Explode anatomy").press("Home")
        page.wait_for_function("atlasRendering().maxVisibleOffset<.001")
        button("Assemble and reset").click()
        button("Switch to night-study theme").click()
        for width,height,layout in [(1440,900,"desktop"),(390,844,"phone"),(844,390,"landscape")]:
            page.set_viewport_size({"width":width,"height":height})
            # The explorer layout follows the viewport through a media query listener; on slow
            # hosted renderers that can land a few frames later, so wait for it before using panels.
            expect(page.locator(".studio")).to_have_attribute("data-layout",layout,timeout=60000)
            tools()
            expect(toggle).to_be_checked()
            close()
            inspect("FMA15900")
            button("Isolate structure").click()
            frames()
            if label.is_visible():
                box=label.bounding_box()
                assert box["x"]>=0 and box["y"]>=0
                assert box["x"]+box["width"]<=width and box["y"]+box["height"]<=height
            button("Assemble and reset").click()
        assert not errors,errors
        print("Partial compound labels, delayed removal, individual restore, history, context recovery, orbit/zoom, three orientations and responsive persistence passed.")
    except Exception:
        print(page.evaluate("({diag:window.atlasRendering?.(),label:document.querySelector('.atlas-label')?.outerHTML,focus:document.activeElement?.outerHTML.slice(0,200)})"),errors,flush=True)
        raise
    finally:
        browser.close()
