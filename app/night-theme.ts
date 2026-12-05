import {readStored,writeStored} from './native-storage';
import {useEffect,useState} from 'react';

// Night-study theme: toggles html.night, persisted in localStorage,
// defaults to the OS preference.
// Browser and installed-PWA chrome follow the theme through <meta name="theme-color">;
// the Android app's system bars follow it in native-events.ts.
function syncThemeColor(){
 const color=getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
 if(color)document.querySelector('meta[name="theme-color"]')?.setAttribute('content',color);
}
export function useNightTheme(){
 const [night,setNight]=useState<boolean>(()=>{try{const saved=readStored('bhms-theme');if(saved)return saved==='night';}catch{}return matchMedia('(prefers-color-scheme: dark)').matches;});
 useEffect(()=>{document.documentElement.classList.toggle('night',night);syncThemeColor();try{writeStored('bhms-theme',night?'night':'day');}catch{}},[night]);
 return {night,toggle:()=>setNight(n=>!n)};
}
