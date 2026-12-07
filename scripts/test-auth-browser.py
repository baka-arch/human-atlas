"""Run against a configured build with an entirely intercepted HTTPS origin and auth server."""
import base64
import hashlib
import json
import mimetypes
import os
import sys
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright, expect
from browser_profile import complete_onboarding, profile_key, audit_surface, assert_focus_ring, REFERENCE_VIEWPORTS, wait_surface_settled, assert_tab_contained

root = Path(sys.argv[1]).resolve()
origin = 'https://pilot.example.org'
api = 'https://atlasfixture.supabase.co'
user = {'id':'5aeb4321-f527-4902-9d34-3d1f53ad881d', 'email':'student@example.org',
        'email_confirmed_at':'2026-01-01T00:00:00Z'}
calls = []
challenge = []
callbacks = []

def respond(route):
    req = route.request
    url = urlsplit(req.url)
    if req.url.startswith(origin + '/'):
        path = root / (url.path.lstrip('/') or 'index.html')
        if root not in path.resolve().parents or not path.is_file() or url.path.endswith(('.gz','.bin')):
            route.abort()
        else:
            route.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
        return
    if not req.url.startswith(api + '/auth/v1/'):
        route.abort()
        return
    path = url.path.split('/')[-1]
    if path == 'authorize':
        params = parse_qs(url.query)
        redirect = urlsplit(params['redirect_to'][0])
        assert params['provider'] == ['google'] and redirect.netloc == 'pilot.example.org' and redirect.path == '/'
        assert parse_qs(redirect.query)['sb_flow_id']
        assert params['code_challenge_method'][0].lower() == 's256'
        challenge.append(params['code_challenge'][0])
        callbacks.append(params['redirect_to'][0]+'&code=fixture-grant')
        route.fulfill(content_type='text/html',body='<a href="'+params['redirect_to'][0]+'&amp;code=fixture-grant">Return to Atlas</a>')
        return
    calls.append(path)
    assert req.headers.get('apikey') == 'sb_publishable_atlas_test'
    if path == 'otp':
        assert req.post_data_json['email'] == user['email'] and req.post_data_json['create_user'] is False
    if path == 'user':
        assert req.headers['authorization'] == 'Bearer test-access'
    if path == 'verify':
        assert req.post_data_json['token'] == '654321' and req.post_data_json['type'] == 'email'
    if path == 'token':
        data = req.post_data_json
        assert data['auth_code'] == 'fixture-grant'
        digest = hashlib.sha256(data['code_verifier'].encode()).digest()
        assert base64.urlsafe_b64encode(digest).decode().rstrip('=') == challenge[-1]
    assert path in ('verify','token','user','otp','logout')
    session = {'access_token':'test-access','token_type':'bearer','refresh_token':'test-refresh',
               'expires_in':3600,'expires_at':int(time.time())+3600,'user':user}
    body = session if path in ('token','verify') else user if path == 'user' else {}
    route.fulfill(json=body)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chromium',executable_path=os.getenv('CHROMIUM_PATH'),
                                 args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    context = browser.new_context(service_workers='block',viewport={'width':390,'height':844})
    context.route('**/*',respond)
    page = context.new_page()
    def manage():
        complete_onboarding(page)
        page.get_by_role('button',name='Study tools menu',exact=True).click()
        page.get_by_role('button',name='Manage local profiles',exact=True).click()
    def signed():
        expect(page.get_by_text('Signed in as '+user['email'],exact=True)).to_be_visible()
        assert page.evaluate("""()=>![localStorage,sessionStorage].some(s=>
        Object.values(s).some(v=>v.includes('test-access')||v.includes('test-refresh')))""")
    page.goto(origin+'/?code=unsolicited')
    manage()
    assert 'token' not in calls
    page.get_by_label('Email address').fill(user['email'])
    page.get_by_role('button',name='Send email code').click()
    page.get_by_label('One-time code').fill('654321')
    page.get_by_role('button',name='Verify code').click()
    signed()
    held=[]
    prior_user=dict(user)
    def hold_identity(route):
        held.append(route)
    page.route(api+'/auth/v1/user',hold_identity)
    page.evaluate("window.dispatchEvent(new Event('online'))")
    expect(page.get_by_text('Checking saved session')).to_be_visible()
    page.get_by_role('button',name='Sign out or switch account').click()
    expect(page.get_by_role('button',name='Continue with Google')).to_be_enabled()
    assert len(held)==1
    held[0].fulfill(json=prior_user)
    page.unroute(api+'/auth/v1/user',hold_identity)
    expect(page.get_by_text('Signed in as '+prior_user['email'],exact=True)).to_have_count(0)
    user['email']='second@example.org'
    page.get_by_role('button',name='Continue with Google').click()
    expect(page.get_by_text('Return to Atlas')).to_be_visible()
    page.goto(origin+'/?sb_flow_id=wrong&code=fixture-grant')
    manage()
    assert 'token' not in calls
    page.goto(callbacks[-1])
    page.wait_for_url(origin+'/',wait_until='domcontentloaded')
    manage()
    signed()
    page.goto(callbacks[-1])
    manage()
    expect(page.get_by_role('button',name='Send email code')).to_be_visible()
    assert calls.count('token') == 1 and calls.count('logout') == 1
    context.close()
    # The bridge is synthetic. Keep its records outside both browser storage APIs.
    context=browser.new_context(service_workers='block',viewport={'width':390,'height':844})
    context.route('**/*',respond)
    records={}
    launched=[]
    launch_url=[]
    def bridge(method,options):
        if method=='browse':
            launched.append(urlsplit(options['url']))
            return {}
        if method=='getLaunchUrl':
            return {'url':launch_url.pop()} if launch_url else {}
        if method=='clear':
            for name in ('session','pending','verifier'):
                records.pop(options['project']+'.'+name,None)
            return {}
        key=options['key']
        if method=='read': return {'value':records.get(key)}
        if options.get('value') is None: records.pop(key,None)
        else: records[key]=options['value']
        return {}
    context.expose_function('testVault',bridge)
    context.add_init_script("""window.androidBridge={};window.Capacitor={
      getPlatform:()=> 'android',
      PluginHeaders:[{name:'AtlasAuth',methods:['read','write','clear','browse'].map(name=>({name,rtype:'promise'}))},
        {name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},
        {name:'App',methods:['getLaunchUrl','getState'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])}],
      nativeCallback:(plugin,method,options,cb)=>{if(options.eventName==='appUrlOpen')window.deliverLink=cb;return 'test-listener';},
      nativePromise:async(plugin,method,opts)=>{
        if(plugin==='AtlasAuth'||method==='getLaunchUrl') return window.testVault(method,opts);
        if(plugin==='Preferences'){
          const key='fixture.pref.'+opts.key;
          if(method==='get')return {value:localStorage.getItem(key)};
          if(method==='set')localStorage.setItem(key,opts.value);
          if(method==='remove')localStorage.removeItem(key);
        }
        if(method==='getState')return {isActive:true};
        return {};
      }}""")
    page=context.new_page()
    page.goto(origin)
    manage()
    page.get_by_label('Email address').fill(user['email'])
    page.get_by_role('button',name='Send email code').click()
    page.get_by_label('One-time code').fill('654321')
    page.get_by_role('button',name='Verify code').click()
    signed()
    assert 'test-refresh' in records['atlasfixture.session']
    page.reload()
    manage()
    signed()
    page.get_by_role('button',name='Sign out or switch account').click()
    expect(page.get_by_role('button',name='Send email code')).to_be_enabled()
    assert 'atlasfixture.session' not in records
    page.get_by_role('button',name='Continue with Google').click()
    expect(page.get_by_role('button',name='Continue with Google')).to_be_enabled()
    params=parse_qs(launched[-1].query)
    assert launched[-1].netloc=='atlasfixture.supabase.co'
    redirect=params['redirect_to'][0]
    assert redirect.startswith(origin+'/auth/android?sb_flow_id=')
    good=redirect+'&code=fixture-grant'
    challenge.append(params['code_challenge'][0])
    page.evaluate('url=>window.deliverLink({url})',good.replace('pilot.example.org','other.example.org'))
    assert 'atlasfixture.pending' in records
    # Process eviction between system browser launch and a verified App Link.
    launch_url.append(good)
    page.reload()
    manage()
    signed()
    assert calls.count('token')==2
    assert 'atlasfixture.verifier' not in records and 'atlasfixture.pending' not in records
    learning = {
        profile_key(page,'bhms-exam-favorites'):'[{"organ":"Ear","key":"Ear::"}]',
        profile_key(page,'human-atlas.learning.v1'):'{"version":1,"bookmarks":["FMA15900"],"favorites":[],"history":[]}',
        profile_key(page,'human-atlas.spotter.v1'):'{"version":1,"session":{"id":"offline-fixture","deadline":1900000000000}}'
    }
    page.evaluate("values=>Object.entries(values).forEach(([key,value])=>localStorage.setItem(key,value))",learning)
    logout = page.get_by_role('button',name='Sign out or switch account')
    sign_in = page.get_by_role('button',name='Send email code')

    def seed_handshake():
        records['atlasfixture.pending']=json.dumps({'flow':parse_qs(urlsplit(good).query)['sb_flow_id'][0],'deadline':int(time.time()*1000)+60000})
        records['atlasfixture.verifier']='fixture-verifier'

    def cleared():
        expect(sign_in).to_be_enabled()
        assert not records, 'Native vault still holds session or handshake records'
        assert page.evaluate("keys=>Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]))",list(learning))==learning

    def restart_signed_out():
        page.evaluate("window.dispatchEvent(new Event('online'))")
        cleared()
        launch_url.append(good)
        page.reload()
        manage()
        cleared()
        expect(logout).to_have_count(0)

    def sign_in_again():
        page.get_by_label('Email address').fill(user['email'])
        sign_in.click()
        page.get_by_label('One-time code').fill('654321')
        page.get_by_role('button',name='Verify code').click()
        signed()

    failures=[]
    def fail_logout(route):
        failures.append(503)
        route.fulfill(status=503,json={'message':'Fixture outage'})

    seed_handshake()
    page.route(api+'/auth/v1/logout*',fail_logout)
    logout.click()
    cleared()
    expect(page.get_by_text('Server revocation could not be confirmed.',exact=False)).to_be_visible()
    assert failures==[503]
    restart_signed_out()
    page.unroute(api+'/auth/v1/logout*',fail_logout)

    sign_in_again()
    seed_handshake()
    def offline_logout(route):
        failures.append('offline')
        route.abort('internetdisconnected')
    page.route(api+'/auth/v1/logout*',offline_logout)
    context.set_offline(True)
    logout.click()
    cleared()
    expect(page.get_by_text('Server revocation could not be confirmed.',exact=False)).to_be_visible()
    assert failures==[503,'offline']
    context.set_offline(False)
    page.unroute(api+'/auth/v1/logout*',offline_logout)
    restart_signed_out()

    sign_in_again()
    seed_handshake()
    refresh=[]
    page.route(api+'/auth/v1/token?grant_type=refresh_token',lambda route:refresh.append(route))
    stale=json.loads(records['atlasfixture.session'])
    stale['expires_at']=int(time.time())-1
    records['atlasfixture.session']=json.dumps(stale)
    with page.expect_request(lambda req:'grant_type=refresh_token' in req.url):
        page.evaluate("window.dispatchEvent(new Event('online'))")
    logout.click()
    cleared()  # Must complete with the refresh response still blocked.
    assert len(refresh)==1
    stale.update(access_token='late-access',refresh_token='late-refresh',expires_at=int(time.time())+3600)
    with page.expect_response(lambda response:'grant_type=refresh_token' in response.url) as late:
        refresh[0].fulfill(json=stale)
    assert late.value.ok
    page.unroute(api+'/auth/v1/token?grant_type=refresh_token')
    restart_signed_out()
    assert calls.count('token')==2, 'Cleared OAuth callback was exchanged again'
    print('Native bridge sign-out passed offline, after HTTP 503 and during a held refresh. Learning data preserved.')
    # Clinical Immersion Phase 7 presentation of the pilot account, with the same
    # synthetic auth server. These are simulated states, not live provider checks.
    user['email']='student@example.org'
    # Connectivity is simulated in the page: some sandboxes (loopback-only networks) keep
    # navigator.onLine false after context.set_offline(False), so the browser's own flag
    # cannot prove recovery. Every request is already served by the route above.
    connectivity = """(()=>{let online=true;
        Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get(){return online;}});
        window.__atlasSetOnline=value=>{online=value;dispatchEvent(new Event(value?'online':'offline'));};})()"""
    def set_online(page,value):
        page.evaluate('value=>window.__atlasSetOnline(value)',value)
        assert page.evaluate('navigator.onLine')==value
    for theme,motion in (('day','reduce'),('night','reduce'),('day','no-preference'),('night','no-preference')):
        context=browser.new_context(service_workers='block',viewport={'width':1440,'height':900},reduced_motion=motion)
        context.add_init_script("if(!localStorage.getItem('bhms-theme'))localStorage.setItem('bhms-theme','%s')"%theme)
        context.add_init_script(connectivity)
        context.route('**/*',respond)
        page=context.new_page()
        page.goto(origin+'/')
        complete_onboarding(page)
        direct=page.get_by_role('button',name='Manage local profiles',exact=True)
        if not direct.first.is_visible():
            page.get_by_role('button',name='Study tools menu',exact=True).click()
        page.get_by_role('button',name='Manage local profiles',exact=True).first.click()
        account=page.get_by_role('region',name='Optional account')
        expect(account).to_be_visible()
        wait_surface_settled(page,'.profile-sheet')
        assert_tab_contained(page,'.profile-sheet',f'account sheet focus {theme} {motion}')
        def audit(state):
            for width,height in REFERENCE_VIEWPORTS:
                page.set_viewport_size({'width':width,'height':height})
                wait_surface_settled(page,'.profile-sheet')
                audit_surface(page,'.profile-sheet',f'account {state} {width}x{height} {theme} {motion}')
            page.set_viewport_size({'width':1440,'height':900})
        audit('signed out')
        assert_focus_ring(page,page.get_by_label('Email address'),'email field '+theme)
        # Offline: a notice appears, nothing is disabled (sign-in still reports its own failure).
        set_online(page,False)
        expect(account.get_by_text('You are offline.',exact=False)).to_be_visible()
        icon=account.locator('.account-offline svg').bounding_box()
        assert round(icon['width'])==16 and round(icon['height'])==16,icon
        expect(page.get_by_role('button',name='Send email code')).to_be_enabled()
        expect(page.get_by_role('button',name='Continue with Google')).to_be_enabled()
        audit('offline')
        page.set_viewport_size({'width':320,'height':568})
        wait_surface_settled(page,'.profile-sheet')
        icon=account.locator('.account-offline svg').bounding_box()
        assert round(icon['width'])==16 and round(icon['height'])==16,('wrapped offline icon',icon)
        page.set_viewport_size({'width':1440,'height':900})
        set_online(page,True)
        expect(account.get_by_text('You are offline.',exact=False)).to_have_count(0)
        # Loading: a held request marks the section busy and disables every action.
        held=[]
        page.route(api+'/auth/v1/otp*',lambda route:held.append(route))
        page.get_by_label('Email address').fill(user['email'])
        page.get_by_role('button',name='Send email code').click()
        expect(account).to_have_attribute('aria-busy','true')
        expect(page.get_by_role('button',name='Send email code')).to_be_disabled()
        expect(page.get_by_role('button',name='Continue with Google')).to_be_disabled()
        expect(account.locator('.account-spinner')).to_have_count(1)
        spin=page.evaluate("getComputedStyle(document.querySelector('.account-spinner')).animationName")
        assert spin==('none' if motion=='reduce' else 'account-spin'),(motion,spin)
        for _ in range(200):
            if held: break
            page.wait_for_timeout(50)
        assert len(held)==1, held
        held[0].fulfill(json={})
        page.unroute(api+'/auth/v1/otp*')
        expect(page.get_by_label('One-time code')).to_be_visible()
        expect(account).to_have_attribute('aria-busy','false')
        expect(page.get_by_label('Email address')).to_have_attribute('readonly','')
        expect(account.get_by_role('status')).to_have_text('Check your email for a one-time code.')
        audit('code sent')
        # Error: a rejected code is announced in the error tone and marks the field invalid.
        page.route(api+'/auth/v1/verify*',lambda route:route.fulfill(status=400,json={'error':'invalid'}))
        page.get_by_label('One-time code').fill('000000')
        page.get_by_role('button',name='Verify code').click()
        status=account.get_by_role('status')
        expect(status).to_contain_text('Account action could not be completed')
        expect(status).to_have_attribute('data-tone','error')
        expect(page.get_by_label('One-time code')).to_have_attribute('aria-invalid','true')
        audit('error')
        page.unroute(api+'/auth/v1/verify*')
        # Cancellation: Change email returns to an editable address with no code field.
        page.get_by_role('button',name='Change email').click()
        expect(page.get_by_label('One-time code')).to_have_count(0)
        expect(page.get_by_label('Email address')).not_to_have_attribute('readonly','')
        page.get_by_role('button',name='Send email code').click()
        page.get_by_label('One-time code').fill('654321')
        page.get_by_role('button',name='Verify code').click()
        expect(page.get_by_text('Signed in as '+user['email'],exact=True)).to_be_visible()
        expect(status).not_to_have_attribute('data-tone','error')
        audit('signed in')
        page.get_by_role('button',name='Sign out or switch account').click()
        expect(page.get_by_role('button',name='Send email code')).to_be_enabled()
        context.close()
    print('Phase 7 account presentation (simulated): 8 viewports x 2 themes x reduced motion on/off, Tab containment, 16px offline icon, simulated connectivity recovery, in signed-out, offline, code-sent, error and signed-in states; busy, error tone, cancellation and reduced-motion spinner.')
    browser.close()
print('Mock OTP, Google S256 exchange, account switch, memory-only session, late identity response, rejected callbacks, replay and Android bridge restart passed.')
