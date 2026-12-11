import {useEffect,useState} from 'react';

/** Time-of-day salutation from the device clock: morning 05:00–11:59, afternoon 12:00–16:59, evening otherwise. */
export function salutation(date:Date):string{
  const hour=date.getHours();
  return hour>=5&&hour<12?'Good morning':hour>=12&&hour<17?'Good afternoon':'Good evening';
}

const BOUNDARIES=[5,12,17];
function untilNextBoundary(now:Date):number{
  const next=new Date(now);next.setMinutes(0,0,0);
  const hour=BOUNDARIES.find(h=>h>now.getHours());
  if(hour===undefined){next.setDate(next.getDate()+1);next.setHours(BOUNDARIES[0]);}else next.setHours(hour);
  return Math.max(1000,next.getTime()-now.getTime()+1000);
}

/** Current salutation, refreshed at the next boundary and whenever the app becomes visible again. */
export function useSalutation():string{
  const [value,setValue]=useState(()=>salutation(new Date()));
  useEffect(()=>{
    let timer=0;
    const refresh=()=>{const now=new Date();setValue(salutation(now));clearTimeout(timer);timer=window.setTimeout(refresh,untilNextBoundary(now));};
    const visible=()=>{if(document.visibilityState==='visible')refresh();};
    refresh();
    document.addEventListener('visibilitychange',visible);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  },[]);
  return value;
}
