from browser_profile import complete_onboarding
"""Production smoke test. Serve dist and pass its URL. Requires Playwright and Chromium."""
import json
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright


def test_navigation(page, url):
    favorite = {"organ": "Stomach", "pathology": "Chronic Gastritis / Dyspepsia",
                "key": "Stomach::Chronic Gastritis / Dyspepsia"}
    # The worker, canvas and controls are real. Only the optional tool host is simulated.
    page.add_init_script("""
        window.atlasTestTools = new Map();
        document.modelContext = {registerTool(tool) { window.atlasTestTools.set(tool.name, tool); }};
    """)
    page.add_init_script("localStorage.setItem('bhms-exam-favorites', %s)" %
                         json.dumps(json.dumps([favorite])))
    page.goto(url)
    complete_onboarding(page)
    page.locator('canvas').wait_for()
    expect(page.locator('.loading')).to_have_count(0, timeout=90000)
    sheet = page.locator('.detail-sheet')
    isolate = sheet.get_by_role('button', name='Isolate structure')
    anatomy = sheet.get_by_role('tab', name='Anatomy', exact=True)

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def disease(organ):
        button('Browse diseases').click()
        group = page.locator('.disease-group').filter(has=page.get_by_role('heading', name=organ, exact=True))
        item = group.get_by_role('button').first
        pathology = item.locator('span').first.inner_text()
        item.click()
        expect(sheet.get_by_role('button', name=pathology, exact=False).first).to_have_attribute('aria-expanded', 'true')

    disease('Ear')
    expect(sheet).to_contain_text('Clinical study only.')
    expect(anatomy).to_be_disabled()
    expect(isolate).to_be_disabled()
    disease('Eye')
    anatomy.click()
    expect(sheet).to_contain_text('FMA12514, FMA12515')
    expect(sheet.locator('.member-list button')).to_have_count(17)
    disease('Urinary Bladder')
    anatomy.click()
    expect(sheet).to_contain_text('FMA15900')
    isolate.click()
    expect(sheet).to_have_class(re.compile('is-isolated'))
    # The isolated bladder is framed in the unobscured viewport at this desktop size.
    # React commits the sheet before the scene consumes its new state on RAF.
    page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    page.mouse.click(678, 420)
    expect(isolate).to_be_visible()
    expect(sheet).to_contain_text('FMA15900')

    button('Exam favorites').click()
    page.locator('.fav-row button').first.click()
    expect(sheet.get_by_role('button', name=favorite['pathology'], exact=False).first).to_have_attribute('aria-expanded', 'true')
    available = page.get_by_role('button', name='Search anatomy', exact=True)
    available.click()
    page.get_by_role('combobox').fill('femur')
    page.get_by_role('option').filter(has_text='2 pieces').first.click()
    expect(sheet.locator('.structure-title')).to_have_text('femur', ignore_case=True)
    expect(sheet.locator('.member-list button')).to_have_count(2)
    sheet.locator('.member-list button').first.click()
    expect(sheet.locator('.structure-meta')).to_contain_text('Selected pieces1')
    isolate.click()
    button('Assemble and reset').click()
    expect(page.locator('.detail-sheet[data-open]')).to_have_count(0)
    expect(page.locator('.explode-label output')).to_contain_text('0%')

    result = page.evaluate("""() => {
      const find = atlasTestTools.get('find_anatomy');
      const bladder = find.execute({query:'FMA15900'})[0];
      return atlasTestTools.get('inspect_anatomical_structure').execute({id:bladder.id});
    }""")
    assert result['id'] == 'FMA15900'
    expect(sheet).to_contain_text('FMA15900')
    sheet.get_by_role('tab', name='Clinical & Materia Medica').click()
    expect(sheet.locator('.clinical-intro')).to_contain_text('urinary bladder')
    button('Assemble and reset').click()
    print('Desktop disease, favorite, canvas, search, isolate/reset and WebMCP routes passed.', flush=True)
    button('Switch to night-study theme').click()
    for width, height in [(390, 844), (844, 390)]:
        page.set_viewport_size({'width': width, 'height': height})
        if width < 768:
            button('Study tools menu').click()
        disease('Ear')
        expect(isolate).to_be_disabled()
        expect(sheet).to_contain_text('Otitis Media & Ear Conditions')
        sheet.locator('[data-slot="sheet-close"]').click()
        print(f'{width}×{height} night theme navigation passed.', flush=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CHROMIUM_PATH'),
        args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    try:
        test_navigation(browser.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce'), sys.argv[1])
        print('Desktop, portrait and landscape clinical navigation passed.')
    finally:
        browser.close()
