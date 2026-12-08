// Human Atlas brand artwork, "Meridian" (approved by the maintainer on 2026-12-08): a standing figure in
// anatomical position inside a globe with one meridian and two curved parallels, on a flat deep teal tile.
// Drawn from the primitives below in the 108 unit Android adaptive-icon space (72 unit visible area, 66 unit
// safe circle) and written as SVG, Android vector drawables (foreground, background, monochrome, splash) and
// rasterized PNG icons. No fonts, images or third-party artwork are used.
//
//   node scripts/build-brand-assets.mjs           write every asset (PNGs need Playwright + Chromium)
//   node scripts/build-brand-assets.mjs --check   verify the vector files match and the PNGs are the
//                                                 hashed outputs recorded in scripts/brand-assets.json
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {createRequire} from 'node:module';

// Tile and line colours from the Clinical Immersion palette (primary #1e5a66, night primary family).
export const COLORS={tile:'#1e5a66',globe:'#8fd0d4',figure:'#f2fafa',splashDay:'#f6f7f8',splashNight:'#0e1317'};
const n=v=>+v.toFixed(2);
const circle=(cx,cy,r)=>`M${n(cx-r)} ${cy}a${r} ${r} 0 1 0 ${n(2*r)} 0a${r} ${r} 0 1 0 ${n(-2*r)} 0Z`;

// The figure: head, torso (filled polygon with a rounded outline), arms and legs (round-capped strokes).
const HEAD={cx:54,cy:36.5,r:4.6};
const TORSO=[[47.4,45.5],[60.6,45.5],[58.4,59.5],[59.2,66],[48.8,66],[49.6,59.5]];
const TORSO_WIDTH=2.6;
const ARMS=[[[47.4,46.5],[45.4,62.5]],[[60.6,46.5],[62.6,62.5]]],ARM_WIDTH=3;
const LEGS=[[[51.3,64.5],[50.9,82]],[[56.7,64.5],[57.1,82]]],LEG_WIDTH=3.6;
// Clear space kept between the figure and any globe line, measured from the figure's outer edge to the line's edge.
const GAP=3;

const segDist=([px,py],[[ax,ay],[bx,by]])=>{const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(px-ax-t*dx,py-ay-t*dy);};
const inside=([x,y],poly)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;};
// Signed clearance from a point to the figure's painted edge.
function clearance(p){
  const edges=TORSO.map((a,i)=>[a,TORSO[(i+1)%TORSO.length]]);
  return Math.min(
    Math.hypot(p[0]-HEAD.cx,p[1]-HEAD.cy)-HEAD.r,
    inside(p,TORSO)?-1:Math.min(...edges.map(e=>segDist(p,e)))-TORSO_WIDTH/2,
    ...ARMS.map(s=>segDist(p,s)-ARM_WIDTH/2),
    ...LEGS.map(s=>segDist(p,s)-LEG_WIDTH/2));
}
// Globe lines are sampled and cut where they would pass within GAP of the figure, so the separation needs
// no mask: the same geometry works in SVG, VectorDrawable and the single-colour monochrome layer.
const sample=(f,count)=>Array.from({length:count+1},(_,i)=>f(i/count));
const quad=([x0,y0],[x1,y1],[x2,y2])=>t=>[(1-t)**2*x0+2*(1-t)*t*x1+t*t*x2,(1-t)**2*y0+2*(1-t)*t*y1+t*t*y2];
const ring=(cx,cy,rx,ry)=>t=>[cx+rx*Math.sin(2*Math.PI*t),cy-ry*Math.cos(2*Math.PI*t)];
const KEPT=[];
function cut(points,width,closed){
  const keep=points.map(p=>clearance(p)>=GAP+width/2);
  KEPT.push(...points.filter((p,i)=>keep[i]).map(p=>[p,width/2]));
  if(closed&&keep.every(Boolean))return 'M'+points.slice(0,-1).map(p=>`${n(p[0])} ${n(p[1])}`).join('L')+'Z';
  let start=closed?keep.indexOf(false):0;const runs=[];let run=[];
  for(let k=0;k<points.length;k++){const i=closed?(start+k)%(points.length-1):k;
    if(keep[i])run.push(points[i]);else{if(run.length>1)runs.push(run);run=[];}}
  if(run.length>1)runs.push(run);
  return runs.map(r=>'M'+r.map(p=>`${n(p[0])} ${n(p[1])}`).join('L')).join('');
}
const GLOBE=[
  {d:cut(sample(ring(54,56,26.5,26.5),720),2.6,true),width:2.6},
  {d:cut(sample(ring(54,56,15,26.5),720),2,true),width:2},
  {d:cut(sample(quad([31.5,43],[54,49.5],[76.5,43]),240),2,false)+cut(sample(quad([31.5,69],[54,75.5],[76.5,69]),240),2,false),width:2},
];
const pts=poly=>'M'+poly.map(([x,y])=>`${x} ${y}`).join('L')+'Z';
const segs=list=>list.map(([[ax,ay],[bx,by]])=>`M${ax} ${ay}L${bx} ${by}`).join('');
// Layers in the 108 unit adaptive-icon square, painted in order. `ink` is replaced by one colour for monochrome.
export const LAYERS=[
  ...GLOBE.map(g=>({d:g.d,stroke:'globe',width:g.width})),
  {d:circle(HEAD.cx,HEAD.cy,HEAD.r),fill:'figure'},
  {d:pts(TORSO),fill:'figure',stroke:'figure',width:TORSO_WIDTH},
  {d:segs(ARMS),stroke:'figure',width:ARM_WIDTH},
  {d:segs(LEGS),stroke:'figure',width:LEG_WIDTH},
];
// Painted extent of the mark: sample points with their half stroke widths (or radius, for the head).
const EXTENT=[...KEPT,[[HEAD.cx,HEAD.cy],HEAD.r],...TORSO.map(p=>[p,TORSO_WIDTH/2]),
  ...[...ARMS.map(s=>[s,ARM_WIDTH/2]),...LEGS.map(s=>[s,LEG_WIDTH/2])].flatMap(([s,w])=>s.map(p=>[p,w]))];
export function markRadius(cx,cy,scale=1){return Math.max(...EXTENT.map(([[x,y],r])=>(Math.hypot(x-cx,y-cy)+r)*scale));}
const box=EXTENT.reduce((b,[[x,y],r])=>[Math.min(b[0],x-r),Math.min(b[1],y-r),Math.max(b[2],x+r),Math.max(b[3],y+r)],[Infinity,Infinity,-Infinity,-Infinity]);
// Full-bleed PNGs double as the PWA maskable icon, whose safe zone is the centred circle of radius 40% of the
// tile (28.8 of the 72 visible units). The mark sits slightly low in the adaptive canvas (the globe is centred
// at y=56), so for that tile it is re-centred on its own bounding box and scaled down only if needed.
export const MASKABLE_SAFE_RADIUS=72*0.4, ADAPTIVE_SAFE_RADIUS=33;
export const MASKABLE_CENTER=[n((box[0]+box[2])/2),n((box[1]+box[3])/2)];
export const MASKABLE_SCALE=+Math.min(1,(MASKABLE_SAFE_RADIUS-0.5)/markRadius(...MASKABLE_CENTER)).toFixed(4);
export function safeAreas(){
  const adaptive=markRadius(54,54),maskable=markRadius(...MASKABLE_CENTER,MASKABLE_SCALE);
  if(adaptive>ADAPTIVE_SAFE_RADIUS)throw new Error(`mark radius ${adaptive.toFixed(2)} exceeds the adaptive safe circle ${ADAPTIVE_SAFE_RADIUS}`);
  if(maskable>MASKABLE_SAFE_RADIUS)throw new Error(`maskable mark radius ${maskable.toFixed(2)} exceeds the safe circle ${MASKABLE_SAFE_RADIUS}`);
  return {adaptive,maskable};
}
const NOTE='Human Atlas mark (Meridian). Original artwork generated by scripts/build-brand-assets.mjs; see CONTENT-PROVENANCE.md (Application artwork).';
const paint=(key,mono)=>mono||COLORS[key];

const svgLayer=(l,mono)=>`<path d="${l.d}" fill="${l.fill?paint(l.fill,mono):'none'}"${l.stroke?` stroke="${paint(l.stroke,mono)}" stroke-width="${l.width}" stroke-linecap="round" stroke-linejoin="round"`:''}/>`;
// The tile shows the 72 unit visible area of the adaptive icon. tile: 'rounded' (favicon, legacy launcher),
// 'square' (full-bleed PNG; the globe stays inside the maskable 80% safe circle), 'circle' (round launcher).
export function svg(tile='rounded'){
  const shape=tile==='circle'?`<circle cx="54" cy="54" r="36" fill="${COLORS.tile}"/>`:`<rect x="18" y="18" width="72" height="72"${tile==='rounded'?' rx="15.75"':''} fill="${COLORS.tile}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72" role="img" aria-label="Human Atlas">
<!-- ${NOTE} -->
${shape}
${tile==='square'?`<g transform="translate(54 54) scale(${MASKABLE_SCALE}) translate(${-MASKABLE_CENTER[0]} ${-MASKABLE_CENTER[1]})">\n`:''}${LAYERS.map(l=>svgLayer(l)).join('\n')}${tile==='square'?'\n</g>':''}
</svg>
`;
}

const vecLayer=(l,mono)=>`        <path android:pathData="${l.d}"${l.fill?` android:fillColor="${paint(l.fill,mono)}"`:''}${l.stroke?` android:strokeColor="${paint(l.stroke,mono)}" android:strokeWidth="${l.width}" android:strokeLineCap="round" android:strokeLineJoin="round"`:''}/>`;
// The mark in a square viewport of `size` dp, scaled by `scale` about the adaptive-icon centre (54, 54).
const vector=(size,scale,{extra='',mono}={})=>{
  const t=n(size/2-54*scale);
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- ${NOTE} -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp" android:height="${size}dp" android:viewportWidth="${size}" android:viewportHeight="${size}">
${extra}    <group android:scaleX="${scale}" android:scaleY="${scale}" android:translateX="${t}" android:translateY="${t}">
${LAYERS.map(l=>vecLayer(l,mono)).join('\n')}
    </group>
</vector>
`;};
const RES='android/app/src/main/res/';
const SPLASH_SCALE=+(160/72).toFixed(5);
export const VECTORS={
  'public/favicon.svg':svg('rounded'),
  // Adaptive icon foreground and Android 13 themed-icon monochrome layer: drawn at 1:1 in the 108 dp canvas;
  // the globe and figure stay inside the 66 dp safe circle.
  [RES+'drawable/ic_launcher_foreground.xml']:vector(108,1),
  [RES+'drawable/ic_launcher_monochrome.xml']:vector(108,1,{mono:'#000000'}),
  [RES+'drawable/ic_launcher_background.xml']:`<?xml version="1.0" encoding="utf-8"?>
<!-- ${NOTE} -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:pathData="M0 0H108V108H0Z" android:fillColor="${COLORS.tile}"/>
</vector>
`,
  // Android 12+ splash icon without a system icon background: 288 dp canvas with content inside the 192 dp
  // circle. The icon draws its own 160 dp teal disc, so the same drawable serves the day and night splash
  // backgrounds (values/atlas.xml and values-night/atlas.xml) and the pre-12 compat splash.
  [RES+'drawable/splash_icon.xml']:vector(288,SPLASH_SCALE,{extra:`    <path android:pathData="${circle(144,144,80)}" android:fillColor="${COLORS.tile}"/>\n`}),
};
const DENSITIES={mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192};
export const RASTERS={
  'public/favicon-180.png':['square',180],
  'public/favicon-512.png':['square',512],
  ...Object.fromEntries(Object.entries(DENSITIES).flatMap(([d,px])=>[
    [RES+`mipmap-${d}/ic_launcher.png`,['rounded',px]],
    [RES+`mipmap-${d}/ic_launcher_round.png`,['circle',px]]])),
};
const MANIFEST='scripts/brand-assets.json';
const sha=b=>createHash('sha256').update(b).digest('hex');

export function check(){
  safeAreas();
  const recorded=JSON.parse(readFileSync(MANIFEST,'utf8'));
  for(const [path,text] of Object.entries(VECTORS)){
    if(readFileSync(path,'utf8')!==text) throw new Error(path+' differs from the generated artwork');
  }
  for(const [path,[tile,px]] of Object.entries(RASTERS)){
    const bytes=readFileSync(path);
    if(recorded[path]?.sha256!==sha(bytes)||recorded[path].tile!==tile||recorded[path].size!==px) throw new Error(path+' is not the recorded generated raster');
    if(bytes.readUInt32BE(16)!==px||bytes.readUInt32BE(20)!==px) throw new Error(path+' has the wrong size');
  }
  return recorded;
}

if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split('/').pop())){
  if(process.argv.includes('--check')){check();const r=safeAreas();console.log(`Brand artwork: ${Object.keys(VECTORS).length} vector files and ${Object.keys(RASTERS).length} PNGs match the generator. Mark radius ${r.adaptive.toFixed(2)}/${ADAPTIVE_SAFE_RADIUS} adaptive, ${r.maskable.toFixed(2)}/${MASKABLE_SAFE_RADIUS.toFixed(1)} maskable (centre ${MASKABLE_CENTER.join(', ')}, scale ${MASKABLE_SCALE}).`);}
  else{
    safeAreas();
    for(const [path,text] of Object.entries(VECTORS)){mkdirSync(dirname(path),{recursive:true});writeFileSync(path,text);}
    const {chromium}=createRequire(import.meta.url)('playwright');
    const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
    const recorded={};
    for(const [path,[tile,px]] of Object.entries(RASTERS)){
      const page=await browser.newPage({viewport:{width:px,height:px},deviceScaleFactor:1});
      await page.setContent(`<body style="margin:0">${svg(tile).replace('<svg ',`<svg width="${px}" height="${px}" `)}</body>`);
      const bytes=await page.screenshot({omitBackground:true,clip:{x:0,y:0,width:px,height:px}});
      await page.close();
      writeFileSync(path,bytes);recorded[path]={tile,size:px,sha256:sha(bytes)};
    }
    await browser.close();
    writeFileSync(MANIFEST,JSON.stringify(recorded,null,2)+'\n');
    console.log(`Wrote ${Object.keys(VECTORS).length} vector files, ${Object.keys(RASTERS).length} PNGs and ${MANIFEST}.`);
  }
}
