"""Fault-injected registry commits through the real UI, without loading geometry."""
import json
import os
import sys
from playwright.sync_api import sync_playwright, expect
from browser_profile import profile_key, greeting

PRIMARY='human-atlas.profiles.v1'
BACKUP='human-atlas.profiles.backup.v1'
BRIDGE="""
window.storageFailures=0;
window.rejectBackup=value=>{
    const fault=window.backupFault;
    if(!fault)return false;
    const registry=JSON.parse(value);
    if(fault.count&&registry.profiles.length!==fault.count)return false;
    if(fault.name&&!registry.profiles.some(p=>p.displayName===fault.name))return false;
    if(fault.activeId&&registry.activeId!==fault.activeId)return false;
    window.backupFault=null;storageFailures++;return true;
};
const originalSet=Storage.prototype.setItem;
Storage.prototype.setItem=function(key,value){
    if(key==='human-atlas.profiles.backup.v1'&&!window.androidBridge&&rejectBackup(value))
        throw new DOMException('Injected backup quota failure','QuotaExceededError');
    return originalSet.call(this,key,value);
};
"""
NATIVE="""
window.androidBridge={};
window.nativeEvents={};
window.Capacitor={getPlatform:()=> 'android',PluginHeaders:[
    {name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},
    {name:'App',methods:['getState','minimizeApp','removeListener'].map(name=>({name,rtype:'promise'}))
        .concat([{name:'addListener',rtype:'callback'}])}],
    nativeCallback(plugin,method,options,callback){nativeEvents[options.eventName]=callback;return 'listener-'+options.eventName;},
    async nativePromise(plugin,method,options){
        if(plugin==='Preferences'){
            const key='mockNative.'+options.key;
            if(method==='get')return {value:localStorage.getItem(key)};
            if(method==='set'){
                if(options.key==='bhms-theme'&&window.rejectStartupWrite){
                    window.rejectStartupWrite=false;storageFailures++;
                    throw new Error('Injected hydration write failure');
                }
                if(options.key==='human-atlas.profiles.backup.v1'&&rejectBackup(options.value))
                    throw new Error('Injected asynchronous backup failure');
                localStorage.setItem(key,options.value);
            }
            if(method==='remove')localStorage.removeItem(key);
        }
        if(method==='getState')return {isActive:true};
        return {};
    }
};
"""

def transactions(browser,origin,native):
    context=browser.new_context(viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce')
    context.add_init_script(BRIDGE+(NATIVE if native else ''))
    page=context.new_page()
    # These are profile/storage contracts. Existing native and offline suites load actual geometry.
    page.route('**/models/**',lambda route:route.abort())
    prefix='mockNative.' if native else ''
    def raw(key):return page.evaluate('key=>localStorage.getItem(key)',prefix+key)
    def registry(key=PRIMARY):return json.loads(raw(key))
    def manage():
        page.get_by_role('button',name='Study tools menu',exact=True).click()
        page.get_by_role('button',name='Manage local profiles',exact=True).click()
        expect(page.get_by_role('heading',name='Local profiles',exact=True)).to_be_visible()
    def saved(identity,name):
        expect(page.locator('[data-profile-id]')).to_have_attribute('data-profile-id',identity)
        expect(page.locator('.profile-greeting')).to_have_text(greeting(name))
        expect(page.locator('.profile-error')).to_have_count(0)
        expect(page.get_by_role('heading',name='Local profiles',exact=True)).to_have_count(0)
    def arm(fault):page.evaluate('fault=>window.backupFault=fault',fault)
    def retry_and_recover(identity,name):
        page.reload(wait_until='domcontentloaded')
        saved(identity,name)
        manage()
        page.get_by_role('button',name='Save name',exact=True).click()
        saved(identity,name)
        assert registry()==registry(BACKUP)
        assert len(registry()['profiles'])==2
        # A repaired backup must retain the new profile and all original ownership.
        page.evaluate("key=>{localStorage.setItem(key,'{broken');localStorage.setItem('human-atlas.profiles.v1','{broken')}",prefix+PRIMARY)
        page.reload(wait_until='domcontentloaded')
        saved(identity,name)
        assert_records()
    try:
        page.goto(origin,wait_until='domcontentloaded')
        page.get_by_label('Preferred display name',exact=False).fill('Existing profile')
        page.get_by_role('button',name='Start exploring',exact=True).click()
        expect(page.locator('[data-profile-id]')).to_be_visible()
        original=page.locator('[data-profile-id]').get_attribute('data-profile-id')
        deadline=page.evaluate('Date.now()+600000')
        records={
            profile_key(page,'bhms-exam-favorites'):json.dumps([{'organ':'Ear','key':'Ear::'}]),
            profile_key(page,'human-atlas.learning.v1'):json.dumps({'version':1,'favorites':['FMA15900'],
                'bookmarks':['FMA15900'],'history':[{'id':'original-result','date':1700000000000,
                    'mode':'Examination','items':[{'target':'FMA15900','outcome':'correct'}]}]}),
            profile_key(page,'human-atlas.spotter.v1'):json.dumps({'version':1,'session':{'id':'original-draft',
                'mode':'Examination','typed':True,'index':0,'deadline':deadline,'finished':False,
                'questions':[{'target':'FMA15900','options':['FMA15900'],'answer':'Keep this answer','flag':True,'checked':False}]}})
        }
        page.evaluate('([prefix,records])=>{for(const [key,value] of Object.entries(records)){localStorage.setItem(key,value);localStorage.setItem(prefix+key,value)}}',[prefix,records])
        def assert_records():
            for key,value in records.items():assert raw(key)==value,(native,key)
        page.reload(wait_until='domcontentloaded')
        saved(original,'Existing profile')
        manage()
        arm({'count':2})
        page.get_by_label('New local profile',exact=True).fill('Committed profile')
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Add local profile',exact=True).click()
        expect(page.locator('.profile-greeting')).to_have_text(greeting('Committed profile'))
        created=page.locator('[data-profile-id]').get_attribute('data-profile-id')
        assert created!=original
        saved(created,'Committed profile')
        expect(page.locator('.profile-storage-warning')).to_contain_text('Some device storage writes failed')
        assert registry()['activeId']==created and len(registry()['profiles'])==2
        assert len(registry(BACKUP)['profiles'])==1 # Failure is real; backend backup stayed old.
        assert page.evaluate('storageFailures')==1
        assert_records()
        # New data written under the committed profile must survive recovery too.
        second={key.replace('.'+original+'.','.'+created+'.'):
            value.replace('Ear','Eye').replace('original-','second-').replace('Keep this answer','Second answer')
            for key,value in records.items()}
        page.evaluate('([prefix,records])=>{for(const [key,value] of Object.entries(records)){localStorage.setItem(key,value);localStorage.setItem(prefix+key,value)}}',[prefix,second])
        records.update(second)
        retry_and_recover(created,'Committed profile')
        manage()
        arm({'name':'Committed rename'})
        page.get_by_label('Display name',exact=True).fill('Committed rename')
        page.get_by_role('button',name='Save name',exact=True).click()
        saved(created,'Committed rename')
        expect(page.locator('.profile-storage-warning')).to_be_visible()
        assert registry()['profiles']!=registry(BACKUP)['profiles']
        assert page.evaluate('storageFailures')==1 # Reload resets the injection counter.
        assert_records()
        retry_and_recover(created,'Committed rename')
        manage()
        arm({'activeId':original})
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Existing profile',exact=False).click()
        saved(original,'Existing profile')
        expect(page.locator('.profile-storage-warning')).to_be_visible()
        assert registry()['activeId']==original and registry(BACKUP)['activeId']==created
        assert_records()
        retry_and_recover(original,'Existing profile')
        print(('Android bridge' if native else 'Browser')+': failed final backups during create/rename/switch committed consistently; retry and backup recovery preserved all original records and exam deadline.',flush=True)
    except Exception:
        print('Storage failure diagnostics:',{'native':native,'url':page.url,
            'primary':raw(PRIMARY),'backup':raw(BACKUP)},flush=True)
        raise
    finally:context.close()

def startup_warning(browser,origin):
    context=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
    context.add_init_script(BRIDGE+NATIVE+"localStorage.setItem('bhms-theme','night');window.rejectStartupWrite=true;")
    page=context.new_page()
    page.route('**/models/**',lambda route:route.abort())
    try:
        page.goto(origin,wait_until='domcontentloaded')
        expect(page.get_by_role('heading',name='Welcome to Human Atlas',exact=True)).to_be_visible()
        assert page.evaluate('storageFailures')==1
        expect(page.locator('.profile-storage-warning')).to_contain_text('Some device storage writes failed')
        # The failure happened before React's warning listener was mounted.
        page.get_by_role('button',name='Continue as guest',exact=True).click()
        expect(page.locator('.profile-storage-warning')).to_contain_text('Some device storage writes failed')
        page.wait_for_function("localStorage.getItem('mockNative.bhms-theme')==='night'")
        print('Android hydration failure remains visible after React mounts; later writes still succeed.',flush=True)
    finally:context.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chromium',executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    transactions(browser,sys.argv[1].rstrip('/'),False)
    transactions(browser,sys.argv[2].rstrip('/'),True)
    startup_warning(browser,sys.argv[2].rstrip('/'))
    browser.close()
