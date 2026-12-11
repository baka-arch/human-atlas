import {readProfileData,writeProfileData} from './profile-store';
// Tiny localStorage-backed favorites store shared across components.
import {useSyncExternalStore} from 'react';

export interface Favorite {key:string;organ:string;pathology?:string}
const KEY='bhms-exam-favorites';
const cached=new Map<string,{raw:string|null;value:Favorite[]}>();
const listeners=new Set<()=>void>();

function read(raw:string|null):Favorite[]{
 try {
  const saved:unknown=JSON.parse(raw??'[]');
  if(!Array.isArray(saved))return [];
  const unique=new Map<string,Favorite>();
  for(const item of saved){
   if(!item || typeof item.organ!=='string' || !item.organ.trim())continue;
   if(item.pathology!==undefined && (typeof item.pathology!=='string' || !item.pathology.trim()))continue;
   if(item.key!==`${item.organ}::${item.pathology??''}`)continue;
   unique.set(item.key,{key:item.key,organ:item.organ,pathology:item.pathology});
  }
  return [...unique.values()];
 }catch{return [];}
}
function get(id:string):Favorite[]{
 const raw=readProfileData(id,KEY),previous=cached.get(id);
 if(previous?.raw===raw)return previous.value;
 const value=read(raw);cached.set(id,{raw,value});return value;
}
function write(id:string,next:Favorite[]){writeProfileData(id,KEY,JSON.stringify(next));listeners.forEach(l=>l());}
export function toggleFavorite(f:Favorite,id:string){const cur=get(id);write(id,cur.some(x=>x.key===f.key)?cur.filter(x=>x.key!==f.key):[...cur,f]);}
export function isFavorite(key:string,id:string){return get(id).some(x=>x.key===key);}
function subscribe(l:()=>void){listeners.add(l);window.addEventListener('storage',l);return()=>{listeners.delete(l);window.removeEventListener('storage',l);};}
export function useFavorites(id:string):Favorite[]{return useSyncExternalStore(subscribe,()=>get(id),()=>get(id));}
