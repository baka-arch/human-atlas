import {registerPlugin} from '@capacitor/core';
import {App} from '@capacitor/app';
import {backCancelled,backCommitted,backProgressed,backStarted,resyncBack,setBackSink} from './native-back';
// Built into @capacitor/android 8 (no extra dependency); keeps its own style state for rotations.
const bars=registerPlugin<{setStyle(options:{style:string}):Promise<void>}>('SystemBars');
// App-local plugin (android/app/.../AtlasNativeUiPlugin.java): predictive Back and theme-matched bars.
type BackEvent={progress:number;edge:'left'|'right'|'none'};
const nativeUi=registerPlugin<{
 setBackEnabled(options:{enabled:boolean}):Promise<void>;
 setAppearance(options:{dark:boolean;background:string}):Promise<void>;
 addListener(event:'backStarted'|'backProgressed',listener:(e:BackEvent)=>void):Promise<unknown>;
 addListener(event:'backCancelled',listener:()=>void):Promise<unknown>;
 addListener(event:'backInvoked',listener:(e:{canGoBack:boolean})=>void):Promise<unknown>;
}>('AtlasNativeUi');

/** #rrggbb for the theme's --background, as the native window background. */
export function themeBackground(){
 const value=getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
 if(/^#[0-9a-f]{6}$/i.test(value))return value.toLowerCase();
 if(/^#[0-9a-f]{3}$/i.test(value))return '#'+[...value.slice(1)].map(c=>c+c).join('').toLowerCase();
 return document.documentElement.classList.contains('night')?'#0e1317':'#f6f7f8';
}

export async function startNativeEvents(){
 let applied='';
 const theme=()=>{
  const dark=document.documentElement.classList.contains('night'),background=themeBackground(),key=`${dark}${background}`;
  if(key===applied)return;
  applied=key;
  // SystemBars first: it restores the window background on rotation; AtlasNativeUi then sets the themed one.
  void bars.setStyle({style:dark?'DARK':'LIGHT'}).catch(()=>console.warn('System bar appearance unavailable'));
  void nativeUi.setAppearance({dark,background}).catch(()=>console.warn('Native appearance unavailable'));
 };
 theme();
 new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
 const active=(isActive:boolean)=>{
  document.documentElement.toggleAttribute('data-native-background',!isActive);
  if(!isActive)backCancelled();else resyncBack();
  document.dispatchEvent(new Event('atlas-app-state'));
 };
 // Back first and independently of the App plugin, so a missing listener cannot leave Back unowned.
 try{
  setBackSink(enabled=>{void nativeUi.setBackEnabled({enabled}).catch(()=>{});});
  await nativeUi.addListener('backStarted',e=>backStarted(e.edge,e.progress));
  await nativeUi.addListener('backProgressed',e=>backProgressed(e.progress));
  await nativeUi.addListener('backCancelled',()=>backCancelled());
  await nativeUi.addListener('backInvoked',async({canGoBack})=>{
   backCommitted();
   const back=new Event('atlas-back',{cancelable:true});
   if(!document.dispatchEvent(back))return;
   // Normally unreachable: with nothing claimed the native callback is disabled and Android handles Back.
   if(canGoBack)history.back();else await App.minimizeApp();
  });
 }catch{console.warn('Native Back unavailable');setBackSink(null);}
 await App.addListener('appStateChange',s=>active(s.isActive));
 active((await App.getState()).isActive);
}
