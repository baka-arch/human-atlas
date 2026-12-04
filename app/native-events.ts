import {registerPlugin} from '@capacitor/core';
import {App} from '@capacitor/app';
const bars=registerPlugin<{setStyle(options:{style:string}):Promise<void>}>('SystemBars');
export async function startNativeEvents(){
 const theme=()=>{void bars.setStyle({style:document.documentElement.classList.contains('night')?'DARK':'LIGHT'}).catch(()=>console.warn('System bar appearance unavailable'));};
 theme();
 new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
 const active=(isActive:boolean)=>{
  document.documentElement.toggleAttribute('data-native-background',!isActive);
  document.dispatchEvent(new Event('atlas-app-state'));
 };
 await App.addListener('appStateChange',s=>active(s.isActive));
 active((await App.getState()).isActive);
 await App.addListener('backButton',async({canGoBack})=>{
  const back=new Event('atlas-back',{cancelable:true});
  if(!document.dispatchEvent(back))return;
  if(canGoBack)history.back();else await App.minimizeApp();
 });
}
