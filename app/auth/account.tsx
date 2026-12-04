import {useState,useSyncExternalStore} from 'react';
import {Button} from '@/components/ui/button';
import {pilot} from './config';
import {createProvider,type AccountProvider} from './provider';

let instance:AccountProvider|undefined;
export function initializeAccount(){return instance??=createProvider(pilot!);}
export default function Account(){
 const provider=initializeAccount();
 const account=useSyncExternalStore(provider.subscribe,provider.snapshot);
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 async function act(action:()=>Promise<void>,message=''){
  setBusy(true);setStatus('');
  try{await action();setStatus(message);}catch{setStatus('Account action could not be completed. Check connectivity and retry.');}
  finally{setBusy(false);}
 }
 return <section aria-label="Optional account"><h3>Pilot account</h3><p>Study records stay on this device. Local profiles share this device session.</p>
 {account.hasSession?<><p>{account.email?'Signed in as '+account.email:'Checking saved session'}</p><Button disabled={busy} onClick={()=>void act(()=>provider.signOut(),'Choose an account to sign in again.')}>Sign out or switch account</Button></>:
 <form onSubmit={e=>{e.preventDefault();void act(async()=>{if(sent)await provider.verify(email,code.trim());else await provider.send(email);setSent(!sent);setCode('');},sent?'':'Check your email for a one-time code.');}}>
 <label>Email address<input type="email" autoComplete="email" value={email} required readOnly={sent} onChange={e=>setEmail(e.target.value)}/></label>
 {sent&&<label>One-time code<input required autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e=>setCode(e.target.value)}/></label>}
 <Button disabled={busy} type="submit">{sent?'Verify code':'Send email code'}</Button>
 {sent&&<Button disabled={busy} type="button" onClick={()=>{setSent(false);setCode('');}}>Change email</Button>}
 <Button disabled={busy} type="button" onClick={()=>void act(()=>provider.google())}>Continue with Google</Button></form>}
 <p role="status">{account.message||status}</p></section>;
}
