import {readStored} from './native-storage.ts';
export const qualityModes = ['Auto','Low','Balanced','Ultra'] as const;
export type Quality = typeof qualityModes[number];
export type Level = Exclude<Quality,'Auto'>;
const levels: Level[] = ['Low','Balanced','Ultra'];

export function readQuality(): Quality {
  try {
    const value = readStored('atlas-quality');
    return qualityModes.find(mode => mode === value) ?? 'Auto';
  } catch { return 'Auto'; }
}

export function resolution(level: Level,w: number,h: number,dpr: number,hardwareLimit: number) {
  const scale = {Low:.75,Balanced:1.5,Ultra:3}[level];
  const edge = {Low:1024,Balanced:2048,Ultra:4096}[level];
  return Math.min(dpr,scale,Math.min(edge,hardwareLimit)/Math.max(1,w,h));
}

/** Sample consecutive active draws only. Windows never overlap. */
export class AdaptiveQuality {
  level: Level = 'Balanced';
  reason = 'Initial balanced resolution';
  private samples: number[] = [];
  private fast = 0;
  private nextDecision = 0;

  interrupt() { this.samples=[]; this.fast=0; }

  sample(interval: number,now: number) {
    if(now<this.nextDecision || interval<=0)return false;
    this.samples.push(interval);
    if(this.samples.length<24)return false;
    const median=this.samples.sort((a,b)=>a-b)[12];
    this.samples=[];
    this.fast=median<19 ? this.fast+1 : 0;
    const index=levels.indexOf(this.level);
    const target=median>38 ? Math.max(0,index-1) : this.fast>=4 ? Math.min(2,index+1) : index;
    if(index===target)return false;
    this.level=levels[target];
    this.reason=target<index?'Sustained slow draws':'Four fast draw windows';
    this.nextDecision=now+8000;
    this.interrupt();
    return true;
  }
}
