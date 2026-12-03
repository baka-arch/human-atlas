"""Measure the same camera orbit in fresh mobile contexts. Output JSON lines."""
import json
import os
import sys
from playwright.sync_api import sync_playwright

origin, *modes = sys.argv[1:]
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chromium", executable_path=os.getenv("CHROMIUM_PATH"),
                                 args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    for mode in modes:
        for run in range(2):
            context = browser.new_context(viewport={"width":390,"height":844},device_scale_factor=2)
            context.add_init_script("localStorage.setItem('atlas-quality',"+json.dumps(mode)+")")
            context.add_init_script("document.modelContext={registerTool(t){window[t.name]=t}}")
            page = context.new_page()
            page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
            page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
            button=lambda name:page.get_by_role("button",name=name,exact=True)
            def sample(scenario,action):
                page.evaluate("""()=>{window.runFrames=[];let last=atlasRendering().renderFrame;
                    function observe(now){const n=atlasRendering().renderFrame;
                        if(n!==last){runFrames.push(now);last=n}window.sampler=requestAnimationFrame(observe)}
                    window.sampler=requestAnimationFrame(observe)}""")
                action()
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                data=page.evaluate("""()=>{cancelAnimationFrame(window.sampler);
                    const c=document.querySelector('canvas'),s=atlasRendering();
                    const gaps=runFrames.slice(1).map((t,i)=>t-runFrames[i]).sort((a,b)=>a-b);
                    return {size:[c.width,c.height],draws:runFrames.length,
                        drawMedian:gaps[Math.floor(gaps.length*.5)],drawP95:gaps[Math.floor(gaps.length*.95)],
                        complete:s.complete,submit:s.renderSubmitMs,calls:s.calls,triangles:s.triangles,
                        resources:s.resources,heap:s.heapBytes,effective:s.effectiveQuality}}""")
                print(json.dumps({"mode":mode,"run":run+1,"scenario":scenario,**data}),flush=True)
            def orbit():
                page.mouse.move(155,410)
                page.mouse.down()
                for step in range(12):
                    page.mouse.move(155+step*3,410)
                    page.wait_for_timeout(20)
                page.mouse.up()
            def tools(name):
                if not button(name).is_visible():button("Open system layers").click()
                button(name).click()
            def inspect():
                page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
            sample("full orbit",orbit)
            sample("idle",lambda:page.wait_for_timeout(2500))
            def explode():
                page.get_by_role("slider",name="Explode anatomy").press("End")
                page.wait_for_function("atlasRendering().maxVisibleOffset>.3")
            sample("explosion",explode)
            button("Assemble and reset").click()
            def isolate():
                inspect()
                button("Isolate structure").click()
                orbit()
            sample("isolated orbit",isolate)
            tools("Labels and dissection")
            sample("labels",lambda:page.get_by_label("Selected structure label").check())
            sample("section",lambda:page.get_by_label("Enable section plane").check())
            sample("dissection",lambda:button("Remove selected pieces").click())
            button("Undo").click()
            button("Close dissection").click()
            button("Assemble and reset").click()
            def systems():
                if not button("Hide all").is_visible():button("Open system layers").click()
                button("Hide all").click()
            sample("visibility",systems)
            button("Assemble and reset").click()
            sample("study",lambda:tools("Study & Spotter"))
            def exam():
                button("Spotter").click()
                page.get_by_label("Mode",exact=True).select_option("Examination")
                button("Start session").click()
            sample("exam",exam)
            context.close()
    browser.close()
