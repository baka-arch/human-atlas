import {registerPlugin} from '@capacitor/core';

export const vault = registerPlugin<{
  read(options:{key:string}):Promise<{value?:string}>;
  write(options:{key:string;value:string|null}):Promise<void>;
  clear(options:{project:string}):Promise<void>;
  browse(options:{url:string}):Promise<void>;
}>('AtlasAuth');

// Web sessions live only in this tab's memory. Only the short-lived handshake
// crosses a redirect. Android encrypts both records using the device Keystore.
export function authStorage(project:string, native:boolean, sdkKey:string) {
  const memory = new Map<string,string>();
  const prefix = new URL(project).hostname.split('.')[0];
  async function read(key:string) {
    if(native) return (await vault.read({key:prefix+'.'+key})).value ?? null;
    return key==='session' ? memory.get(key)??null : sessionStorage.getItem(prefix+'.'+key);
  }
  async function write(key:string,value:string|null) {
    if(native) return vault.write({key:prefix+'.'+key,value});
    if(key==='session') {
      if(value===null) memory.delete(key); else memory.set(key,value);
    } else if(value===null) sessionStorage.removeItem(prefix+'.'+key);
    else sessionStorage.setItem(prefix+'.'+key,value);
  }
  function flowFor(key:string) {
    const match=key.slice(sdkKey.length).match(/^-flow-([a-zA-Z0-9_-]{8,64})-code-verifier$/);
    return match?.[1];
  }
  let retired = false;
  let writes = Promise.resolve();
  function mutate(action:()=>Promise<void>) {
    const next = writes.then(async()=>{if(!retired) await action();});
    writes = next.catch(()=>{});
    return next;
  }
  return {
    read,write,
    async clear() {
      // Retire this SDK instance before deleting data, including any queued refresh write.
      retired = true;
      await writes;
      const session = await read('session').catch(()=>null);
      if(native) await vault.clear({project:prefix});
      else {
        await write('session',null);
        await write('pending',null);
        await write('verifier',null);
      }
      memory.clear();
      return session;
    },
    adapter:{
      async getItem(key:string) {
        if(retired) return null;
        const flow=flowFor(key);
        if(flow){
          const saved=JSON.parse(await read('verifier')??'null');
          if(saved?.id===flow && saved.until>Date.now()) return saved.value;
          return null;
        }
        return key===sdkKey ? read('session') : memory.get(key)??null;
      },
      setItem(key:string,value:string) {return mutate(async()=>{
        const flow=flowFor(key);
        if(flow) return write('verifier',JSON.stringify({id:flow,value,until:Date.now()+600000}));
        if(key===sdkKey){
          const session=JSON.parse(value);
          delete session.provider_token;
          delete session.provider_refresh_token;
          return write('session',JSON.stringify(session));
        }
        memory.set(key,value);
      });},
      removeItem(key:string) {return mutate(async()=>{
        const flow=flowFor(key);
        if(flow && JSON.parse(await read('verifier')??'null')?.id===flow) await write('verifier',null);
        if(key===sdkKey) await write('session',null);
        else memory.delete(key);
      });}
    }
  };
}
