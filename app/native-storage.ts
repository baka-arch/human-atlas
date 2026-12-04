import {nativePlatform} from './platform.ts';

const keys=['bhms-theme','atlas-quality','atlas-labels','bhms-exam-favorites','human-atlas.learning.v1','human-atlas.spotter.v1'];
const sessionKey=keys[5];
const values=new Map<string,string>();
let writes=Promise.resolve();

function valid(key:string,value:string){
 if(key==='bhms-theme')return ['day','night'].includes(value);
 if(key==='atlas-quality')return ['Auto','Low','Balanced','Ultra'].includes(value);
 if(key==='atlas-labels')return ['true','false'].includes(value);
 try {
  const record=JSON.parse(value);
  if(key==='bhms-exam-favorites')return Array.isArray(record)&&record.every(x=>x&&typeof x.organ==='string'&&x.key===x.organ+'::'+(x.pathology??''));
  if(record?.version!==1)return false;
  return key===sessionKey ? typeof record.session?.id==='string'&&Array.isArray(record.session.questions)
   : Array.isArray(record.history)&&Array.isArray(record.favorites)&&Array.isArray(record.bookmarks);
 } catch {return false;}
}
function webValue(key:string,temporary:boolean){try{return (temporary?sessionStorage:localStorage).getItem(key);}catch{return null;}}

export async function restoreNativeStorage(){
 if(nativePlatform()!=='android')return;
 const {Preferences}=await import('@capacitor/preferences');
 for(const key of keys){
  // A pending journal entry wins over an older native value after process eviction.
  const journal=webValue('atlas.pending.'+key,false);
  let pending=journal;
  try{
   const record=JSON.parse(journal??'null');
   if(record&&typeof record.revision==='string')pending=record.value===null?'-':record.value;
  }catch{/* Accept recovery records from an earlier development build. */}
  const local=webValue(key,false)??webValue(key,key===sessionKey);
  // Retain the original migration record even if a later UI write replaces it.
  try{if(local!==null&&localStorage.getItem('atlas.migration.source.'+key)===null)localStorage.setItem('atlas.migration.source.'+key,local);}catch{/* WebView storage can be unavailable. */}
  try{
   const native=(await Preferences.get({key})).value;
   if(pending==='-'){await Preferences.remove({key});localStorage.removeItem(key);localStorage.removeItem('atlas.pending.'+key);continue;}
   const value=[pending,native,local].find(v=>v!=null&&valid(key,v));
   if(value!=null){
    values.set(key,value);
    if(value!==native)await Preferences.set({key,value});
   }
   localStorage.removeItem('atlas.pending.'+key);
  }catch{if(local&&valid(key,local))values.set(key,local);}
 }
}
export function readStored(key:string,temporary=false){
 if(nativePlatform()==='android')return values.get(key)??webValue(key,false);
 return webValue(key,temporary);
}
export function writeStored(key:string,value:string|null,temporary=false){
 if(nativePlatform()!=='android'){
  const store=temporary?sessionStorage:localStorage;
  if(value===null)store.removeItem(key);else store.setItem(key,value);
  return;
 }
 if(value===null)values.delete(key);else values.set(key,value);
 const journal='atlas.pending.'+key,entry=JSON.stringify({value,revision:crypto.randomUUID()});
 try{
  localStorage.setItem(journal,entry);
  if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
 }catch{/* Native preferences remain usable without WebView storage. */}
 writes=writes.then(async()=>{
  const {Preferences}=await import('@capacitor/preferences');
  if(value===null)await Preferences.remove({key});else await Preferences.set({key,value});
  if(webValue(journal,false)===entry)localStorage.removeItem(journal);
 }).catch(()=>console.warn('Native preferences unavailable; retaining local recovery data.'));
}
