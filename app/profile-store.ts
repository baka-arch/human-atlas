import {readStored,writeStored,confirmStored,reportStorageFailure} from './native-storage';
import {profileBackupKey,profileRegistryKey,profileDataKeys,profileKey,parseProfiles,type LocalProfile,type ProfileDataKey,type ProfileRegistry} from './profile-model';

export function readProfiles(){return parseProfiles(readStored(profileRegistryKey))??parseProfiles(readStored(profileBackupKey));}
const temporaryData=new Map<string,string|null>();
export function readProfileData(id:string,key:ProfileDataKey){
 const physical=profileKey(id,key);
 return temporaryData.has(physical)?temporaryData.get(physical)!:readStored(physical);
}
export function writeProfileData(id:string,key:ProfileDataKey,value:string|null){
 const physical=profileKey(id,key);
 try{writeStored(physical,value);temporaryData.delete(physical);}
 catch{temporaryData.set(physical,value);reportStorageFailure();}
}

async function saveVerified(key:string,value:string){
 writeStored(key,value);
 await confirmStored(key,value);
 if(readStored(key)!==value)throw new Error('Profile could not be saved. Check available device storage and retry.');
}
async function commitRegistry(next:ProfileRegistry){
 const current=readProfiles();
 const damaged=readStored(profileRegistryKey);
 if(damaged&&!parseProfiles(damaged)&&!readStored('human-atlas.profiles.recovery.v1'))await saveVerified('human-atlas.profiles.recovery.v1',damaged);
 await saveVerified(profileBackupKey,JSON.stringify(current??next));
 await saveVerified(profileRegistryKey,JSON.stringify(next));
 // The verified primary is the commit point. A failed backup refresh must not
 // leave the UI on the old profile or invite a duplicate creation on retry.
 // Keep the old backup; native journaling or the next transaction repairs it.
 try{await saveVerified(profileBackupKey,JSON.stringify(next));}
 catch{reportStorageFailure();}
 return next;
}
async function locked<T>(operation:()=>Promise<T>):Promise<T>{
 if(navigator.locks)return navigator.locks.request('human-atlas-profiles',operation);
 return operation();
}
export function createProfile(displayName:string){
 return locked(async()=>{
  const current=readProfiles();
  const profile:LocalProfile={id:crypto.randomUUID(),displayName:displayName.trim().slice(0,40),kind:'local',createdAt:new Date().toISOString()};
  if(!current){
   // Publish ownership only after every legacy record is copied and verified.
   // Originals stay intact, including malformed records for later recovery.
   try{
    for(const key of profileDataKeys){
     const original=readStored(key,key==='human-atlas.spotter.v1')??readStored(key);
     if(original!==null)await saveVerified(profileKey(profile.id,key),original);
    }
   }catch(problem){
    // This ID has never been published. Release only its partial copies so a
    // quota failure does not consume more space on each retry. Keep originals.
    for(const key of profileDataKeys){try{writeStored(profileKey(profile.id,key),null);}catch{/* Retry remains possible if cleanup is denied. */}}
    throw problem;
   }
  }
  const next:ProfileRegistry=current?{...current,activeId:profile.id,profiles:[...current.profiles,profile]}:
   {version:1,activeId:profile.id,legacyOwnerId:profile.id,profiles:[profile]};
  return commitRegistry(next);
 });
}
export function selectProfile(id:string){
 return locked(async()=>{
  const current=readProfiles();
  if(!current?.profiles.some(p=>p.id===id))throw new Error('This local profile could not be found.');
  return commitRegistry({...current,activeId:id});
 });
}
export function renameProfile(id:string,displayName:string){
 return locked(async()=>{
  const current=readProfiles();
  if(!current?.profiles.some(p=>p.id===id))throw new Error('This local profile could not be found.');
  return commitRegistry({...current,activeId:id,profiles:current.profiles.map(p=>p.id===id?{...p,displayName:displayName.trim().slice(0,40)}:p)});
 });
}
