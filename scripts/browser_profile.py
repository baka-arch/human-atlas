"""Enter through real onboarding and resolve profile-scoped fixture keys."""
import re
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


def greeting(name=''):
    """Header greeting for a local profile: device-clock salutation, then the display name when there is one."""
    pattern=r'^Good (morning|afternoon|evening)'+((', '+re.escape(name)) if name else '')+'$'
    return re.compile(pattern)


SURFACE_AUDIT = """(selector)=>{
    const root=document.querySelector(selector);
    if(!root)return {missing:true};
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const context=canvas.getContext('2d');
    const rgba=color=>{context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data];};
    const blend=(under,over)=>under.map((v,i)=>v*(1-over[3]/255)+over[i]*over[3]/255);
    const luminance=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const shown=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden';};
    const problems=[];
    const bounds=root.getBoundingClientRect();
    if(bounds.left<-0.5||bounds.right>innerWidth+0.5)problems.push({outside:[bounds.left,bounds.right,innerWidth]});
    if(root.scrollWidth>root.clientWidth+1)problems.push({overflowX:root.scrollWidth-root.clientWidth});
    for(const e of root.querySelectorAll('button,input,a[href]')){
        if(!shown(e))continue;
        const r=e.getBoundingClientRect();
        if(r.height<43.5||r.width<43.5)problems.push({target:e.getAttribute('aria-label')||e.textContent.trim()||e.id,w:r.width,h:r.height});
        if(r.right>bounds.right+0.5||r.left<bounds.left-0.5)problems.push({clipped:e.textContent.trim()||e.id});
    }
    for(const e of root.querySelectorAll('h1,h2,h3,p,label,button,input,[data-slot=sheet-title],[data-slot=sheet-description],.profile-name,.profile-current,.account-badge')){
        if(!shown(e)||!(e.textContent.trim()||e.value))continue;
        let background=[255,255,255];const chain=[];
        for(let n=e;n;n=n.parentElement)chain.unshift(n);
        for(const n of chain)background=blend(background,rgba(getComputedStyle(n).backgroundColor));
        const foreground=blend(background,rgba(getComputedStyle(e).color));
        const a=luminance(foreground),b=luminance(background),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        if(ratio<4.5)problems.push({contrast:(e.textContent.trim()||e.value).slice(0,40),ratio:Math.round(ratio*100)/100});
    }
    return {problems,overflowPage:document.documentElement.scrollWidth>innerWidth};
}"""

REFERENCE_VIEWPORTS=[(1440,900),(1280,768),(834,1112),(768,1024),(390,844),(844,390),(800,360),(320,568)]


def audit_surface(page,selector,label):
    """Viewport fit, 44px targets, no sideways overflow and AA text contrast for one surface."""
    result=page.evaluate(SURFACE_AUDIT,selector)
    assert not result.get('missing'),(label,'missing',selector)
    assert not result['problems'] and not result['overflowPage'],(label,result)


def assert_focus_ring(page,locator,label):
    locator.focus()
    style=page.evaluate("""e=>{const s=getComputedStyle(e);return {style:s.outlineStyle,width:parseFloat(s.outlineWidth)}}""",locator.element_handle())
    assert style['style']!='none' and style['width']>=2,(label,style)


def wait_surface_settled(page,selector,timeout=15000):
    """Wait until a surface has left any Base UI starting/ending state and it and its descendants finished their transitions."""
    page.wait_for_function("""(selector)=>{const e=document.querySelector(selector);
        return !!e&&!e.hasAttribute('data-starting-style')&&!e.hasAttribute('data-ending-style')
            &&getComputedStyle(e).opacity==='1'
            // Finite transitions in the subtree too (theme colour changes, hover); infinite spinners never settle.
            &&e.getAnimations({subtree:true}).every(a=>a.playState!=='running'||a.effect?.getTiming().iterations===Infinity);}""",
        arg=selector,timeout=timeout)


def record_entry_frames(page,selector):
    """Record the computed entry state of a surface on every mutation until it settles."""
    page.evaluate("""(selector)=>{window.__entryFrames=[];
        const observer=new MutationObserver(()=>{const e=document.querySelector(selector);
            if(!e)return;const s=getComputedStyle(e);
            window.__entryFrames.push({starting:e.hasAttribute('data-starting-style'),translate:s.translate,opacity:s.opacity});});
        observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-starting-style','data-open']});
        window.__entryObserver=observer;}""",selector)


def entry_frames(page):
    return page.evaluate("()=>{window.__entryObserver?.disconnect();return window.__entryFrames||[]}")


def assert_tab_contained(page,selector,label,presses=24):
    """Back-to-back Tab and Shift+Tab (no wait between keys) must never leave a modal surface."""
    for key in ['Tab']*presses+['Shift+Tab']*presses:
        page.keyboard.press(key)
        where=page.evaluate("""(selector)=>{const a=document.activeElement;
            return {inside:!!a&&!!a.closest(selector),tag:a?.tagName,name:(a?.getAttribute('aria-label')||a?.textContent||'').trim().slice(0,40)}}""",selector)
        assert where['inside'],(label,key,where)
