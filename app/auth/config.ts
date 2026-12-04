import {nativePlatform} from '../platform';
export interface Pilot {project:string; key:string; host:string}
declare const __ATLAS_PILOT__: Pilot|null;
// Treat a build copied to another host, insecure web origins and unsupported
// native platforms as local-only installations.
export const pilot = __ATLAS_PILOT__ && window.isSecureContext &&
  (nativePlatform()==='android' || (!nativePlatform() && location.origin==='https://'+__ATLAS_PILOT__.host))
  ? __ATLAS_PILOT__ : null;
