"""Real onboarding, migration, isolation, profile editing and restart recovery."""
import json
import os
import sys
import tempfile
from playwright.sync_api import sync_playwright, expect
from browser_profile import complete_onboarding, profile_key, audit_surface, assert_focus_ring, REFERENCE_VIEWPORTS, wait_surface_settled, record_entry_frames, entry_frames, assert_tab_contained, greeting
from gpu_idle import wait_for_gpu_idle

origin=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chromium',executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    try:
        context=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
        page=context.new_page()
        page.add_init_script("document.modelContext={registerTool(t){window[t.name]=t}}")
        page.goto(origin,wait_until='domcontentloaded')
        expect(page.get_by_role('heading',name='Welcome to Human Atlas',exact=True)).to_be_visible()
        assert page.locator('canvas').count()==0
        for width,height in [(320,568),(390,844),(844,390),(1440,900)]:
            page.set_viewport_size({'width':width,'height':height})
            expect(page.get_by_role('button',name='Continue as guest',exact=True)).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.set_viewport_size({'width':390,'height':844})
        page.get_by_role('button',name='Switch to night-study theme',exact=True).press('Enter')
        expect(page.locator('html')).to_have_class('night')
        page.get_by_role('button',name='Switch to day theme',exact=True).press('Enter')
        expect(page.locator('html')).not_to_have_class('night')
        legacy=[{'organ':'Ear','key':'Ear::'}]
        progress={'version':1,'favorites':['FMA15900'],'bookmarks':['FMA15900'],'history':[{'id':'legacy-result','date':1700000000000,'mode':'Examination','items':[{'target':'FMA15900','outcome':'correct'}]}]}
        page.evaluate("([f,p])=>{localStorage.setItem('bhms-exam-favorites',f);localStorage.setItem('human-atlas.learning.v1',p)}",[json.dumps(legacy),json.dumps(progress)])
        page.get_by_label('Preferred display name',exact=False).fill('Alice')
        page.get_by_label('Preferred display name',exact=False).press('Enter')
        expect(page.locator('[data-profile-id]')).to_be_visible()
        alice=page.locator('[data-profile-id]').get_attribute('data-profile-id')
        assert page.evaluate('key=>JSON.parse(localStorage.getItem(key))',profile_key(page,'bhms-exam-favorites'))==legacy
        assert page.evaluate('key=>JSON.parse(localStorage.getItem(key))',profile_key(page,'human-atlas.learning.v1'))==progress
        assert page.evaluate("JSON.parse(localStorage.getItem('bhms-exam-favorites'))")==legacy
        def manage():
            page.get_by_role('button',name='Study tools menu',exact=True).click()
            page.get_by_role('button',name='Manage local profiles',exact=True).click()
            expect(page.get_by_role('heading',name='Local profiles',exact=True)).to_be_visible()
        print('Legacy favorites and revision history migrated; originals retained.',flush=True)
        def assert_profile_contrast():
            ratios=page.evaluate("""()=>{
                const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
                const context=canvas.getContext('2d');
                const rgba=color=>{context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data];};
                const blend=(under,over)=>under.map((v,i)=>v*(1-over[3]/255)+over[i]*over[3]/255);
                const luminance=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;})
                    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
                return [...document.querySelectorAll('.profile-sheet [data-slot=sheet-title],.profile-sheet [data-slot=sheet-description],.profile-sheet label,.profile-sheet .profile-list span,.profile-sheet form button')].map(element=>{
                    let background=[255,255,255],chain=[];
                    for(let e=element;e;e=e.parentElement)chain.unshift(e);
                    for(const e of chain)background=blend(background,rgba(getComputedStyle(e).backgroundColor));
                    const foreground=blend(background,rgba(getComputedStyle(element).color));
                    const a=luminance(foreground),b=luminance(background);
                    return {text:element.textContent,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
                });
            }""")
            assert ratios and all(item['ratio']>=4.5 for item in ratios),ratios
        manage()
        assert_profile_contrast()
        page.keyboard.press('Escape')
        expect(page.get_by_role('button',name='Study tools menu',exact=True)).to_be_focused()
        page.get_by_role('button',name='Study tools menu',exact=True).click()
        page.get_by_role('button',name='Switch to night-study theme',exact=True).click()
        page.get_by_role('button',name='Study tools menu',exact=True).click()
        manage()
        assert_profile_contrast()
        page.get_by_label('Display name',exact=True).fill('Alice <local>')
        page.get_by_role('button',name='Save name',exact=True).click()
        expect(page.locator('.profile-greeting')).to_have_text(greeting('Alice <local>'))
        assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==alice
        manage()
        page.get_by_label('New local profile',exact=True).fill('Bob')
        page.get_by_role('button',name='Add local profile',exact=True).click()
        expect(page.locator('.profile-greeting')).to_have_text(greeting('Bob'))
        bob=page.locator('[data-profile-id]').get_attribute('data-profile-id')
        assert alice!=bob
        assert page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'bhms-exam-favorites')) is None
        assert page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'human-atlas.learning.v1')) is None
        page.reload(wait_until='domcontentloaded')
        complete_onboarding(page)
        assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==bob
        manage()
        page.get_by_role('button',name='Alice <local>',exact=False).click()
        expect(page.locator('.profile-greeting')).to_have_text(greeting('Alice <local>'))
        assert page.evaluate('key=>JSON.parse(localStorage.getItem(key))',profile_key(page,'human-atlas.learning.v1'))==progress
        # Exercise real learning writes and an unfinished examination per profile.
        page.goto(origin+'/?atlasDiagnostics',wait_until='domcontentloaded')
        complete_onboarding(page)
        page.wait_for_function('window.atlasRendering?.().complete!=null',timeout=120000)
        def study():
            page.get_by_role('button',name='Open system layers',exact=True).click()
            page.get_by_role('button',name='Study & Spotter',exact=True).click()
        study()
        page.get_by_role('button',name='Study cards',exact=True).click()
        page.get_by_label('Structure',exact=True).select_option('FMA9611')
        page.get_by_role('button',name='Favorite card',exact=True).click()
        page.get_by_role('button',name='Revision bookmark',exact=True).click()
        page.get_by_role('button',name='Spotter',exact=True).click()
        page.get_by_label('Mode',exact=True).select_option('Examination')
        page.get_by_label('Identification',exact=True).select_option('Typed')
        page.get_by_label('Questions',exact=True).fill('1')
        page.get_by_role('button',name='Start session',exact=True).click()
        page.get_by_label('Anatomical identification').fill('Alice draft answer')
        alice_draft=page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'human-atlas.spotter.v1'))
        alice_history_key=profile_key(page,'human-atlas.learning.v1')
        alice_history=page.evaluate('key=>JSON.parse(localStorage.getItem(key))',alice_history_key)
        assert 'FMA9611' in alice_history['favorites'] and 'FMA9611' in alice_history['bookmarks']
        page.get_by_role('button',name='Study tools menu',exact=True).press('Enter')
        page.get_by_role('button',name='Manage local profiles',exact=True).press('Enter')
        expect(page.get_by_role('dialog',name='Local profiles',exact=True)).to_be_visible()
        page.once('dialog',lambda dialog:dialog.dismiss())
        page.get_by_role('button',name='Bob',exact=False).click()
        assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==alice
        page.wait_for_function("document.querySelector('.profile-sheet')?.contains(document.activeElement)")
        page.keyboard.press('Escape')
        expect(page.get_by_role('button',name='Study tools menu',exact=True)).to_be_focused()
        expect(page.get_by_role('region',name='Anatomy learning')).to_be_visible()
        assert page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'human-atlas.spotter.v1'))==alice_draft
        # The examination shows Alice's structure in the viewer. The profile switch reuses the
        # catalogue's canvas and GPU resources but none of her viewer state.
        assert page.evaluate('window.atlasRendering().selectionBounds')!=None
        page.evaluate("()=>{document.querySelector('.scene canvas').dataset.previousProfile='alice';}")
        manage()
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Bob',exact=False).click()
        expect(page.locator('.profile-greeting')).to_have_text(greeting('Bob'))
        page.wait_for_function("()=>{const s=window.atlasRendering?.();return s&&s.complete!==null&&s.chunks.every(c=>c==='resident')&&s.renderFrame>0}",timeout=120000)
        viewer=page.evaluate("()=>({canvases:document.querySelectorAll('canvas').length,reused:document.querySelector('.scene canvas')?.dataset.previousProfile,lost:document.querySelector('.scene canvas').getContext('webgl2').isContextLost(),s:window.atlasRendering()})")
        assert viewer['canvases']==1 and viewer['reused']=='alice' and not viewer['lost'],viewer
        assert viewer['s']['selectionBounds'] is None and viewer['s']['maxVisibleOffset']==0 and viewer['s']['removed']==0,viewer
        expect(page.locator('.loading')).to_have_count(0)
        assert page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'human-atlas.spotter.v1')) is None
        study()
        expect(page.get_by_role('button',name='Resume session',exact=True)).to_have_count(0)
        expect(page.locator('.study-saved dd')).to_have_text(['0','0','0'])
        page.get_by_role('button',name='Practice',exact=True).click()
        page.get_by_label('Identification',exact=True).select_option('Typed')
        page.get_by_label('Questions',exact=True).fill('1')
        page.get_by_role('button',name='Start session',exact=True).click()
        page.get_by_label('Anatomical identification').fill('Bob draft answer')
        page.get_by_role('button',name='Pause and exit',exact=True).click()
        bob_draft=page.evaluate('key=>localStorage.getItem(key)',profile_key(page,'human-atlas.spotter.v1'))
        assert bob_draft!=alice_draft
        assert page.evaluate('key=>JSON.parse(localStorage.getItem(key))',alice_history_key)==alice_history
        manage()
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Alice <local>',exact=False).click()
        # A click initiates an async verified storage transaction. Reload only
        # after the UI acknowledges the selected identity.
        expect(page.locator('[data-profile-id]')).to_have_attribute('data-profile-id',alice)
        page.reload(wait_until='domcontentloaded')
        complete_onboarding(page)
        page.wait_for_function('window.atlasRendering?.().complete!=null',timeout=120000)
        study()
        expect(page.locator('.study-saved dd')).to_have_text([
            str(len(alice_history['bookmarks'])),str(len(alice_history['favorites'])),str(len(legacy))
        ])
        page.get_by_role('button',name='Resume session',exact=True).click()
        expect(page.get_by_label('Anatomical identification')).to_have_value('Alice draft answer')
        page.get_by_role('button',name='Pause and exit',exact=True).click()
        # Another tab may choose a different active profile without redirecting this tab's writes.
        print('Named profile drafts, confirmation, isolation and reload recovery passed.',flush=True)
        other=context.new_page()
        # The second tab also supports profile management when anatomy is unavailable.
        # Avoid a second full software-rendered scene for this storage ownership check.
        other.route('**/models/**',lambda route:route.abort())
        other.goto(origin,wait_until='domcontentloaded')
        complete_onboarding(other)
        other.get_by_role('button',name='Study tools menu',exact=True).click()
        other.get_by_role('button',name='Manage local profiles',exact=True).click()
        other.once('dialog',lambda dialog:dialog.accept())
        other.get_by_role('button',name='Bob',exact=False).click()
        expect(other.locator('[data-profile-id]')).to_have_attribute('data-profile-id',bob,timeout=30000)
        expect(other.locator('.profile-greeting')).to_have_text(greeting('Bob'))
        assert page.locator('[data-profile-id]').get_attribute('data-profile-id')==alice
        other.close()
        context.close()
        # A fresh context exercises the persistent guest path and denied storage recovery.
        guest_context=browser.new_context(viewport={'width':320,'height':568})
        guest=guest_context.new_page()
        guest.goto(origin,wait_until='domcontentloaded')
        complete_onboarding(guest)
        guest_id=guest.locator('[data-profile-id]').get_attribute('data-profile-id')
        guest.reload(wait_until='domcontentloaded')
        complete_onboarding(guest)
        assert guest.locator('[data-profile-id]').get_attribute('data-profile-id')==guest_id
        expect(guest.locator('.profile-greeting')).to_have_text(greeting())
        guest.evaluate("localStorage.setItem('human-atlas.profiles.v1','{broken')")
        guest.reload(wait_until='domcontentloaded')
        complete_onboarding(guest)
        assert guest.locator('[data-profile-id]').get_attribute('data-profile-id')==guest_id
        guest_context.close()
        migration_context=browser.new_context()
        migration=migration_context.new_page()
        migration.route('**/models/**',lambda route:route.abort())
        migration.goto(origin,wait_until='domcontentloaded')
        draft={'version':1,'session':{'id':'legacy-draft','mode':'Examination','typed':True,
            'questions':[{'target':'FMA15900','options':['FMA15900'],'answer':'legacy answer','flag':False,'checked':False}],
            'index':0,'deadline':1700000000000,'finished':False}}
        migration.evaluate("""([progress,draft])=>{
            localStorage.setItem('human-atlas.learning.v1',progress);
            sessionStorage.setItem('human-atlas.spotter.v1',draft);
            window.originalSetItem=Storage.prototype.setItem;
            Storage.prototype.setItem=function(key,value){
                if(key.startsWith('human-atlas.profile.v1.')&&key.endsWith('human-atlas.spotter.v1'))throw new DOMException('Full','QuotaExceededError');
                return originalSetItem.call(this,key,value);
            };
        }""",[json.dumps(progress),json.dumps(draft)])
        migration.get_by_role('button',name='Continue as guest',exact=True).click()
        expect(migration.get_by_role('alert')).to_be_visible()
        assert migration.evaluate("localStorage.getItem('human-atlas.profiles.v1')") is None
        assert migration.evaluate("Object.keys(localStorage).filter(key=>key.startsWith('human-atlas.profile.v1.')).length")==0
        assert migration.evaluate("JSON.parse(sessionStorage.getItem('human-atlas.spotter.v1'))")==draft
        assert migration.evaluate("JSON.parse(localStorage.getItem('human-atlas.learning.v1'))")==progress
        migration.evaluate('()=>{Storage.prototype.setItem=window.originalSetItem;}')
        migration.get_by_role('button',name='Continue as guest',exact=True).click()
        expect(migration.locator('[data-profile-id]')).to_be_visible()
        assert migration.evaluate('key=>JSON.parse(localStorage.getItem(key))',profile_key(migration,'human-atlas.spotter.v1'))==draft
        assert migration.evaluate('key=>JSON.parse(localStorage.getItem(key))',profile_key(migration,'human-atlas.learning.v1'))==progress
        migration_context.close()
        denied_context=browser.new_context()
        denied=denied_context.new_page()
        denied.add_init_script("Storage.prototype.setItem=function(){throw new DOMException('Full','QuotaExceededError')}")
        denied.goto(origin,wait_until='domcontentloaded')
        denied.get_by_role('button',name='Continue as guest',exact=True).click()
        expect(denied.get_by_role('alert')).to_be_visible()
        denied.get_by_role('button',name='Continue for this visit',exact=True).click()
        expect(denied.locator('[data-atlas-entry="viewer"]')).to_be_visible()
        # Release this full software-rendered viewer (it loads the whole model) before the
        # presentation checks; left open, it competes for the main thread on hosted runners.
        denied_context.close()
        # Clinical Immersion Phase 7 presentation: welcome and profile manager at the
        # eight reference viewports in both themes. Geometry is irrelevant here.
        long_name='Alexandria Catherine Montgomery-Wellington Smythe'
        for theme,motion in (('day','reduce'),('night','reduce'),('day','no-preference'),('night','no-preference')):
            ui_context=browser.new_context(viewport={'width':1440,'height':900},reduced_motion=motion)
            ui_context.add_init_script("if(!localStorage.getItem('bhms-theme'))localStorage.setItem('bhms-theme','%s')"%theme)
            ui=ui_context.new_page()
            ui.route('**/models/**',lambda route:route.abort())
            ui.goto(origin,wait_until='domcontentloaded')
            expect(ui.get_by_role('heading',name='Welcome to Human Atlas',exact=True)).to_be_visible()
            assert ('night' in (ui.locator('html').get_attribute('class') or ''))==(theme=='night')
            for width,height in REFERENCE_VIEWPORTS:
                ui.set_viewport_size({'width':width,'height':height})
                label=f'welcome {width}x{height} {theme} {motion}'
                wait_surface_settled(ui,'.profile-welcome')
                audit_surface(ui,'.welcome-bar',label)
                audit_surface(ui,'.welcome-form',label)
                audit_surface(ui,'.welcome-intro',label)
            field=ui.get_by_label('Preferred display name',exact=False)
            assert_focus_ring(ui,field,'welcome name '+theme)
            ui.keyboard.press('Tab')
            expect(ui.get_by_role('button',name='Start exploring',exact=True)).to_be_focused()
            assert_focus_ring(ui,ui.get_by_role('button',name='Start exploring',exact=True),'welcome primary '+theme)
            field.fill(long_name)
            assert len(field.input_value())==40
            field.press('Enter')
            expect(ui.locator('[data-atlas-entry="viewer"]')).to_be_visible()
            def open_manager():
                direct=ui.get_by_role('button',name='Manage local profiles',exact=True)
                if not direct.first.is_visible():
                    ui.get_by_role('button',name='Study tools menu',exact=True).click()
                ui.get_by_role('button',name='Manage local profiles',exact=True).first.click()
                expect(ui.get_by_role('dialog',name='Local profiles')).to_be_visible()
            # A second, inactive profile for the list. Switching itself (create, select,
            # confirm, remount) is covered by the flow above; each switch remounts the
            # software-rendered viewer, which blocks a hosted runner's main thread for
            # seconds, so this presentation block adds the profile without switching.
            ui.evaluate("""()=>{const key='human-atlas.profiles.v1',registry=JSON.parse(localStorage.getItem(key));
                registry.profiles.push({id:crypto.randomUUID(),displayName:'Bob',kind:'local',createdAt:new Date().toISOString()});
                localStorage.setItem(key,JSON.stringify(registry));}""")
            ui.reload(wait_until='domcontentloaded')
            complete_onboarding(ui)
            expect(ui.locator('.profile-greeting')).to_have_text(greeting(long_name[:40]))
            record_entry_frames(ui,'.profile-sheet')
            open_manager()
            wait_surface_settled(ui,'.profile-sheet')
            frames=entry_frames(ui)
            if motion=='reduce':
                # Reduced motion: visible and in place from the first frame, whatever the frame timing.
                assert frames and all(f['translate'] in ('none','0px') and f['opacity']=='1' for f in frames if f['starting']),frames
            sheet=ui.locator('.profile-sheet')
            assert_tab_contained(ui,'.profile-sheet',f'profile sheet focus {theme} {motion}')
            # Deletion is intentionally not part of Phase 7: no control may remove a profile.
            names=sheet.get_by_role('button').all_inner_texts()+[b.get_attribute('aria-label') or '' for b in sheet.get_by_role('button').all()]
            assert not any(word in n.lower() for n in names for word in ('delete','remove')),names
            for width,height in REFERENCE_VIEWPORTS:
                ui.set_viewport_size({'width':width,'height':height})
                wait_surface_settled(ui,'.profile-sheet')
                label=f'profile sheet {width}x{height} {theme} {motion}'
                audit_surface(ui,'.profile-sheet',label)
                rows=ui.evaluate("""()=>[...document.querySelectorAll('.profile-sheet .profile-list [data-slot=button]')].map(row=>{
                    const r=row.getBoundingClientRect(),name=row.querySelector('.profile-name'),chip=row.querySelector('.profile-current')?.getBoundingClientRect();
                    return {text:name.textContent,title:name.title,truncated:name.scrollWidth>name.clientWidth,inside:!chip||(chip.left>=r.left&&chip.right<=r.right+0.5),pressed:row.getAttribute('aria-pressed')};})""")
                assert all(row['inside'] for row in rows),(label,rows)
                long=[row for row in rows if row['text'].startswith('Alexandria')]
                assert long and long[0]['title']==long_name[:40],(label,rows)
                assert [row['pressed'] for row in rows].count('true')==1,(label,rows)
            # A phone keyboard shrinks the sheet; the focused field stays in view.
            ui.set_viewport_size({'width':390,'height':844})
            ui.evaluate("document.documentElement.style.setProperty('--keyboard-inset','336px')")
            new_field=ui.get_by_label('New local profile',exact=True)
            new_field.focus()
            new_field.evaluate("e=>e.scrollIntoView({block:'nearest'})")
            box=new_field.bounding_box()
            assert box['y']>=0 and box['y']+box['height']<=844-336+1,box
            assert_focus_ring(ui,new_field,'new profile field '+theme)
            ui.evaluate("document.documentElement.style.removeProperty('--keyboard-inset')")
            # The About sheet is the other modal sheet; it gets the same containment.
            # The viewport changes above re-render the canvas; Base UI unmounts the sheet on an
            # animation frame, which waits behind those frames on the software GPU (HANDOFF.md H2).
            wait_for_gpu_idle(ui)
            ui.keyboard.press('Escape')
            expect(ui.get_by_role('dialog',name='Local profiles')).to_have_count(0)
            ui.set_viewport_size({'width':1440,'height':900})
            if not ui.get_by_role('button',name='About this atlas',exact=True).first.is_visible():
                ui.get_by_role('button',name='Study tools menu',exact=True).click()
            ui.get_by_role('button',name='About this atlas',exact=True).first.click()
            wait_surface_settled(ui,'.about-sheet')
            assert_tab_contained(ui,'.about-sheet',f'about sheet focus {theme} {motion}')
            wait_for_gpu_idle(ui)
            ui.keyboard.press('Escape')
            expect(ui.locator('.about-sheet')).to_have_count(0)
            ui_context.close()
        print('Phase 7 welcome and profile manager: 8 viewports x 2 themes, reduced motion on and off, settled sheet, entry frames, back-to-back Tab containment, fit, 44px targets, AA contrast, focus rings, long names, single current row, no delete control, keyboard inset.',flush=True)
        print('Profiles passed: onboarding viewports, names, guest persistence, legacy history/draft migration, interrupted migration retry, registry backup, exam isolation, cross-tab ownership and unavailable storage.',flush=True)
    except Exception:
        for c in browser.contexts:
            for p in c.pages:
                try:
                    print('Profile failure:',p.url,p.evaluate("""()=>({ready:document.readyState,
                        entry:document.querySelector('[data-atlas-entry]')?.dataset,
                        registry:localStorage.getItem('human-atlas.profiles.v1'),
                        alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent),
                        dialogs:[...document.querySelectorAll('[role=dialog]')].map(e=>e.textContent),
                        geometry:window.atlasRendering?.()?.chunks})"""),flush=True)
                except Exception as error: print('Profile page unavailable:',str(error),flush=True)
        raise
    browser.close()
    # Close and relaunch Chromium against an actual persistent browser directory.
    with tempfile.TemporaryDirectory(prefix='atlas-profile-restart-') as directory:
        identity=None
        for attempt in range(2):
            persistent=pw.chromium.launch_persistent_context(directory,executable_path=os.getenv('CHROMIUM_PATH'),
                viewport={'width':390,'height':844},service_workers='block',
                args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            resumed=persistent.pages[0]
            # This isolates profile persistence from GPU/geometry availability.
            resumed.route('**/models/**',lambda route:route.abort())
            resumed.goto(origin,wait_until='domcontentloaded')
            if attempt==0:
                resumed.get_by_label('Preferred display name',exact=False).fill('Restart profile')
                resumed.get_by_label('Preferred display name',exact=False).press('Enter')
                expect(resumed.locator('[data-profile-id]')).to_be_visible()
                identity=resumed.locator('[data-profile-id]').get_attribute('data-profile-id')
            else:
                expect(resumed.locator('.profile-greeting')).to_have_text(greeting('Restart profile'))
                assert resumed.locator('[data-profile-id]').get_attribute('data-profile-id')==identity
            persistent.close()
        print('Actual browser process restart retained the local profile identity and name.',flush=True)
