"""Capacitor bridge contract in Chromium, independent of an Android device."""
import json
import os
import sys
from playwright.sync_api import sync_playwright, expect

origin=sys.argv[1].rstrip("/")

def camera_state(page):
    return page.evaluate("""()=>{const s=atlasRendering();return {
        position:s.cameraPosition,target:s.cameraTarget,callbacks:s.callbacks,frame:s.renderFrame,
        background:document.documentElement.hasAttribute('data-native-background'),
        detailOpen:!!document.querySelector('.detail-sheet[data-open]')
    }}""")

def wait_for_scene_idle(page):
    # Read-only observation across consecutive browser frames. React can commit
    # panel closure before the demand-driven scene consumes its new camera layout.
    page.evaluate("delete window.nativeTestIdle")
    page.wait_for_function("""()=>{
        const s=window.atlasRendering?.();if(!s)return false;
        const old=window.nativeTestIdle;
        const stable=old?.callbacks===s.callbacks ? old.stable+1 : 0;
        window.nativeTestIdle={callbacks:s.callbacks,stable};
        return stable>=2;
    }""")
    return camera_state(page)
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chromium",executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    context=browser.new_context(viewport={"width":390,"height":844},reduced_motion="reduce")
    context.add_init_script("""
    if(!localStorage.getItem('mockSeeded')){
      localStorage.setItem('mockSeeded','true');
      localStorage.setItem('bhms-theme','night');
      localStorage.setItem('mockNative.bhms-theme','corrupt');
      localStorage.setItem('human-atlas.learning.v1','{broken');
      localStorage.setItem('atlas.pending.atlas-quality',JSON.stringify({value:'Balanced',revision:'recovery-fixture'}));
    }
    window.androidBridge={};
    window.nativeEvents={};
    window.nativeCalls=[];
    window.Capacitor={
      getPlatform:()=> 'android',
      PluginHeaders:[
        {name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},
        {name:'App',methods:['getState','minimizeApp','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
        {name:'AtlasFiles',methods:[{name:'save',rtype:'promise'}]}
      ],
      nativeCallback(plugin,method,options,callback){
        nativeEvents[options.eventName]=callback;
        return 'listener-'+options.eventName;
      },
      async nativePromise(plugin,method,options){
        nativeCalls.push([plugin,method,options]);
        if(plugin==='Preferences'){
          const key='mockNative.'+options.key;
          if(method==='get')return {value:localStorage.getItem(key)};
          if(method==='set')localStorage.setItem(key,options.value);
          if(method==='remove')localStorage.removeItem(key);
        }
        if(method==='getState')return {isActive:true};
        if(method==='save')return {cancelled:window.cancelExport===true};
        return {};
      }
    };
    document.modelContext={registerTool(t){window[t.name]=t}};
    """)
    page=context.new_page()
    corrupted=[False]
    def corrupt_once(route):
        if corrupted[0]:
            route.continue_()
            return
        corrupted[0]=True
        response=route.fetch()
        body=bytearray(response.body())
        body[-1]^=1
        route.fulfill(response=response,body=bytes(body))
    page.route("**/body-14.bin.gz*",corrupt_once)
    page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
    page.wait_for_function("window.atlasRendering?.().chunks.filter(c=>c==='resident').length===14 && atlasRendering().chunks.includes('failed')",timeout=120000)
    page.get_by_role("button",name="Retry chunk 15",exact=True).click()
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    assert page.evaluate("navigator.serviceWorker.controller===null")
    assert page.evaluate("localStorage.getItem('mockNative.atlas-quality')==='Balanced'")
    assert page.evaluate("localStorage.getItem('mockNative.bhms-theme')==='night'")
    assert page.evaluate("localStorage.getItem('bhms-theme')==='night'")
    assert page.evaluate("localStorage.getItem('atlas.migration.source.bhms-theme')==='night'")
    assert page.evaluate("atlasRendering().chunks.every(c=>c==='resident')")
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    page.get_by_role("button",name="Isolate structure",exact=True).click()
    trace={"after_isolate":camera_state(page)}
    try:
        page.evaluate("nativeEvents.backButton({canGoBack:false})")
        expect(page.locator(".detail-sheet[data-open]")).to_have_count(0)
        # Closing the inspector intentionally refits the isolated organ. Capture
        # the lifecycle baseline only after that UI change has reached the scene.
        camera=wait_for_scene_idle(page)
        trace["before_background"]=camera
        page.evaluate("nativeEvents.appStateChange({isActive:false})")
        before=page.evaluate("atlasRendering().callbacks")
        page.wait_for_timeout(250)
        hidden=camera_state(page)
        trace["hidden"]=hidden
        assert hidden["callbacks"]==before
        assert hidden["position"]==camera["position"]
        assert hidden["target"]==camera["target"]
        page.evaluate("nativeEvents.appStateChange({isActive:true})")
        page.wait_for_function("n=>atlasRendering().callbacks>n",arg=before)
        restored=wait_for_scene_idle(page)
        trace["resumed"]=restored
        assert restored["position"]==camera["position"]
        assert restored["target"]==camera["target"]
        assert not restored["background"]
        print("Native camera lifecycle:",trace,flush=True)
    except Exception:
        print("Native camera lifecycle failure:",trace,"current:",camera_state(page),flush=True)
        raise
    page.evaluate("nativeEvents.backButton({canGoBack:false})")
    page.wait_for_function("nativeCalls.some(c=>c[1]==='minimizeApp')")
    # Durable preferences survive a new renderer and validate local migration.
    page.get_by_role("button",name="Study tools menu",exact=True).click()
    page.get_by_role("button",name="About this atlas",exact=True).click()
    page.get_by_label("Graphics quality").select_option("Low")
    page.wait_for_function("localStorage.getItem('mockNative.atlas-quality')==='Low'")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    assert page.evaluate("atlasRendering().quality==='Low'")
    page.wait_for_function("localStorage.getItem('mockNative.atlas-quality')==='Low'")
    page.get_by_role("button",name="Open system layers",exact=True).click()
    page.get_by_role("button",name="Study & Spotter",exact=True).click()
    page.get_by_role("button",name="Spotter",exact=True).click()
    page.get_by_label("Mode",exact=True).select_option("Examination")
    page.get_by_label("Questions",exact=True).fill("1")
    page.get_by_role("button",name="Start session",exact=True).click()
    page.wait_for_function("JSON.parse(localStorage.getItem('mockNative.human-atlas.spotter.v1'))?.session.finished===false")
    page.once("dialog",lambda dialog:dialog.dismiss())
    page.evaluate("nativeEvents.backButton({canGoBack:false})")
    expect(page.get_by_role("region",name="Anatomy learning")).to_be_visible()
    page.once("dialog",lambda dialog:dialog.accept())
    page.evaluate("nativeEvents.backButton({canGoBack:false})")
    expect(page.get_by_role("region",name="Anatomy learning")).to_have_count(0)
    # Simulate lost sessionStorage after process eviction.
    page.evaluate("sessionStorage.clear()")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    page.get_by_role("button",name="Open system layers",exact=True).click()
    page.get_by_role("button",name="Study & Spotter",exact=True).click()
    expect(page.get_by_role("button",name="Submit examination",exact=True)).to_be_visible()
    page.get_by_role("button",name="Submit examination",exact=True).click()
    page.get_by_role("button",name="New session",exact=True).click()
    page.get_by_role("button",name="Progress",exact=True).click()
    page.get_by_role("button",name="Export progress JSON",exact=True).click()
    page.wait_for_function("nativeCalls.some(c=>c[0]==='AtlasFiles')")
    payload=page.evaluate("JSON.parse(nativeCalls.find(c=>c[0]==='AtlasFiles')[2].json)")
    assert payload["version"]==1 and payload["history"]
    page.evaluate("window.cancelExport=true")
    page.get_by_role("button",name="Export progress JSON",exact=True).click()
    print("Native bridge contract: bundled geometry, Back, background, durable exam and export passed.",flush=True)
    browser.close()
