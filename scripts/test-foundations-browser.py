"""Clinical Immersion Phase 1 fitting, opaque chrome and audio fallback regression."""
from pathlib import Path
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright
from browser_profile import complete_onboarding

origin = sys.argv[1].rstrip('/')
# Report every failed contract rather than hiding later layout issues behind the first one.
failures = []


def check(condition, message):
    if not condition:
        failures.append(message)
        print(message,flush=True)


# Range boxes measure glyph layout, even when CSS has clipped the element.
FIT = """element => {
    const outer = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].every(rect => (
        rect.left >= outer.left - 1 && rect.right <= outer.right + 1 &&
        rect.top >= outer.top - 1 && rect.bottom <= outer.bottom + 1
    ));
}"""
OPAQUE = """nodes => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    return nodes.filter(node => node.getClientRects().length && getComputedStyle(node).visibility==='visible')
      .filter(node => {
        const style = getComputedStyle(node);
        context.clearRect(0,0,1,1);
        context.fillStyle = style.backgroundColor;
        context.fillRect(0,0,1,1);
        return context.getImageData(0,0,1,1).data[3] !== 255 ||
            style.backdropFilter !== 'none';
      }).map(node=>[node.className,getComputedStyle(node).backgroundColor,getComputedStyle(node).backdropFilter]);
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for width,height,touch in [(1440,900,False),(834,1112,True),(390,844,True),
                               (844,390,True),(320,640,True)]:
        context = browser.new_context(viewport={'width':width,'height':height},
                                      has_touch=touch,reduced_motion='reduce',
                                      service_workers='block')
        context.add_init_script("""localStorage.setItem('atlas-quality','Low');
        window.AudioContext = class {
             constructor(){throw new Error('Audio unavailable test fixture');}
        };""")
        page = context.new_page()
        page.goto(origin,wait_until='domcontentloaded')
        complete_onboarding(page)
        expect(page.locator('.loading')).to_have_count(0,timeout=120000)
        page.evaluate('document.fonts.ready')
        for theme in ('day','night'):
            label = f'{width}×{height} {theme}'

            def button(name):
                return page.get_by_role('button',name=name,exact=True)

            def show_tools_for(name):
                if not button(name).is_visible():
                    button('Study tools menu').click()

            if theme=='night':
                show_tools_for('Switch to night-study theme')
                button('Switch to night-study theme').click()
                expect(page.locator('html')).to_have_class('night')
                if page.locator('.tools-menu').is_visible():
                    button('Study tools menu').click()

            nav = page.get_by_role('navigation',name='Main navigation')
            button('Explore').press('Enter')
            expect(button('Explore')).to_have_attribute('aria-current','page')
            sections = nav.get_by_role('button')
            assert sections.all_inner_texts() == ['Explore','Clinical','Materia Medica','Study']
            boxes = [item.bounding_box() for item in sections.all()]
            for box in boxes:
                check(box is not None and box['width']>=44 and box['height']>=44,label+' navigation target')
            nav_box = nav.bounding_box()
            shell = page.locator('.app-shell').bounding_box()
            if height<=600 and width>height:
                check(shell['width']==72 and shell['height']==height,label+' landscape rail bounds')
                search_btn = button('Search anatomy')
                search_btn.focus()
                expect(search_btn).to_be_focused()
                rail_fit = search_btn.evaluate("""btn => {
                    const b = btn.getBoundingClientRect();
                    const s = btn.querySelector('svg').getBoundingClientRect();
                    const l = btn.querySelector('span').getBoundingClientRect();
                    const nav = document.querySelector('.shell-nav').getBoundingClientRect();
                    const act = document.querySelector('.shell-actions').getBoundingClientRect();
                    return {
                        w: b.width, h: b.height,
                        gap: l.top - s.bottom,
                        insideX: l.left >= b.left + 3 && l.right <= b.right - 3,
                        insideY: s.top >= b.top + 3 && l.bottom <= b.bottom - 3,
                        navClear: nav.bottom <= act.top + 0.5
                    };
                }""")
                check(rail_fit['w']>=44 and rail_fit['h']>=44 and rail_fit['gap']>=1
                      and rail_fit['insideX'] and rail_fit['insideY'] and rail_fit['navClear'],
                      f'{label} landscape rail search layout: {rail_fit}')
            elif width<768:
                check(shell['height']==52 and nav_box['y']+nav_box['height']==height,label+' phone bars')
            else:
                check(nav_box['y']+nav_box['height']<=shell['height'],label+' top navigation')
                brand_right=page.locator('.identity h1').evaluate('el=>{const r=document.createRange();r.selectNodeContents(el);return r.getBoundingClientRect().right;}')
                check(brand_right+4<=nav_box['x'],label+' brand intersects main navigation')
                check(nav_box['x']+nav_box['width']<=page.locator('.shell-actions').bounding_box()['x']+1,
                      label+' navigation overlaps utilities')
            if os.getenv('ATLAS_PRIVATE_SCREENSHOTS'):
                folder = Path(os.environ['ATLAS_PRIVATE_SCREENSHOTS'])
                folder.mkdir(parents=True,exist_ok=True)
                page.screenshot(path=folder/f'{width}x{height}-{theme}.png',animations='disabled')
            # Opening and closing the tools menu must not move the tabs or the remaining bar controls.
            trigger = button('Study tools menu')
            if trigger.is_visible():
                bar = "()=>[...document.querySelectorAll('.shell-nav button,.shell-actions > button,.shell-audio')].map(el=>{const r=el.getBoundingClientRect();return [Math.round(r.x*2)/2,Math.round(r.y*2)/2,Math.round(r.width*2)/2]})"
                closed = page.evaluate(bar)
                trigger.click()
                expect(page.locator('.tools-menu')).to_be_visible()
                opened = page.evaluate(bar)
                check(opened==closed,f'{label} bar shifts when the tools menu opens: {closed} -> {opened}')
                trigger.click()
                expect(page.locator('.tools-menu')).to_have_count(0)
                check(page.evaluate(bar)==closed,f'{label} bar shifts when the tools menu closes')
                button('Explore').focus()
            page.keyboard.press('Tab')
            expect(button('Clinical')).to_be_focused()
            page.keyboard.press('/')
            expect(page.get_by_role('combobox')).to_be_focused()
            if width<768 and not (height<=600 and width>height):
                search_clear = page.locator('.search-panel').evaluate("""panel => {
                    const p = panel.getBoundingClientRect();
                    const bar = document.querySelector('.app-shell').getBoundingClientRect();
                    const close = panel.querySelector('[aria-label="Close search"]');
                    const c = close.getBoundingClientRect();
                    const hit = document.elementFromPoint(c.left + c.width/2, c.top + c.height/2);
                    return {
                        panelTop: p.top, barBottom: bar.bottom,
                        closeW: c.width, closeH: c.height,
                        closeHit: Boolean(hit && close.contains(hit))
                    };
                }""")
                check(search_clear['panelTop'] >= search_clear['barBottom']
                      and search_clear['closeW']>=44 and search_clear['closeH']>=44
                      and search_clear['closeHit'],
                      f'{label} search-panel focus-within header overlap: {search_clear}')
            page.keyboard.press('Escape')
            expect(page.get_by_role('combobox')).to_have_count(0)
            button('Materia Medica').press('Enter')
            expect(page.get_by_role('region',name='Remedy index')).to_be_visible()
            button('Study').press('Enter')
            expect(page.get_by_role('region',name='Anatomy learning')).to_be_visible()
            expect(button('Study')).to_have_attribute('aria-current','page')
            button('Explore').press('Enter')
            expect(page.get_by_role('region',name='Anatomy learning')).to_have_count(0)

            greeting = page.locator('.profile-greeting')
            if greeting.is_visible():
                check(greeting.evaluate(FIT),label+' profile greeting clips')
            check(greeting.evaluate("""greeting=>{
              const range=document.createRange();
              range.selectNodeContents(greeting);
              const lines=[...range.getClientRects()];
              return [...document.querySelectorAll('.top-actions button')].every(button=>{
                const box=button.getBoundingClientRect();
                return !box.width || lines.every(line=>line.right<=box.left || box.right<=line.left ||
                    line.bottom<=box.top || box.bottom<=line.top);
              });
            }"""),label+' eyebrow overlaps a tool control')
            if width<768:
                check(page.locator('.scene-caption').evaluate(FIT),label+' caption text clips')
                # Phase 3: the portrait controls are a stack at the right edge; the caption sits clear of it.
                check(page.locator('.scene-caption').evaluate("""caption=>{
                    const a=caption.getBoundingClientRect(), b=document.querySelector('.bottom-dock').getBoundingClientRect();
                    return !a.width || a.right+4<=b.left || b.right+4<=a.left || a.bottom+4<=b.top || b.bottom+4<=a.top;
                }"""),label+' caption intersects the dock')

            opened_layers = not page.locator('.layer-presets').is_visible()
            if opened_layers:
                button('Open system layers').click()
            track = page.locator('.layer-presets')
            expect(track.get_by_role('button',name='Organs')).to_be_visible()
            for preset in track.get_by_role('button').all():
                name = preset.inner_text()
                check(preset.evaluate(FIT),f'{label} {name} text clips')
                check(preset.evaluate("""button=>{
                    const track=button.parentElement.getBoundingClientRect(), box=button.getBoundingClientRect();
                    return box.left>=track.left && box.right<=track.right+1 &&
                        box.top>=track.top && box.bottom<=track.bottom+1;
                }"""),f'{label} {name} extends past its track')
                if touch:
                    box=preset.bounding_box()
                    check(box['width']>=44 and box['height']>=44,f'{label} {name} lost a 44px touch target')
            affected = page.locator('.glass').evaluate_all(OPAQUE)
            check(not affected,f'{label} explorer surfaces: {affected}')
            if opened_layers:
                button('Close systems').click()

            button('Ambient study sound').click()
            button('Soft rain').click()
            error = page.get_by_text('audio unavailable',exact=True)
            expect(error).to_be_visible()
            ratio = error.evaluate(r"""message => {
                const rgb = value => value.match(/[\d.]+/g).slice(0,3).map(x=>Number(x)/255);
                const luminance = color => rgb(color).reduce((total,value,index) =>
                    total+[.2126,.7152,.0722][index]*(value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4),0);
                const row = message.closest('button');
                const background = getComputedStyle(row).backgroundColor;
                const fill = background==='rgba(0, 0, 0, 0)' ?
                    getComputedStyle(row.parentElement).backgroundColor : background;
                const values = [luminance(getComputedStyle(message).color),luminance(fill)];
                return (Math.max(...values)+.05)/(Math.min(...values)+.05);
            }""")
            check(ratio>=4.5,f'{label} audio error contrast {ratio:.2f}:1')
            button('Soft rain audio unavailable').click()
            button('Hide ambience widget').click()

            show_tools_for('Clinical')
            button('Clinical').click()
            page.locator('.disease-group').filter(has=page.get_by_role('heading',name='Urinary Bladder',exact=True)).get_by_role('button').first.click()
            for name in ('Quiz Mode','Exit Quiz Mode'):
                quiz = button(name)
                quiz.scroll_into_view_if_needed()
                expect(quiz).to_be_visible()
                check(quiz.evaluate(FIT),f'{label} {name} clips')
                placement = quiz.evaluate("""button=>{
                    const node=[...button.childNodes].find(child=>child.nodeType===Node.TEXT_NODE && child.textContent.trim());
                    const range=document.createRange();range.selectNodeContents(node);
                    const lines=new Set([...range.getClientRects()].map(rect=>rect.top));
                    const group=button.closest('.clinical-intro-actions').getBoundingClientRect();
                    const row=button.closest('.clinical-intro-row').getBoundingClientRect();
                    const scroller=button.closest('.detail-scroll').getBoundingClientRect();
                    const box=button.getBoundingClientRect();
                    return {lines:lines.size, groupRight:group.right, rowRight:row.right,
                            top:box.top, bottom:box.bottom, scrollTop:scroller.top, scrollBottom:scroller.bottom};
                }""")
                check(placement['lines']==1 and placement['groupRight']<=placement['rowRight']+1
                      and placement['top']>=placement['scrollTop']-1 and placement['bottom']<=placement['scrollBottom']+1,
                      f'{label} {name} wraps or clips: {placement}')
                quiz.click()
            affected = page.locator('.glass').evaluate_all(OPAQUE)
            check(not affected,f'{label} clinical surfaces: {affected}')
            if height<=600 and width>height:
                # Short landscape: the rail utilities stay visible and unobstructed beside an open detail sheet.
                expect(page.locator('.detail-sheet')).to_be_visible()
                for name in ('Search anatomy','Ambient study sound','Study tools menu'):
                    control = button(name)
                    check(control.is_visible() and control.evaluate("""el=>{
                        const r=el.getBoundingClientRect();
                        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
                    }"""),f'{label} rail {name} hidden while a detail sheet is open')
                button('Study tools menu').click()
                expect(page.locator('.tools-menu')).to_be_visible()
                expect(page.locator('.detail-sheet')).to_be_visible()
                button('Study tools menu').click()
                expect(page.locator('.tools-menu')).to_have_count(0)
            page.keyboard.press('Escape')
            expect(page.locator('.detail-sheet')).to_have_count(0)
            print(f'{label}: audio error {ratio:.2f}:1',flush=True)
        context.close()

    # Laptop header: the title keeps its width beside the tools at and around the label
    # breakpoint, including the longest offline messages. Service workers are blocked for the
    # real "unavailable" status and allowed for the normal one.
    OFFLINE = '.desktop-tools button:has(> svg.lucide-wifi)'
    PAUSED = 'Offline setup paused. Close atlas tabs and reopen online to retry.'
    for width,workers in [(1360,'block'),(1366,'block'),(1366,'allow'),(1440,'block'),
                          (1441,'block'),(1441,'allow')]:
        context = browser.new_context(viewport={'width':width,'height':900},
                                      reduced_motion='reduce',service_workers=workers)
        context.add_init_script("localStorage.setItem('atlas-quality','Low');")
        page = context.new_page()
        page.goto(origin,wait_until='domcontentloaded')
        complete_onboarding(page)
        expect(page.locator('.loading')).to_have_count(0,timeout=120000)
        page.evaluate('document.fonts.ready')
        status = page.locator(OFFLINE)
        if workers=='block':
            expect(status).to_have_attribute('aria-label','Offline storage unavailable. Reopen online to retry.')
        else:
            expect(status).not_to_have_attribute('aria-label','Preparing offline support…',timeout=30000)
        for theme in ('day','night'):
            if theme=='night':
                page.get_by_role('button',name='Switch to night-study theme',exact=True).click()
                expect(page.locator('html')).to_have_class('night')
            states = ['online','offline'] + (['paused'] if workers=='block' else [])
            for state in states:
                if state=='offline':
                    context.set_offline(True)
                    expect(status.locator('[aria-live]')).to_have_text(re.compile('^Offline · '))
                if state=='paused':
                    # Layout probe for the longest worker message. Text nodes are edited in place so React keeps them.
                    status.evaluate("""(button,text)=>{
                        const nodes=[...button.querySelector('span').childNodes], saved=nodes.map(node=>node.data);
                        const name=button.getAttribute('aria-label'), title=button.title;
                        button.restore=()=>{nodes.forEach((node,i)=>{node.data=saved[i];});
                            button.setAttribute('aria-label',name);button.title=title;};
                        button.setAttribute('aria-label',text);button.title=text;
                        nodes.forEach((node,i)=>{node.data=i?'':text;});
                    }""",'Offline · '+PAUSED)
                label = f'header {width}px {workers} {theme} {state}'
                box = page.locator('.studio-header').evaluate("""(header,offline)=>{
                    const rect=node=>node.getBoundingClientRect();
                    const identity=header.querySelector('.identity'), tools=header.querySelector('.top-actions');
                    const text=node=>{const range=document.createRange();range.selectNodeContents(node);return [...range.getClientRects()];};
                    const title=header.querySelector('h1').firstChild;
                    const content=text(identity), status=header.querySelector(offline);
                    return {identity:rect(identity).width, titleLines:new Set(text(title).map(line=>Math.round(line.top))).size,
                            textRight:Math.max(...content.map(line=>line.right)), textBottom:Math.max(...content.map(line=>line.bottom)),
                            toolsLeft:Math.min(...[...header.querySelectorAll('.shell-nav button,.top-actions button')].filter(b=>b.offsetWidth).map(b=>rect(b).left)),
                            toolsRight:rect(tools).right, panelTop:rect(document.querySelector('.layers-panel')).top,
                            status:rect(status).width, name:status.getAttribute('aria-label'), title:status.title,
                            live:status.querySelector('[aria-live]').textContent, viewport:innerWidth};
                }""",OFFLINE)
                check(box['identity']>=200,f'{label} title block collapsed to {box["identity"]:.0f}px')
                check(box['titleLines']==1,f'{label} "Human Atlas" wraps to {box["titleLines"]} lines')
                check(box['textRight']<=box['toolsLeft']-8,f'{label} identity text runs into the tools: {box}')
                check(box['textBottom']<=box['panelTop']-8,f'{label} identity text reaches the Systems panel: {box}')
                check(box['toolsRight']<=box['viewport'],f'{label} tools leave the viewport: {box}')
                check(box['name']==box['title']==box['live'] and len(box['name'])>8,f'{label} offline message not exposed in full: {box}')
                if width<=1440:
                    check(box['status']<=46,f'{label} offline label did not collapse: {box["status"]:.0f}px')
                if state=='paused':
                    status.evaluate('button=>button.restore()')
                if state=='offline':
                    context.set_offline(False)
                    expect(status.locator('[aria-live]')).not_to_have_text(re.compile('^Offline · '))
            print(f'header {width}px {workers} {theme}: {box["identity"]:.0f}px title block',flush=True)
        context.close()

    # Short landscape 800×360 rail: verify rail bounds, Search icon/label fit, focus ring, and / search shortcut across themes.
    context = browser.new_context(viewport={'width':800,'height':360},
                                  has_touch=True,reduced_motion='reduce',
                                  service_workers='block')
    context.add_init_script("localStorage.setItem('atlas-quality','Low');")
    page = context.new_page()
    page.goto(origin,wait_until='domcontentloaded')
    complete_onboarding(page)
    expect(page.locator('.loading')).to_have_count(0,timeout=120000)
    page.evaluate('document.fonts.ready')
    for theme in ('day','night'):
        label = f'800×360 {theme}'
        if theme=='night':
            page.get_by_role('button',name='Study tools menu',exact=True).click()
            page.get_by_role('button',name='Switch to night-study theme',exact=True).click()
            expect(page.locator('html')).to_have_class('night')
            if page.locator('.tools-menu').is_visible():
                page.get_by_role('button',name='Study tools menu',exact=True).click()
        shell = page.locator('.app-shell').bounding_box()
        check(shell['width']==72 and shell['height']==360,label+' landscape rail bounds')
        search_btn = page.get_by_role('button',name='Search anatomy',exact=True)
        search_btn.focus()
        expect(search_btn).to_be_focused()
        rail_fit = search_btn.evaluate("""btn => {
            const b = btn.getBoundingClientRect();
            const s = btn.querySelector('svg').getBoundingClientRect();
            const l = btn.querySelector('span').getBoundingClientRect();
            const nav = document.querySelector('.shell-nav').getBoundingClientRect();
            const act = document.querySelector('.shell-actions').getBoundingClientRect();
            return {
                w: b.width, h: b.height,
                gap: l.top - s.bottom,
                insideX: l.left >= b.left + 3 && l.right <= b.right - 3,
                insideY: s.top >= b.top + 3 && l.bottom <= b.bottom - 3,
                navClear: nav.bottom <= act.top + 0.5
            };
        }""")
        check(rail_fit['w']>=44 and rail_fit['h']>=44 and rail_fit['gap']>=1
              and rail_fit['insideX'] and rail_fit['insideY'] and rail_fit['navClear'],
              f'{label} landscape rail search layout: {rail_fit}')
        page.keyboard.press('/')
        expect(page.get_by_role('combobox')).to_be_focused()
        page.keyboard.press('Escape')
        expect(page.get_by_role('combobox')).to_have_count(0)
        print(f'{label}: landscape rail search {rail_fit["w"]:.0f}×{rail_fit["h"]:.0f}, gap {rail_fit["gap"]:.1f}px',flush=True)
    context.close()
    browser.close()
assert not failures, '\n'+'\n'.join(failures)
