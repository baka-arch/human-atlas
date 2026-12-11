"""Compare production origins via WebGL indexed submissions under identical browser settings."""
import os
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 print(b.version,flush=True)
 for origin in sys.argv[1:]:
  p=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1,service_workers='block')
  p.add_init_script("""let draws=0,tris=0,first=null;
  const proto=WebGL2RenderingContext.prototype,draw=proto.drawElements;
  proto.drawElements=function(mode,count,...args){if(mode===this.TRIANGLES){draws++;tris+=count/3;}return draw.call(this,mode,count,...args)};
  const raf=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=cb=>raf(t=>{draws=tris=0;cb(t);if(draws){window.sample=[draws,tris];if(first===null&&tris>10000)window.firstDraw=first=performance.now()}});""")
  p.goto(origin,wait_until='domcontentloaded')
  p.wait_for_selector('canvas')
  p.locator('.loading').wait_for(state='hidden',timeout=120000)
  p.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
  print(origin,p.evaluate('[firstDraw,performance.now(),sample]'),flush=True)
  p.get_by_text('Hide all',exact=True).click()
  p.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
  print('hidden',p.evaluate('sample'),flush=True)
  p.close()
 b.close()
