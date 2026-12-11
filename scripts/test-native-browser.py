from browser_profile import complete_onboarding, profile_key, greeting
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
        {name:'SystemBars',methods:['setStyle','hide','show'].map(name=>({name,rtype:'promise'}))},
        {name:'AtlasNativeUi',methods:['setBackEnabled','setAppearance','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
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
          if(method==='set'){
            if(options.key===window.failPreferenceKey){
              window.failPreferenceKey=null;window.preferenceFailures=(window.preferenceFailures??0)+1;
              throw new Error('Injected asynchronous Preferences write failure');
            }
            localStorage.setItem(key,options.value);
          }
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
    complete_onboarding(page)
    page.wait_for_function("window.atlasRendering?.().chunks.filter(c=>c==='resident').length===14 && atlasRendering().chunks.includes('failed')",timeout=120000)
    page.get_by_role("button",name="Retry chunk 15",exact=True).click()
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    assert page.evaluate("navigator.serviceWorker.controller===null")
    assert page.evaluate("localStorage.getItem('mockNative.atlas-quality')==='Balanced'")
    assert page.evaluate("localStorage.getItem('mockNative.bhms-theme')==='night'")
    assert page.evaluate("localStorage.getItem('bhms-theme')==='night'")
    assert page.evaluate("localStorage.getItem('atlas.migration.source.bhms-theme')==='night'")
    assert page.evaluate("atlasRendering().chunks.every(c=>c==='resident')")
    page.get_by_role('button',name='Full screen',exact=True).click()
    expect(page.locator('.studio')).to_have_attribute('data-fullscreen','true')
    page.wait_for_function("nativeCalls.some(c=>c[0]==='SystemBars'&&c[1]==='hide')")
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.locator('.studio')).not_to_have_attribute('data-fullscreen','true')
    page.wait_for_function("nativeCalls.some(c=>c[0]==='SystemBars'&&c[1]==='show')")
    assert not page.evaluate("nativeCalls.some(c=>c[1]==='minimizeApp')")
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    page.get_by_role("button",name="Isolate structure",exact=True).click()
    colour=page.get_by_role('switch',name='Original colours')
    colour.check()
    colour_key=profile_key(page,'atlas-isolation-colours')
    page.wait_for_function("key=>localStorage.getItem('mockNative.'+key)==='original'",arg=colour_key)
    trace={"after_isolate":camera_state(page)}
    try:
        page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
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
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    page.wait_for_function("nativeCalls.some(c=>c[1]==='minimizeApp')")
    # Native Back unwinds the current sheet, then the section index together with its destination, before minimizing.
    def back():
        page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    def minimized():
        return page.evaluate("nativeCalls.filter(c=>c[1]==='minimizeApp').length")
    exits=minimized()
    page.get_by_role('button',name='Clinical',exact=True).click()
    page.locator('.disease-group button').first.click()
    expect(page.locator('.detail-sheet')).to_be_visible()
    back()
    expect(page.locator('.detail-sheet')).to_have_count(0)
    expect(page.locator('.disease-panel')).to_be_visible()
    back()
    # Closing the destination's own index returns to Explore in the same step (Phase 4).
    expect(page.locator('.disease-panel')).to_have_count(0)
    expect(page.get_by_role('button',name='Explore',exact=True)).to_have_attribute('aria-current','page')
    assert minimized()==exits
    back()
    page.wait_for_function("n=>nativeCalls.filter(c=>c[1]==='minimizeApp').length===n+1",arg=exits)
    # Durable preferences survive a new renderer and validate local migration.
    page.get_by_role("button",name="Study tools menu",exact=True).click()
    page.get_by_role("button",name="About this atlas",exact=True).click()
    # Licence notices load from the packaged assets and pass the native integrity check.
    page.locator(".licence-notice summary",has_text="Human Atlas licence").click()
    expect(page.get_by_label("Human Atlas licence text")).to_contain_text("Copyright (c) 2026 ashemag")
    page.locator(".licence-notice summary",has_text="Open-source notices").click()
    expect(page.get_by_label("Open-source notices text")).to_contain_text("org.apache.cordova:framework:14.0.1")
    page.get_by_label("Graphics quality").select_option("Low")
    page.wait_for_function("localStorage.getItem('mockNative.atlas-quality')==='Low'")
    page.evaluate("key=>localStorage.removeItem(key)",colour_key)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    assert page.evaluate("atlasRendering().quality==='Low'")
    page.wait_for_function("localStorage.getItem('mockNative.atlas-quality')==='Low'")
    assert page.evaluate("key=>localStorage.getItem('mockNative.'+key)",colour_key)=='original'
    page.evaluate("inspect_anatomical_structure.execute({id:'FMA15900'})")
    page.get_by_role("button",name="Isolate structure",exact=True).click()
    expect(colour).to_be_checked()
    page.get_by_role("button",name="Assemble and reset",exact=True).click()
    page.get_by_role("button",name="Open system layers",exact=True).click()
    page.get_by_role("button",name="Study & Spotter",exact=True).click()
    page.get_by_role("button",name="Examination",exact=True).click()
    page.get_by_label("Questions",exact=True).fill("1")
    page.get_by_label("Minutes (0 for untimed)",exact=True).fill("10")
    page.get_by_role("button",name="Start session",exact=True).click()
    page.wait_for_function("key=>JSON.parse(localStorage.getItem('mockNative.'+key))?.session.finished===false",arg=profile_key(page,"human-atlas.spotter.v1"))
    draft_key=profile_key(page,"human-atlas.spotter.v1")
    draft_before=page.evaluate("key=>localStorage.getItem('mockNative.'+key)",draft_key)
    deadline=json.loads(draft_before)['session']['deadline']
    page.evaluate("key=>window.failPreferenceKey=key",draft_key)
    chosen_answer=page.get_by_role("radio").first.locator("..").inner_text().strip()
    page.get_by_role("radio").first.check()
    expect(page.locator('.profile-storage-warning')).to_contain_text('Some device storage writes failed')
    assert page.evaluate('preferenceFailures')==1
    assert page.evaluate("key=>localStorage.getItem('mockNative.'+key)",draft_key)==draft_before
    pending=page.evaluate("key=>JSON.parse(localStorage.getItem('atlas.pending.'+key))",draft_key)
    assert json.loads(pending['value'])['session']['questions'][0]['answer']==chosen_answer
    print('Asynchronous Preferences failure warned in UI; original native draft and pending recovery journal retained.',flush=True)
    # While Study is active, platform Back closes utility overlays before pausing.
    page.get_by_role("button",name="Study tools menu",exact=True).click()
    page.get_by_role("button",name="Manage local profiles",exact=True).click()
    expect(page.get_by_role("heading",name="Local profiles",exact=True)).to_be_visible()
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role("heading",name="Local profiles",exact=True)).to_have_count(0)
    expect(page.get_by_role("button",name="Submit examination",exact=True)).to_be_visible()
    page.once("dialog",lambda dialog:dialog.dismiss())
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role("region",name="Anatomy learning")).to_be_visible()
    page.once("dialog",lambda dialog:dialog.accept())
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role("region",name="Anatomy learning")).to_have_count(0)
    # Simulate a lost WebView mirror; recover profile and exam from Preferences.
    saved_profile=page.locator('[data-profile-id]').get_attribute('data-profile-id')
    page.evaluate("""()=>{sessionStorage.clear();for(const key of Object.keys(localStorage)){
        if(key.startsWith('human-atlas.profile.')||key.startsWith('human-atlas.profiles.'))localStorage.removeItem(key);
    }}""")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    page.get_by_role("button",name="Open system layers",exact=True).click()
    page.get_by_role("button",name="Study & Spotter",exact=True).click()
    assert page.locator("[data-profile-id]").get_attribute("data-profile-id")==saved_profile
    page.get_by_role("button",name="Resume session",exact=True).click()
    expect(page.get_by_role("radio").first).to_be_checked()
    recovered_draft=page.evaluate("key=>JSON.parse(localStorage.getItem('mockNative.'+key))",draft_key)
    assert recovered_draft['session']['questions'][0]['answer']==chosen_answer
    assert recovered_draft['session']['deadline']==deadline
    assert page.evaluate("key=>localStorage.getItem('atlas.pending.'+key)",draft_key) is None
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
    page.get_by_role("button",name="Close learning",exact=True).click()
    def profiles():
        page.get_by_role("button",name="Study tools menu",exact=True).click()
        page.get_by_role("button",name="Manage local profiles",exact=True).click()
        expect(page.get_by_role("heading",name="Local profiles",exact=True)).to_be_visible()
    profiles()
    page.evaluate("nativeEvents.backInvoked({canGoBack:false})")
    expect(page.get_by_role("heading",name="Local profiles",exact=True)).to_have_count(0)
    assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==saved_profile
    profiles()
    page.get_by_label("New local profile",exact=True).fill("Native second")
    page.get_by_role("button",name="Add local profile",exact=True).click()
    expect(page.locator('.profile-greeting')).to_have_text(greeting('Native second'))
    second_profile=page.locator('[data-profile-id]').get_attribute('data-profile-id')
    assert second_profile!=saved_profile
    page.wait_for_function("id=>JSON.parse(localStorage.getItem('mockNative.human-atlas.profiles.v1')).activeId===id",arg=second_profile)
    assert page.evaluate("key=>localStorage.getItem('mockNative.'+key)",profile_key(page,'human-atlas.learning.v1')) is None
    page.evaluate("""()=>{sessionStorage.clear();for(const key of Object.keys(localStorage)){
        if(key.startsWith('human-atlas.profile.')||key.startsWith('human-atlas.profiles.'))localStorage.removeItem(key);
    }}""")
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('.profile-greeting')).to_have_text(greeting('Native second'))
    assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==second_profile
    # This checks storage switching, after the restored WebGL scene has settled.
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    wait_for_scene_idle(page)
    profiles()
    page.get_by_role('button',name='Guest',exact=False).click()
    expect(page.locator('[data-profile-id]')).to_have_attribute('data-profile-id',saved_profile)
    page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=120000)
    page.get_by_role("button",name="Open system layers",exact=True).click()
    page.get_by_role("button",name="Study & Spotter",exact=True).click()
    page.get_by_role("button",name="Progress",exact=True).click()
    page.evaluate("nativeCalls.length=0")
    page.get_by_role("button",name="Export progress JSON",exact=True).click()
    page.wait_for_function("nativeCalls.some(c=>c[0]==='AtlasFiles')")
    recovered=page.evaluate("JSON.parse(nativeCalls.find(c=>c[0]==='AtlasFiles')[2].json)")
    assert recovered==payload
    print("Native bridge contract: bundled geometry, Back, background, durable exam, export, profile switching and lost-mirror recovery passed.",flush=True)
    browser.close()
