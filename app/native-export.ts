import {nativePlatform} from './platform';
import {registerPlugin} from '@capacitor/core';
const files=registerPlugin<{save(options:{json:string}):Promise<{cancelled:boolean}>}>('AtlasFiles');
export async function exportProgress(progress:unknown){
 const json=JSON.stringify(progress,null,2);
 if(nativePlatform()==='android'){await files.save({json});return;}
 const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='human-atlas-progress.json';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
