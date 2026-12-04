// Capture docs/screenshots/human-atlas-desktop.png from a served production build, entering as a guest.
//   npm run build && (cd dist && python3 -m http.server 4173) &
//   node scripts/capture-repository-screenshot.mjs http://localhost:4173
// Needs Playwright with Chromium (CHROMIUM_PATH optional). Software WebGL is enough for the still image.
import {createRequire} from 'node:module';
const origin=process.argv[2];
if(!origin)throw new Error('usage: node scripts/capture-repository-screenshot.mjs <origin>');
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
await page.goto(origin);
const entry=page.locator('[data-atlas-entry]');
await entry.waitFor({timeout:30000});
if(await entry.getAttribute('data-atlas-entry')==='welcome')await page.getByRole('button',{name:'Continue as guest',exact:true}).click();
await page.locator('[data-atlas-entry="viewer"]').waitFor();
await page.waitForTimeout(15000); // let every model chunk stream in and the camera settle
await page.screenshot({path:'docs/screenshots/human-atlas-desktop.png'});
await browser.close();
console.log('Wrote docs/screenshots/human-atlas-desktop.png');
