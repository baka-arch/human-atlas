import {SystemBars} from '@capacitor/core';
import {useEffect,useRef,useState} from 'react';
import {nativePlatform} from './platform';
import {appInactive} from './app-state';

export function useAtlasFullscreen(){
 const [active,setActive]=useState(false);
 const [dimmed,setDimmed]=useState(false);
 const restoringFocus=useRef(false);
 const exitButton=useRef<HTMLButtonElement>(null);
 const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const android=nativePlatform()==='android';

 function wake(){
  clearTimeout(timer.current);
  setDimmed(false);
  timer.current=setTimeout(()=>setDimmed(true),3000);
 }

 function enter(){
  restoringFocus.current=true;
  setActive(true);
  // Use the root so portalled dialogs (including credits) remain in the top layer.
  if(!android && document.fullscreenEnabled){
   void document.documentElement.requestFullscreen().catch(()=>{/* Keep the in-page layout. */});
  }
 }

 function exit(){
  setActive(false);
  if(!android && document.fullscreenElement===document.documentElement){
   void document.exitFullscreen().catch(()=>{});
  }
 }

 useEffect(()=>{
  if(!active){
   if(!restoringFocus.current)return;
   // Restore focus after the inspector and resized toolbar commit.
   const frame=requestAnimationFrame(()=>{
    document.querySelector<HTMLButtonElement>('[aria-label="Full screen"]')?.focus();
    restoringFocus.current=false;
   });
   return ()=>cancelAnimationFrame(frame);
  }
  exitButton.current?.focus();
  wake();
  const changed=()=>{if(!document.fullscreenElement)setActive(false);};
  document.addEventListener('fullscreenchange',changed);
  return ()=>{
   clearTimeout(timer.current);
   setDimmed(false);
   document.removeEventListener('fullscreenchange',changed);
  };
 },[active]);

 useEffect(()=>{
  if(!active || !android)return;
  // The Capacitor 8 built-in SystemBars API defaults to both bars.
  const synchronize=()=>{void (appInactive()?SystemBars.show():SystemBars.hide()).catch(()=>{});};
  synchronize();
  document.addEventListener('atlas-app-state',synchronize);
  return ()=>{
   document.removeEventListener('atlas-app-state',synchronize);
   void SystemBars.show().catch(()=>{});
  };
 },[active,android]);

 return {active,dimmed,enter,exit,wake,exitButton,restoringFocus};
}
