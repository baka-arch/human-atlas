// Original procedural study ambience, generated with the Web Audio API.
// No recordings, streams or network requests: every sample is computed on the
// listener's device, so the feature works offline and carries no third-party
// audio rights. Code is covered by the repository MIT license.

export const SOUNDSCAPES=['rain','library','lofi'] as const;
export type SoundscapeId=typeof SOUNDSCAPES[number];
export interface Soundscape{stop():void}
interface Timers{setInterval:(fn:()=>void,ms:number)=>unknown;clearInterval:(id:any)=>void}

/** Deterministic PRNG so generated buffers are reproducible in tests. */
export function rng(seed:number){
 let a=seed>>>0;
 return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
}

/** Seamlessly looping stereo rain: filtered noise bed plus synthesized droplets. */
export function rainChannels(sampleRate:number,seconds=4,seed=1):Float32Array[]{
 const length=Math.round(sampleRate*seconds),fade=Math.round(sampleRate*.25);
 return [seed,seed+7919].map(channelSeed=>{
  const random=rng(channelSeed),raw=new Float32Array(length+fade);
  let fast=0,slow=0,body=0;
  for(let i=0;i<raw.length;i++){
   const white=random()*2-1;
   fast+=.5*(white-fast);slow+=.05*(white-slow);body+=.02*(white-body);
   raw[i]=.35*(fast-slow)+1.4*body;
  }
  // Droplets: short decaying sinusoids at random pitches and times (~22 per second).
  const drops=Math.round(seconds*22);
  for(let d=0;d<drops;d++){
   const start=Math.floor(random()*raw.length),freq=1400+random()*3200,decay=.003+random()*.009,amp=.04+random()*.16;
   const span=Math.min(raw.length-start,Math.round(decay*sampleRate*5));
   for(let j=0;j<span;j++){const t=j/sampleRate;raw[start+j]+=amp*Math.exp(-t/decay)*Math.sin(2*Math.PI*freq*t);}
  }
  // Crossfade the overhang into the head so the loop point is inaudible.
  const out=raw.slice(0,length);
  for(let i=0;i<fade;i++){const k=i/fade;out[i]=out[i]*k+raw[length+i]*(1-k);}
  let peak=0;for(const v of out)peak=Math.max(peak,Math.abs(v));
  const scale=peak?.9/peak:0;
  for(let i=0;i<length;i++)out[i]*=scale;
  return out;
 });
}

/** Sparse vinyl-style crackle for the lofi bed. */
export function crackleChannel(sampleRate:number,seconds=3,seed=3):Float32Array{
 const random=rng(seed),out=new Float32Array(Math.round(sampleRate*seconds));
 for(let i=0;i<out.length;i++){
  out[i]=(random()*2-1)*.012;
  if(random()<9/sampleRate)out[i]+=(random()<.5?-1:1)*(.3+random()*.5);
 }
 return out;
}

export const DRONE_VOICES=[{freq:110,type:'sine',gain:.32},{freq:164.5,type:'triangle',gain:.12},{freq:220.7,type:'sine',gain:.16},{freq:329.2,type:'sine',gain:.05}] as const;

export const LOFI_TEMPO=72;
export const LOFI_STEP=60/LOFI_TEMPO/2; // eighth notes
const LOFI_CHORDS=[[53,57,60,64],[52,55,59,62],[50,53,57,60],[48,52,55,59]];
export type LofiEvent={step:number;kind:'chord'|'bass'|'kick'|'snare'|'hat';notes?:number[];offset:number;velocity:number};

/** Original four-bar pattern: Fmaj7, Em7, Dm7, Cmaj7 with a swung, soft kit. */
export function lofiEvents(from:number,to:number):LofiEvent[]{
 const events:LofiEvent[]=[];
 for(let step=Math.max(0,Math.ceil(from));step<to;step++){
  const pos=step%8,chord=LOFI_CHORDS[Math.floor(step/8)%LOFI_CHORDS.length];
  const swing=pos%2?LOFI_STEP*.14:0;
  if(pos===0)events.push({step,kind:'chord',notes:chord,offset:0,velocity:.55},{step,kind:'bass',notes:[chord[0]-12],offset:0,velocity:.6});
  if(pos===5)events.push({step,kind:'bass',notes:[chord[0]-12],offset:swing,velocity:.4});
  if(pos===0||pos===3)events.push({step,kind:'kick',offset:swing,velocity:pos?.55:.8});
  if(pos===2||pos===6)events.push({step,kind:'snare',offset:0,velocity:.45});
  events.push({step,kind:'hat',offset:swing,velocity:pos%2?.12:.2});
 }
 return events;
}

export const midiHz=(note:number)=>440*2**((note-69)/12);

function bufferFrom(ctx:BaseAudioContext,channels:Float32Array[]){
 const buffer=ctx.createBuffer(channels.length,channels[0].length,ctx.sampleRate);
 channels.forEach((data,i)=>buffer.getChannelData(i).set(data));
 return buffer;
}

/**
 * Start one soundscape into `destination`. The returned stop() halts every
 * source, clears the scheduler and disconnects every node it created.
 */
export function startSoundscape(ctx:BaseAudioContext,id:SoundscapeId,destination:AudioNode,timers:Timers=globalThis as any):Soundscape{
 const nodes=new Set<AudioNode>(),sources=new Set<AudioScheduledSourceNode>();
 let interval:unknown=null;
 const own=<T extends AudioNode>(node:T)=>{nodes.add(node);return node;};
 const source=<T extends AudioScheduledSourceNode>(node:T)=>{own(node);sources.add(node);node.onended=()=>{sources.delete(node);nodes.delete(node);node.disconnect();};return node;};
 const gain=(value:number)=>{const g=own(ctx.createGain());g.gain.value=value;return g;};
 const filter=(type:BiquadFilterType,frequency:number,q=.7)=>{const f=own(ctx.createBiquadFilter());f.type=type;f.frequency.value=frequency;f.Q.value=q;return f;};
 const loop=(buffer:AudioBuffer,to:AudioNode)=>{const s=source(ctx.createBufferSource());s.buffer=buffer;s.loop=true;s.connect(to);s.start();return s;};
 const t0=ctx.currentTime;

 if(id==='rain'){
  const out=gain(.85);out.connect(destination);
  const tone=filter('lowpass',5200);tone.connect(out);
  loop(bufferFrom(ctx,rainChannels(ctx.sampleRate)),tone);
 }else if(id==='library'){
  const out=gain(.7);out.connect(destination);
  const tone=filter('lowpass',620,1.2);tone.connect(out);
  const wobble=source(ctx.createOscillator());wobble.frequency.value=.05;
  const depth=gain(240);wobble.connect(depth);depth.connect(tone.frequency);wobble.start(t0);
  DRONE_VOICES.forEach((v,i)=>{
   const osc=source(ctx.createOscillator());osc.type=v.type;osc.frequency.value=v.freq;osc.detune.value=(i%2?-1:1)*4;
   const level=gain(v.gain);osc.connect(level);level.connect(tone);osc.start(t0);
   const swell=source(ctx.createOscillator());swell.frequency.value=.031+i*.017;
   const swellDepth=gain(v.gain*.35);swell.connect(swellDepth);swellDepth.connect(level.gain);swell.start(t0);
  });
 }else{
  const out=gain(.8);out.connect(destination);
  const warm=filter('lowpass',2400);warm.connect(out);
  const crackle=gain(.35);crackle.connect(out);
  loop(bufferFrom(ctx,[crackleChannel(ctx.sampleRate)]),crackle);
  const random=rng(9),noise=bufferFrom(ctx,[Float32Array.from({length:Math.round(ctx.sampleRate*.3)},()=>random()*2-1)]);
  const envelope=(g:GainNode,at:number,peak:number,attack:number,release:number)=>{
   g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(peak,at+attack);g.gain.setTargetAtTime(0,at+attack,release/4);
  };
  const play=(e:LofiEvent,at:number)=>{
   if(e.kind==='chord'||e.kind==='bass'){
    for(const note of e.notes!)for(const [type,detune] of [['triangle',4],['sine',-4]] as const){
     const osc=source(ctx.createOscillator()),g=gain(0);
     osc.type=e.kind==='bass'?'sine':type;osc.frequency.value=midiHz(note);osc.detune.value=detune;
     osc.connect(g);g.connect(warm);
     const hold=e.kind==='chord'?LOFI_STEP*8:LOFI_STEP*2.5;
     envelope(g,at,e.velocity*(e.kind==='chord'?.09:.22),e.kind==='chord'?.25:.02,hold);
     osc.onended=()=>{sources.delete(osc);nodes.delete(osc);nodes.delete(g);osc.disconnect();g.disconnect();};
     osc.start(at);osc.stop(at+hold+.2);
    }
   }else if(e.kind==='kick'){
    const osc=source(ctx.createOscillator()),g=gain(0);
    osc.frequency.setValueAtTime(120,at);osc.frequency.exponentialRampToValueAtTime(45,at+.18);
    osc.connect(g);g.connect(out);envelope(g,at,e.velocity*.7,.004,.35);
    osc.onended=()=>{sources.delete(osc);nodes.delete(osc);nodes.delete(g);osc.disconnect();g.disconnect();};
    osc.start(at);osc.stop(at+.45);
   }else{
    const s=source(ctx.createBufferSource()),g=gain(0),f=filter(e.kind==='hat'?'highpass':'bandpass',e.kind==='hat'?7000:1800,e.kind==='hat'?.7:.9);
    s.buffer=noise;s.connect(f);f.connect(g);g.connect(out);
    const length=e.kind==='hat'?.05:.22;
    envelope(g,at,e.velocity,.002,length);
    s.onended=()=>{sources.delete(s);[s,f,g].forEach(n=>{nodes.delete(n);n.disconnect();});};
    s.start(at);s.stop(at+length+.05);
   }
  };
  // Look ahead far enough to survive background-tab timer throttling (~1 s).
  const start=t0+.1;let next=0;
  const schedule=()=>{
   const until=Math.floor((ctx.currentTime+2.5-start)/LOFI_STEP)+1;
   for(const e of lofiEvents(next,until))play(e,start+e.step*LOFI_STEP+e.offset);
   next=Math.max(next,until);
  };
  schedule();
  interval=timers.setInterval(schedule,500);
 }

 let stopped=false;
 return {stop(){
  if(stopped)return;stopped=true;
  if(interval!==null)timers.clearInterval(interval);
  for(const s of sources){s.onended=null;try{s.stop();}catch{/* never started or already stopped */}}
  for(const n of nodes)n.disconnect();
  sources.clear();nodes.clear();
 }};
}
