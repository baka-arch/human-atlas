import {nativePlatform} from './platform';
let manifest:Promise<{release:string;hashes:Record<string,string>;aliases:Record<string,string>}>|undefined;
function nativeManifest(){
 return manifest??=fetch('/native-release.json').then(r=>{if(!r.ok)throw Error('Bundled anatomy manifest unavailable');return r.json();})
  // A failed read must not be remembered, or every later chunk retry would fail with it.
  .catch(error=>{manifest=undefined;throw error;});
}
export async function fetchAtlas(path:string,options?:RequestInit){
 if(nativePlatform()!=='android')return fetch(path,options);
 const release=await nativeManifest();
 return fetch(release.aliases[path]??path,options);
}
export async function verifyNativeResponse(path:string,response:Response){
 if(nativePlatform()!=='android')return response;
 const release=await nativeManifest();
 const expected=release.hashes[new URL(path,location.href).pathname];
 const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
 const actual=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(!expected||expected!==actual)throw Error('Bundled anatomy failed its integrity check. Reinstall Human Atlas.');
 return response;
}
