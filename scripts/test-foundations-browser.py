"""Clinical Immersion Phase 1 fitting, opaque chrome and audio fallback regression."""
import os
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

            greeting = page.locator('.profile-greeting')
            check(greeting.evaluate(FIT),label+' eyebrow text clips')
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
                check(page.locator('.scene-caption').evaluate("""caption=>
                    caption.getBoundingClientRect().bottom+4 <=
                      document.querySelector('.bottom-dock').getBoundingClientRect().top
                """),label+' caption intersects the dock')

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

            show_tools_for('Browse diseases')
            button('Browse diseases').click()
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
            page.keyboard.press('Escape')
            expect(page.locator('.detail-sheet')).to_have_count(0)
            print(f'{label}: audio error {ratio:.2f}:1',flush=True)
        context.close()
    browser.close()
assert not failures, '\n'+'\n'.join(failures)
