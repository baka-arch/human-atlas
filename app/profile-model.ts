export const profileRegistryKey='human-atlas.profiles.v1';
export const profileBackupKey='human-atlas.profiles.backup.v1';
export const profileDataKeys=['bhms-exam-favorites','human-atlas.learning.v1','human-atlas.spotter.v1','atlas-isolation-colours'] as const;
export type ProfileDataKey=typeof profileDataKeys[number];
export interface LocalProfile {id:string;displayName:string;kind:'local';createdAt:string}
export interface ProfileRegistry {version:1;activeId:string;legacyOwnerId:string|null;profiles:LocalProfile[]}
const idPattern=/^[a-zA-Z0-9-]{1,80}$/;
export function profileKey(id:string,key:ProfileDataKey){
 if(!idPattern.test(id))throw new Error('Invalid local profile identifier');
 return `human-atlas.profile.v1.${id}.${key}`;
}
export function logicalDataKey(key:string):string {
 return profileDataKeys.find(name=>key.endsWith('.'+name))??key;
}
export function parseProfiles(raw:string|null):ProfileRegistry|null {
 try{
  const value=JSON.parse(raw??'null');
  if(value?.version!==1||!Array.isArray(value.profiles)||!value.profiles.length)return null;
  const ids=new Set<string>();
  for(const p of value.profiles){
   if(!p||typeof p.id!=='string'||!idPattern.test(p.id)||ids.has(p.id)||p.kind!=='local'||
    typeof p.displayName!=='string'||p.displayName.length>40||typeof p.createdAt!=='string'||!Number.isFinite(Date.parse(p.createdAt)))return null;
   ids.add(p.id);
  }
  if(!ids.has(value.activeId)||(value.legacyOwnerId!==null&&!ids.has(value.legacyOwnerId)))return null;
  return {version:1,activeId:value.activeId,legacyOwnerId:value.legacyOwnerId,profiles:value.profiles.map((p:LocalProfile)=>({id:p.id,displayName:p.displayName,kind:'local',createdAt:p.createdAt}))};
 }catch{return null;}
}
// Leading honorifics that should not decide a profile's avatar initial ("Dr. Riya" shows R).
const honorific=/^(?:dr|prof|professor|mr|mrs|ms|mx|miss|sir|smt|shri|sri)\.?\s+/i;
/** Avatar initial for a local display name: the first letter after common honorifics, or G for a guest. */
export function profileInitial(name:string):string{
 let rest=name.trim();
 for(let next=rest.replace(honorific,'');next&&next!==rest;next=rest.replace(honorific,''))rest=next.trim();
 return Array.from(rest)[0]?.toLocaleUpperCase()??'G';
}
