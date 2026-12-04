"""Enter through real onboarding and resolve profile-scoped fixture keys."""
from playwright.sync_api import expect


def complete_onboarding(page):
    entry=page.locator('[data-atlas-entry]')
    expect(entry).to_be_visible(timeout=30000)
    if entry.get_attribute('data-atlas-entry')=='welcome':
        page.get_by_role('button',name='Continue as guest',exact=True).click()
    expect(page.locator('[data-atlas-entry="viewer"]')).to_be_visible()


def profile_key(page,logical):
    profile_id=page.locator('[data-profile-id]').get_attribute('data-profile-id')
    assert profile_id, 'Expected an active local profile'
    return f'human-atlas.profile.v1.{profile_id}.{logical}'
