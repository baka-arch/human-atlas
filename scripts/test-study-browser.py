from browser_profile import complete_onboarding, profile_key
"""Study, interruption, assessment and local revision on the production build."""
import json
import os
import re
import sys
import time
from playwright.sync_api import expect, sync_playwright

origin=sys.argv[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chromium",ignore_default_args=["--disable-back-forward-cache"],executable_path=os.getenv("CHROMIUM_PATH"),args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1440,"height":900},reduced_motion="reduce",service_workers="block")
    page.add_init_script("""localStorage.setItem('atlas-labels','true');
      document.modelContext={registerTool(t){window[t.name]=t}}""")
    button=lambda name:page.get_by_role("button",name=name,exact=True)
    def ready(): page.wait_for_function("window.atlasRendering?.().complete!=null",timeout=90000)
    def restore_context():
        old=page.locator("canvas").element_handle()
        old.evaluate("""c=>{const e=c.getContext('webgl2').getExtension('WEBGL_lose_context');
          c.addEventListener('webglcontextlost',()=>setTimeout(()=>e.restoreContext(),100),{once:true});e.loseContext()}""")
        page.wait_for_function("c=>!c.isConnected",arg=old)
        ready()
    def enter():
        if not button("Study & Spotter").is_visible():button("Open system layers").click()
        button("Study & Spotter").press("Enter")
        expect(page.get_by_role("region",name="Anatomy learning")).to_be_visible()
    def session():return page.evaluate("key=>JSON.parse(localStorage.getItem(key)).session",profile_key(page,"human-atlas.spotter.v1"))
    try:
        held=[]
        def hold(route):
            if not held:held.append(route)
            else:route.continue_()
        page.route("**/body-11.bin.gz",hold)
        page.goto(origin+"/?atlasDiagnostics",wait_until="domcontentloaded")
        complete_onboarding(page)
        page.wait_for_function("window.atlasRendering?.().chunks.filter(s=>s==='resident').length===14",timeout=90000)
        enter()
        button("Practice").click()
        page.get_by_label("System",exact=True).select_option("urinary")
        page.get_by_label("Identification",exact=True).select_option("Typed")
        button("Start session").click()
        expect(page.get_by_role("status").filter(has_text="No eligible targets")).to_be_visible()
        held[0].abort()
        button("Retry chunk 12").click()
        ready()
        button("Start session").click()
        expect(page.get_by_label("Anatomical identification")).to_be_enabled()
        button("Finish practice").click()
        button("New session").click()
        button("Close learning").click()
        page.unroute("**/body-11.bin.gz")
        page.evaluate("inspect_anatomical_structure.execute({id:'FMA9611'})")
        button("Isolate structure").click()
        page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        def camera():
            return page.evaluate("()=>{const d=atlasRendering();return [...d.cameraPosition,...d.cameraTarget]}")
        prior=camera()
        button("Study card").click()
        expect(page.get_by_role("article")).to_contain_text("FMA9611")
        page.get_by_label("Structure",exact=True).select_option("FMA7148")
        button("Isolate and highlight").click()
        page.wait_for_function("p=>atlasRendering().cameraTarget.some((x,i)=>Math.abs(x-p[i+3])>0.01)",arg=prior)
        restore_context()
        button("Close learning").click()
        expect(button("Show surrounding anatomy")).to_be_visible()
        page.wait_for_function("""p=>{const d=atlasRendering();return [...d.cameraPosition,...d.cameraTarget]
            .every((x,i)=>Math.abs(x-p[i])<0.0001)}""",arg=prior)
        button("Assemble and reset").click()
        page.evaluate("key=>localStorage.setItem(key,'{broken')",profile_key(page,"human-atlas.learning.v1"))
        enter()
        button("Study cards").click()
        page.get_by_label("Structure",exact=True).select_option("FMA9611")
        expect(page.get_by_role("article")).to_contain_text("Catalogue members (2)")
        expect(page.get_by_role("link",name="Source catalogue")).to_have_attribute("href","https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html")
        button("Isolate and highlight").click()
        button("Favorite card").click()
        button("Revision bookmark").click()
        button("Spotter").click()
        page.get_by_label("System",exact=True).select_option("digestive")
        page.get_by_label("Identification",exact=True).select_option("Typed")
        page.get_by_label("Questions",exact=True).fill("1")
        button("Start session").click()
        page.get_by_label("Anatomical identification").fill("incorrect")
        button("Check answer").click()
        expect(page.get_by_role("status")).to_contain_text("Incorrect")
        button("Review study card").click()
        name=page.get_by_role("article").locator("h3").inner_text()
        button("Retry question").click()
        page.get_by_label("Anatomical identification").fill(name.upper())
        button("Check answer").click()
        expect(page.get_by_role("status")).to_contain_text("Correct")
        button("Finish practice").click()
        button("New session").click()
        page.get_by_label("Mode",exact=True).select_option("Revision")
        button("Start session").click()
        expect(page.get_by_text("Question 1 of 1")).to_be_visible()
        button("Finish practice").click()
        button("New session").click()
        page.get_by_label("Mode",exact=True).select_option("Examination")
        page.get_by_label("Identification",exact=True).select_option("Multiple choice")
        page.get_by_label("Questions",exact=True).fill("2")
        button("Start session").click()
        expect(button("Search anatomy")).to_be_disabled()
        page.keyboard.press("/")
        expect(page.get_by_role("combobox")).to_have_count(0)
        expect(page.locator(".detail-sheet[data-open],.atlas-label:visible,.part-hover:visible")).to_have_count(0)
        assert page.evaluate("""()=>{try{find_anatomy.execute({query:'femur'});return false}catch{return true}}""")
        assert page.evaluate("""()=>{try{inspect_anatomical_structure.execute({id:'FMA9611'});return false}catch{return true}}""")
        page.get_by_role("radio").first.check()
        button("Flag for review").click()
        saved=session()
        night=page.locator('html').evaluate("el=>el.classList.contains('night')")
        button('Switch to day theme' if night else 'Switch to night-study theme').press('Enter')
        page.wait_for_function("night=>document.documentElement.classList.contains('night')===night",arg=not night)
        button('Ambient study sound').press('Enter')
        expect(page.get_by_role('region',name='Ambient study sound player')).to_be_visible()
        button('Hide ambience widget').press('Enter')
        button('Switch to night-study theme' if night else 'Switch to day theme').press('Enter')
        page.wait_for_function("night=>document.documentElement.classList.contains('night')===night",arg=night)
        expect(button('Search anatomy')).to_be_disabled()
        expect(page.locator(".detail-sheet[data-open],.atlas-label:visible,.part-hover:visible")).to_have_count(0)
        assert session()==saved
        assert page.evaluate("localStorage.getItem('atlas-labels')")=='true'
        # An accidental destination switch must leave the live examination and draft intact.
        with page.expect_event("dialog") as prompt:
            page.once("dialog",lambda dialog:dialog.dismiss())
            button("Clinical").click()
        assert "Pause this examination" in prompt.value.message
        assert "deadline" not in prompt.value.message
        expect(button("Study")).to_have_attribute("aria-current","page")
        assert session()==saved
        button("Pause and exit").click()
        page.reload(wait_until="domcontentloaded")
        ready()
        enter()
        assert session()==saved
        button("Practice").click()
        with page.expect_event("dialog") as replacement:
            page.once("dialog",lambda dialog:dialog.dismiss())
            button("Start session").click()
        assert "Replace the saved session" in replacement.value.message
        assert session()==saved
        button("Overview").click()
        button("Resume session").click()
        expect(button("Flag for review")).to_have_attribute("aria-pressed","true")
        restore_context()
        assert session()==saved
        button("Submit examination").click()
        expect(page.get_by_role("region",name="Anatomy learning")).to_contain_text("unanswered: 1")
        button("New session").click()
        page.get_by_label("Mode",exact=True).select_option("Examination")
        page.get_by_label("Minutes",exact=False).fill("1")
        button("Start session").click()
        expect(page.get_by_role("timer")).to_be_visible()
        deadline=session()["deadline"]/1000
        page.evaluate("""window.examReturn={};
            addEventListener('pagehide',e=>window.examReturn.cached=e.persisted,{once:true});
            addEventListener('pageshow',e=>window.examReturn.restored=e.persisted,{once:true});""")
        page.goto(origin+"/ATTRIBUTION.md",wait_until="domcontentloaded")
        expect(page.locator("body")).to_contain_text("Anatomy data attribution")
        time.sleep(max(0,deadline-time.time())+.25)
        page.go_back(wait_until="commit")
        page.wait_for_function("window.examReturn?.cached && window.examReturn.restored")
        expect(page.get_by_role("heading",name="Results")).to_be_visible(timeout=75000)
        button("New session").click()
        button("Progress").click()
        expect(page.get_by_text("2 completed examinations · 3 attempts")).to_be_visible()
        with page.expect_download() as download:button("Export progress JSON").click()
        with open(download.value.path()) as f:exported=json.load(f)
        assert exported['bookmarks']==exported['favorites']==['FMA9611']
        completed=[r for r in exported['history'] if r['mode']=='Examination']
        selected=saved['questions'][0]
        expected='correct' if selected['options'][0]==selected['target'] else 'incorrect'
        assert [i['outcome'] for i in completed[0]['items']]==[expected,'unanswered']
        assert all(i['outcome']=='unanswered' for i in completed[1]['items'])
        button("Reset learning history").click()
        button("Cancel").click()
        button("Reset learning history").click()
        button("Confirm reset").click()
        expect(page.get_by_text("0 completed examinations · 0 attempts")).to_be_visible()
        button("Close learning").click()
        button("Switch to night-study theme").click()
        for width,height in [(390,844),(844,390)]:
            page.set_viewport_size({"width":width,"height":height})
            enter()
            button("Practice").press("Enter")
            button("Start session").press("Enter")
            expect(page.get_by_role("radio").first).to_be_visible()
            button("Finish practice").press("Enter")
            expect(page.get_by_role("heading",name="Results")).to_be_visible()
            button("New session").press("Enter")
            button("Close learning").press("Enter")
            expect(page.get_by_role("region",name="Anatomy learning")).to_have_count(0)
        # Use the existing profile schema to verify the overview reflects actual saved records.
        history_key=profile_key(page,'human-atlas.learning.v1')
        draft_key=profile_key(page,'human-atlas.spotter.v1')
        favorites_key=profile_key(page,'bhms-exam-favorites')
        progress={'version':1,'bookmarks':['FMA15900','FMA9611'],'favorites':['FMA7148'],'history':[
            {'id':'older','date':1000,'mode':'Practice','items':[{'target':'FMA15900','outcome':'incorrect'}]},
            {'id':'newer','date':2000,'mode':'Examination','items':[
                {'target':'FMA15900','outcome':'incorrect'},{'target':'FMA9611','outcome':'incorrect'},
                {'target':'FMA7148','outcome':'unanswered'}]},
        ]}
        expired={'id':'expired','mode':'Examination','typed':True,'index':0,'deadline':1000,'finished':False,
                 'questions':[{'target':'FMA7148','options':['FMA7148'],'answer':'','flag':True,'checked':False}]}
        enter()
        expect(page.get_by_role('region',name='Recent results')).to_contain_text('Complete an assessment')
        expect(page.get_by_role('region',name='Most-missed structures')).to_contain_text('answer incorrectly')
        expect(button('Resume session')).to_have_count(0)
        button("Close learning").click()
        for key,value in [(history_key,progress),(draft_key,{'version':1,'session':expired}),
                          (favorites_key,[{'organ':'Ear','key':'Ear::'}])]:
            page.evaluate('([key,value])=>localStorage.setItem(key,JSON.stringify(value))',[key,value])
        enter()
        expect(button('Review results')).to_be_visible()
        expect(button('Resume session')).to_have_count(0)
        expect(page.locator('.study-saved dd')).to_have_text(['2','1','1'])
        missed=page.get_by_role('region',name='Most-missed structures').get_by_role('listitem')
        expect(missed).to_have_count(2)
        expect(missed.nth(0)).to_contain_text('urinary bladder',ignore_case=True)
        expect(missed.nth(0)).to_contain_text('2 misses')
        expect(missed.nth(1)).to_contain_text('1 miss',ignore_case=True)
        recent=page.get_by_role('region',name='Recent results').get_by_role('listitem')
        expect(recent.nth(0)).to_contain_text('Examination')
        expect(recent.nth(1)).to_contain_text('0 / 3 correct')
        expect(recent.nth(2)).to_contain_text('Practice')
        panel=page.get_by_role('region',name='Anatomy learning')
        for theme in ('day','night'):
            page.evaluate("night=>document.documentElement.classList.toggle('night',night)",theme=='night')
            for w,h in [(1440,900),(1280,768),(834,1112),(768,1024),(390,844),(844,390),(800,360),(320,568)]:
                page.set_viewport_size({'width':w,'height':h})
                assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth+1'),(theme,w,h)
                targets=panel.locator('.study-mode').evaluate_all("""controls=>controls.map(el=>{
                    const box=el.getBoundingClientRect();
                    return [box.width,box.height,box.left,box.right];
                })""")
                assert len(targets)==4 and all(x>=44 and y>=44 and left>=0 and right<=w
                                               for x,y,left,right in targets),(theme,w,h,targets)
        button('Study cards').focus()
        assert button('Study cards').evaluate("el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle==='solid'")
        button('Review results').click()
        expect(page.get_by_role('heading',name='Results')).to_be_visible()
        expect(page.get_by_role('region',name='Anatomy learning')).to_contain_text('unanswered: 1')
        assert session()['deadline']==1000 and session()['finished']
        button('Close learning').click()
        # Reach the same Study utilities through the desktop row or compact menu.
        for theme in ('day','night'):
            page.set_viewport_size({'width':1440,'height':900})
            desired='Switch to night-study theme' if theme=='night' else 'Switch to day theme'
            if button(desired).is_visible():
                button(desired).click()
            for w,h in [(1440,900),(1280,768),(834,1112),(768,1024),(390,844),(844,390),(800,360),(320,568)]:
                page.set_viewport_size({'width':w,'height':h})
                button('Study').press('Enter')
                utility=page.get_by_role('group',name='Atlas tools')
                expect(utility).to_be_visible()
                search=button('Search anatomy')
                expect(search).to_be_enabled()
                expect(search).to_be_in_viewport(ratio=1)
                button('Ambient study sound').press('Enter')
                expect(page.get_by_role('region',name='Ambient study sound player')).to_be_visible()
                button('Hide ambience widget').press('Enter')
                menu=button('Study tools menu')
                compact=menu.is_visible()
                if compact:
                    menu.press('Enter')
                expect(utility.locator('.offline-status')).to_have_accessible_name(re.compile('offline',re.I))
                expect(utility.locator('.offline-status')).to_be_in_viewport()
                alternate='Switch to day theme' if theme=='night' else 'Switch to night-study theme'
                button(alternate).press('Enter')
                page.wait_for_function("night=>document.documentElement.classList.contains('night')===night",arg=theme=='day')
                alternate='Switch to night-study theme' if theme=='night' else 'Switch to day theme'
                button(alternate).press('Enter')
                manage=button('Manage local profiles')
                expect(manage).to_be_in_viewport(ratio=1)
                expect(manage).to_be_enabled()
                page.keyboard.press('Tab')
                expect(manage).to_be_focused()
                if compact:
                    page.keyboard.press('Escape')
                    expect(menu).to_be_focused()
                if w==1440:
                    page.keyboard.press('/')
                else:
                    search.press('Enter')
                expect(page.get_by_role('combobox')).to_be_focused()
                expect(panel).to_have_count(0)
                page.keyboard.press('Escape')
            print(f'Study shell utilities passed at all eight viewports in {theme}.',flush=True)
        # Use valid saved records to cover each real departure prompt without waiting
        # for several separate exam timers or changing production deadline handling.
        for mode,minutes in [('Practice',None),('Revision',None),('Examination',None),('Examination',10)]:
            draft={**expired,'mode':mode,'finished':False,'deadline':None if minutes is None else int(time.time()*1000)+minutes*60000}
            page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify({version:1,session:v}))',[draft_key,draft])
            button('Study').click()
            button('Resume session').click()
            expect(button('Search anatomy')).to_be_disabled()
            with page.expect_event('dialog') as pause:
                page.once('dialog',lambda dialog:dialog.dismiss())
                button('Explore').click()
            assert mode.lower() in pause.value.message.lower()
            assert ('deadline' in pause.value.message)==(minutes is not None)
            assert session()==draft
            button('Pause and exit').click()
            assert session()==draft
        print("Study cards, practice, exam recovery, WebMCP masking, progress export/reset and responsive learning passed.")
    except Exception:
        print(page.url,page.locator('body').inner_text()[-1800:],flush=True)
        raise
    finally: browser.close()
