import {AuthClient,type Session} from '@supabase/auth-js';
import {App} from '@capacitor/app';
import {nativePlatform} from '../platform';
import {authStorage,vault} from './storage';
import type {Pilot} from './config';

export interface AccountProvider {
  subscribe(listener:()=>void):()=>void;
  snapshot():{email:string;message:string;hasSession:boolean};
  send(email:string):Promise<void>;
  verify(email:string,token:string):Promise<void>;
  google():Promise<void>;
  signOut():Promise<void>;
}
export function createProvider(config:Pilot):AccountProvider {
  const native=nativePlatform()==='android';
  const redirect='https://'+config.host+(native?'/auth/android':'/');
  const authUrl=config.project+'/auth/v1';
  const request:typeof fetch=(input,init)=>fetch(input,{
    ...init,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'
  });
  function openClient() {
    const storageKey = 'atlas-'+crypto.randomUUID();
    const store = authStorage(config.project,native,storageKey);
    const client = new AuthClient({url:authUrl,headers:{apikey:config.key},fetch:request,
      experimental:{appendPkceFlowIdToRedirects:true},flowType:'pkce',detectSessionInUrl:false,storageKey,storage:store.adapter});
    const {data:{subscription}} = client.onAuthStateChange((event,session)=>{
      if(event!=='INITIAL_SESSION'||session) changed(session);
    });
    return {client,store,subscription};
  }
  const listeners=new Set<()=>void>();
  let view={email:'',message:'',hasSession:false},generation=0,expiry=0;
  let operation=false;
  function publish(email:string,message='',hasSession=view.hasSession) {view={email,message,hasSession};listeners.forEach(fn=>fn());}
  function changed(session:Session|null) {
    const ticket=++generation;
    clearTimeout(expiry);
    publish('','',!!session);
    if(!session) return;
    // Check identity online before displaying a restored account. A late answer
    // after sign-out or rotation cannot republish an older identity.
    // Read the user without letting an old SDK getUser failure mutate a newer session.
    void request(authUrl+'/user',{headers:{apikey:config.key,Authorization:'Bearer '+session.access_token},
      signal:AbortSignal.timeout(15000)}).then(async response=>{
      const user=response.ok?await response.json():null;
      if(ticket!==generation) return;
      const remaining=(session.expires_at??0)*1000-Date.now();
      if(user?.id!==session.user.id||!user?.email_confirmed_at||!user.email||remaining<=0) {
        publish('','Account verification unavailable. Local study is available.');return;
      }
      publish(user.email);
      expiry=window.setTimeout(()=>{if(ticket===generation)publish('','Session expired. Sign in again.');},remaining);
    }).catch(()=>{if(ticket===generation)publish('','Account verification unavailable.');});
  }
  let {client,store,subscription} = openClient();
  let clearing = false;
  function revalidate(){
    if(clearing) return;
    const ticket=generation;
    void client.getSession().then(({data})=>{if(ticket===generation)changed(data.session);})
      .catch(()=>{if(ticket===generation)changed(null);});
  }
  window.addEventListener('online',revalidate);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)revalidate();});
  window.addEventListener('pageshow',event=>{if(event.persisted)revalidate();});
  async function run(action:()=>Promise<void>) {
    if(operation)throw new Error('Account action in progress.');
    operation=true;
    try {await action();} finally {operation=false;}
  }
  async function callback(raw:string) {
    const url=new URL(raw);
    if(url.origin+url.pathname!==redirect||url.username||url.password||url.hash||
       url.searchParams.size!==2||!url.searchParams.get('sb_flow_id')||!url.searchParams.get('code')) return;
    await run(async()=>{
      const pending=JSON.parse(await store.read('pending')??'null');
      if(!pending||pending.flow!==url.searchParams.get('sb_flow_id')||pending.deadline<=Date.now())throw new Error('Expired sign-in');
      await store.write('pending',null);
      const {error}=await client.exchangeCodeForSession(url.searchParams.get('code')!,{flowId:pending.flow});
      if(error)throw error;
    });
  }
  const receive=(url:string)=>{void callback(url).catch(()=>publish(view.email,'Sign-in link expired or invalid. Please retry.'));};
  if(native) {
    void App.addListener('appUrlOpen',event=>receive(event.url)).then(async()=>{
      const launch=await App.getLaunchUrl();if(launch?.url)receive(launch.url);
    }).catch(()=>publish('','Android sign-in links unavailable.'));
  } else if(location.search && location.origin+location.pathname===redirect) {
    const raw=location.href;
    if(new URL(raw).searchParams.has('code')||new URL(raw).searchParams.has('error')) {
      history.replaceState(history.state,'',location.pathname);
      receive(raw);
    }
  }
  return {
    snapshot:()=>view,subscribe(fn){listeners.add(fn);return ()=>{listeners.delete(fn);};},
    send:email=>run(async()=>{
      await store.write('pending',null);
      const {error}=await client.signInWithOtp({email,options:{shouldCreateUser:false}});
      if(error)throw error;
    }),
    verify:(email,token)=>run(async()=>{
      const {error}=await client.verifyOtp({email,token,type:'email'});if(error)throw error;
    }),
    google:()=>run(async()=>{
      if(!native && location.origin+'/'!==redirect)throw new Error('Unexpected origin');
      const {data,error}=await client.signInWithOAuth({provider:'google',options:{redirectTo:redirect,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}});
      if(error||!data.flowId||!data.url||new URL(data.url).searchParams.get('code_challenge_method')?.toLowerCase()!=='s256')throw new Error('Secure sign-in unavailable');
      await store.write('pending',JSON.stringify({flow:data.flowId,deadline:Date.now()+600000}));
      if(native)await vault.browse({url:data.url});else location.assign(data.url);
    }),
    signOut:()=>run(async()=>{
      const ticket = ++generation;
      clearTimeout(expiry);
      clearing = true;
      subscription.unsubscribe();
      void client.dispose();
      let session: string|null;
      try {
        session = await store.clear();
      } catch {
        publish('','Device credentials could not be cleared. Retry sign-out.',true);
        throw new Error('Credential storage unavailable');
      }
      ({client,store,subscription} = openClient());
      clearing = false;
      publish('','',false);
      // Use the last access token directly. The SDK's signOut can wait for an
      // expired session to refresh before touching local storage.
      let token: unknown;
      try {token = session && JSON.parse(session)?.access_token;} catch {return;}
      if(typeof token !== 'string') return;
      const unconfirmed = ()=>{
        if(generation===ticket)publish('','Signed out on this device. Server revocation could not be confirmed.',false);
      };
      void request(authUrl+'/logout?scope=local',{
        method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+token},
        signal:AbortSignal.timeout(8000)
      }).then(response=>{if(!response.ok)unconfirmed();}).catch(unconfirmed);
    })
  };
}
