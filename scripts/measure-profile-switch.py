"""Measure local profile switches on production origins under identical browser settings.

Usage: python scripts/measure-profile-switch.py [--switches N] [--throttle RATE] [--profile] <origin> [<origin> ...]

Each origin gets a fresh browser context with service workers blocked, 1440x900 at DPR 1 and
SwiftShader WebGL (set CHROMIUM_PATH for a system browser). Two named profiles are created through
the real welcome screen and registry, then the real profile sheet switches between them N times.
All times are milliseconds from the click on the other profile (capture listener, performance.now):
  changed_ms  the mounted profile ID changes,
  submit_ms   end of the first animation-frame callback after that change which submits more
              than 10,000 indexed triangles (first anatomy frame of the new viewer submitted),
  visible_ms  start of the next animation frame, i.e. after that frame's commit (first visible
              anatomy frame; in software WebGL the commit waits for the draw to finish),
  ready_ms    first frame after visible_ms where the new viewer reports geometry assembly
              complete, every chunk resident and no loading status (so visible_ms <= ready_ms),
  longest_ms  longest main-thread task (PerformanceObserver longtask) from the click to ready,
  tbt_ms      total blocking time (sum of task time above 50 ms) over the same interval.
After each switch it forces garbage collection and records JS heap, live WebGL contexts,
Three.js resource counts and window/document/canvas-host listener counts.
--profile records one V8 CPU profile per origin and prints the heaviest self-time functions.
"""
import argparse
import collections
import json
import os
import statistics
from playwright.sync_api import sync_playwright, expect

INIT = """
(()=>{
 window.__tasks=[];window.__contexts=[];window.__probe={click:null,changed:null,submitted:null,frame:null,visible:null,ready:null};
 try{new PerformanceObserver(list=>{for(const e of list.getEntries())window.__tasks.push([e.startTime,e.duration]);}).observe({type:'longtask',buffered:true});}catch{}
 const get=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(type,...args){const c=get.call(this,type,...args);if(c&&/webgl/.test(type)&&!window.__contexts.includes(c))window.__contexts.push(c);return c;};
 // Indexed triangles submitted by the current animation-frame callback.
 let tris=0;const proto=WebGL2RenderingContext.prototype,draw=proto.drawElements;
 proto.drawElements=function(mode,count,...rest){if(mode===this.TRIANGLES)tris+=count/3;return draw.call(this,mode,count,...rest);};
 const raf=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=cb=>raf(t=>{tris=0;cb(t);const p=window.__probe;if(p.changed!==null&&p.submitted===null&&tris>10000){p.submitted=performance.now();p.frame=t;}});
 addEventListener('click',()=>{window.__probe={click:performance.now(),changed:null,submitted:null,frame:null,visible:null,ready:null};},true);
 const watch=t=>{const p=window.__probe,id=document.querySelector('[data-profile-id]')?.dataset.profileId;
  if(p.click!==null&&p.changed===null&&id&&id!==window.__fromProfile)p.changed=performance.now();
  // The next frame starts only after the submitted frame's commit released the main thread.
  if(p.frame!==null&&p.visible===null&&t>p.frame)p.visible=performance.now();
  if(p.changed!==null&&p.visible!==null&&p.ready===null){const s=window.atlasRendering?.();if(s&&s.complete!==null&&s.chunks.every(c=>c==='resident')&&!document.querySelector('.loading'))p.ready=performance.now();}
  raf(watch);};
 raf(watch);
})();
"""

def stats(values):
    values = [v for v in values if v is not None]
    if not values:
        return {}
    ordered = sorted(values)
    return {'median': round(statistics.median(ordered), 1), 'min': round(ordered[0], 1),
            'max': round(ordered[-1], 1), 'p90': round(ordered[min(len(ordered) - 1, int(len(ordered) * .9))], 1)}

def listener_counts(cdp):
    counts = {}
    for name, expression in (('window', 'window'), ('document', 'document'), ('scene', "document.querySelector('.scene')")):
        handle = cdp.send('Runtime.evaluate', {'expression': expression})['result']
        if 'objectId' not in handle:
            counts[name] = None
            continue
        counts[name] = len(cdp.send('DOMDebugger.getEventListeners', {'objectId': handle['objectId']})['listeners'])
        cdp.send('Runtime.releaseObject', {'objectId': handle['objectId']})
    return counts

def resident(page, timeout=600000):
    page.wait_for_function("()=>window.atlasRendering&&window.atlasRendering().complete!==null&&window.atlasRendering().firstVisible!==null", polling='raf', timeout=timeout)

def open_manager(page):
    direct = page.get_by_role('button', name='Manage local profiles', exact=True)
    if not direct.first.is_visible():
        page.get_by_role('button', name='Study tools menu', exact=True).click()
    page.get_by_role('button', name='Manage local profiles', exact=True).first.click()
    expect(page.get_by_role('dialog', name='Local profiles')).to_be_visible()

def switch(page, name):
    open_manager(page)
    page.evaluate("()=>{window.__tasks=[];window.__fromProfile=document.querySelector('[data-profile-id]').dataset.profileId;}")
    page.get_by_role('dialog', name='Local profiles').get_by_role('button', name=name).click()
    page.wait_for_function("()=>window.__probe.ready!==null", timeout=600000)
    expect(page.get_by_role('dialog', name='Local profiles')).to_be_hidden(timeout=120000)
    row = page.evaluate("""()=>{const p=window.__probe,tasks=window.__tasks.filter(([s,d])=>s+d>=p.click&&s<=p.ready);
     return {changed_ms:p.changed-p.click,submit_ms:p.submitted-p.click,visible_ms:p.visible-p.click,ready_ms:p.ready-p.click,
      longest_ms:Math.max(0,...tasks.map(t=>t[1])),tbt_ms:tasks.reduce((s,t)=>s+Math.max(0,t[1]-50),0),tasks:tasks.length};}""")
    assert 0 <= row['changed_ms'] <= row['submit_ms'] <= row['visible_ms'] <= row['ready_ms'], row
    return row

def measure(browser, origin, switches, throttle, profile):
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, service_workers='block')
    context.add_init_script(INIT)
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send('Performance.enable')
    page.goto(origin.rstrip('/') + '/?atlasDiagnostics', wait_until='domcontentloaded')
    expect(page.locator('[data-atlas-entry="welcome"]')).to_be_visible(timeout=60000)
    page.fill('#welcome-name', 'Ada')
    page.get_by_role('button', name='Start exploring').click()
    expect(page.locator('[data-atlas-entry="viewer"]')).to_be_visible()
    page.evaluate("""()=>{const key='human-atlas.profiles.v1',registry=JSON.parse(localStorage.getItem(key));
      registry.profiles.push({id:crypto.randomUUID(),displayName:'Bob',kind:'local',createdAt:new Date().toISOString()});
      localStorage.setItem(key,JSON.stringify(registry));}""")
    page.reload(wait_until='domcontentloaded')
    resident(page)
    gpu = page.evaluate("()=>{const gl=document.querySelector('.scene canvas').getContext('webgl2'),i=gl.getExtension('WEBGL_debug_renderer_info');return i?gl.getParameter(i.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);}")
    print(json.dumps({'origin': origin, 'renderer': gpu}), flush=True)
    if throttle > 1:
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': throttle})
    rows, samples = [], []
    cpu = None
    for n in range(switches):
        target = 'Bob' if n % 2 == 0 else 'Ada'
        if profile and n == 1:
            cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 200}); cdp.send('Profiler.start')
        row = switch(page, target)
        if profile and n == 1:
            cpu = cdp.send('Profiler.stop')['profile']
        cdp.send('HeapProfiler.collectGarbage')
        metrics = {m['name']: m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
        info = page.evaluate("()=>({live:window.__contexts.filter(c=>!c.isContextLost()).length,created:window.__contexts.length,resources:window.atlasRendering().resources,canvases:document.querySelectorAll('canvas').length})")
        sample = {'switch': n + 1, 'heap_mb': round(metrics['JSHeapUsedSize'] / 2**20, 1), 'nodes': metrics.get('Nodes'),
                  'listeners_total': metrics.get('JSEventListeners'), **info, 'listeners': listener_counts(cdp)}
        rows.append(row); samples.append(sample)
        print(json.dumps({'origin': origin, 'switch': n + 1, 'to': target, **{k: round(v, 1) if isinstance(v, float) else v for k, v in row.items() if k.endswith('ms') or k == 'tasks'}, **sample}), flush=True)
    summary = {k: stats([r[k] for r in rows]) for k in ('changed_ms', 'submit_ms', 'visible_ms', 'ready_ms', 'longest_ms', 'tbt_ms')}
    summary['raw'] = [{k: round(r[k], 1) for k in ('changed_ms', 'submit_ms', 'visible_ms', 'ready_ms', 'longest_ms', 'tbt_ms')} for r in rows]
    if cpu:
        self_time = collections.Counter()
        nodes = {n['id']: n for n in cpu['profile']['nodes']} if 'profile' in cpu else {n['id']: n for n in cpu['nodes']}
        data = cpu.get('profile', cpu)
        deltas = data['timeDeltas']
        for sample_id, delta in zip(data['samples'], deltas[1:] + [0]):
            frame = nodes[sample_id]['callFrame']
            self_time[(frame['functionName'] or '(anonymous)') + ' ' + os.path.basename(frame['url']) + ':' + str(frame['lineNumber'])] += delta / 1000
        summary['cpu_self_ms'] = [(k, round(v, 1)) for k, v in self_time.most_common(25)]
        summary['shader_status_self_ms'] = round(sum(v for k, v in self_time.items() if k.split(' ')[0] in ('getShaderInfoLog', 'getProgramInfoLog', 'getProgramParameter', 'getShaderParameter')), 1)
    context.close()
    return summary, samples

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('origins', nargs='+')
    parser.add_argument('--switches', type=int, default=10)
    parser.add_argument('--throttle', type=float, default=1)
    parser.add_argument('--profile', action='store_true')
    parser.add_argument('--default-gl', action='store_true', help="use Chromium's default WebGL backend instead of forcing SwiftShader")
    args = parser.parse_args()
    with sync_playwright() as pw:
        flags = [] if args.default_gl else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=flags + ['--enable-precise-memory-info'])
        print(json.dumps({'browser': browser.version, 'throttle': args.throttle, 'viewport': '1440x900', 'dpr': 1,
                          'graphics': 'headless, ' + (' '.join(flags) or 'default WebGL backend') + ', service workers blocked, loopback HTTP'}), flush=True)
        for origin in args.origins:
            summary, samples = measure(browser, origin, args.switches, args.throttle, args.profile)
            print(json.dumps({'origin': origin, 'summary': summary,
                              'heap_first_last_mb': [samples[0]['heap_mb'], samples[-1]['heap_mb']],
                              'live_contexts_last': samples[-1]['live'], 'created_contexts': samples[-1]['created']}), flush=True)
        browser.close()

if __name__ == '__main__':
    main()
