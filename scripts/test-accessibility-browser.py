"""Keyboard, focus, persisted data, audio lifecycle and native Back on the production UI."""
import json
import os
import sys
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1].rstrip("/")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(reduced_motion="reduce", color_scheme="light")
    # Preserve real Audio elements and React lifecycles without contacting radio stations.
    page.add_init_script("""
      window.audioEvents = [];
      for (const method of ['play','pause','load']) {
        HTMLMediaElement.prototype[method] = function() {
          window.audioEvents.push([method,this.getAttribute('src')]);
          if(method==='play')return Promise.resolve();
        };
      }
    """)
    page.goto(origin + "/ATTRIBUTION.md")
    page.evaluate("localStorage.setItem('bhms-exam-favorites', '{}')")
    page.goto(origin, wait_until="domcontentloaded")
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    button("Exam favorites").click()
    expect(page.get_by_text("Nothing starred yet", exact=False)).to_be_visible()
    page.keyboard.press("Escape")
    expect(button("Exam favorites")).to_be_focused()
    record = {"organ":"Ear","key":"Ear::"}
    saved = json.dumps([None, {"key": "bad"}, record, record])
    page.evaluate("v=>localStorage.setItem('bhms-exam-favorites',v)", saved)
    page.reload(wait_until="domcontentloaded")
    button("Exam favorites").click()
    expect(page.locator(".fav-row")).to_have_count(1)
    button("Close exam favorites").press("Enter")
    expect(button("Exam favorites")).to_be_focused()

    for theme in ("day","night"):
        if theme == "night":
            button("Switch to night-study theme").click()
        for width,height in [(1440,900),(390,844),(844,390)]:
            page.set_viewport_size({"width":width,"height":height})
            menu = button("Study tools menu")
            mobile_menu = menu.is_visible()
            if mobile_menu:
                menu.press("Enter")
            opener = button("Browse diseases")
            opener.press("Space")
            first = page.locator(".disease-group button").first
            first.press("Enter")
            row = page.locator(".clinical-disclosure").first
            trigger = row.locator('[data-slot="accordion-trigger"]')
            favorite = row.get_by_role("button", name="Favorite ", exact=False)
            expect(trigger).to_have_attribute("aria-expanded","true")
            expect(trigger.locator("button")).to_have_count(0)
            trigger.press("Space")
            expect(trigger).to_have_attribute("aria-expanded","false")
            page.keyboard.press("Tab")
            expect(favorite).to_be_focused()
            favorite.press("Enter")
            expect(favorite).to_have_attribute("aria-pressed","true")
            expect(trigger).to_have_attribute("aria-expanded","false")
            favorite.press("Space")
            expect(favorite).to_have_attribute("aria-pressed","false")
            page.keyboard.press("Shift+Tab")
            expect(trigger).to_be_focused()
            trigger.press("Enter")
            expect(trigger).to_have_attribute("aria-expanded","true")
            page.keyboard.press("Escape")
            expect(menu if mobile_menu else opener).to_be_focused()
            print(f"{theme} {width}x{height} keyboard controls and focus passed", flush=True)

    page.set_viewport_size({"width":1440,"height":900})
    button("Ambient study sound").click()
    button("Soft rain").click()
    button("Library").click()
    events = page.evaluate("audioEvents")
    assert [event[0] for event in events] == ["play","pause","load","play"], events
    assert events[0][1] == events[1][1] and "somafm.com" in events[-1][1], events
    button("Hide ambience widget").click()
    expect(button("Ambient study sound")).to_be_focused()
    page.go_back(wait_until="domcontentloaded")
    expect(page).to_have_url(origin + "/ATTRIBUTION.md")
    print("Storage recovery, stream replacement and browser Back passed")
    browser.close()
