import {App} from '@capacitor/app';
export async function startNativeEvents(){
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
