// Capacitor injects its bridge in native WebViews. Browser builds need no plugin.
export function nativePlatform(): 'android'|'ios'|undefined {
  const bridge=(window as Window & {Capacitor?:{getPlatform?:()=>string}}).Capacitor;
  const name=bridge?.getPlatform?.();
  return name==='android'||name==='ios' ? name : undefined;
}
