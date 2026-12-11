import {useEffect,useId,useState,useSyncExternalStore} from 'react';
import {Loader2,LogOut,Mail,UserRound,WifiOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {pilot} from './config';
import {createProvider,type AccountProvider} from './provider';

let instance:AccountProvider|undefined;
export function initializeAccount(){return instance??=createProvider(pilot!);}
type Pending=''|'email'|'google'|'signout';
function useOnline(){
 const [online,setOnline]=useState(()=>navigator.onLine);
 useEffect(()=>{
  const update=()=>setOnline(navigator.onLine);
  addEventListener('online',update);addEventListener('offline',update);
  return ()=>{removeEventListener('online',update);removeEventListener('offline',update);};
 },[]);
 return online;
}
export default function Account(){
 const provider=initializeAccount();
 const account=useSyncExternalStore(provider.subscribe,provider.snapshot);
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 // Presentation only: which action is running and whether the last one failed.
 const [pending,setPending]=useState<Pending>(''),[failed,setFailed]=useState(false);
 const online=useOnline();
 const id=useId(),emailId=id+'-email',codeId=id+'-code',statusId=id+'-status';
 async function act(action:()=>Promise<void>,message='',kind:Pending='email'){
  setBusy(true);setStatus('');setPending(kind);setFailed(false);
  try{await action();setStatus(message);}catch{setStatus('Account action could not be completed. Check connectivity and retry.');setFailed(true);}
  finally{setBusy(false);setPending('');}
 }
 const spinner=(kind:Pending)=>pending===kind&&<Loader2 className="account-spinner" size={16} aria-hidden="true"/>;
 const message=account.message||status;
 return <section className="account-section" aria-label="Optional account" aria-busy={busy}>
 <div className="account-head"><h3>Pilot account</h3><span className="account-badge">Optional</span></div>
 <p className="account-note">Study records stay on this device. Local profiles share this device session.</p>
 {!online&&<p className="account-offline"><WifiOff size={16} aria-hidden="true"/><span>You are offline. Signing in needs a connection; local profiles keep working.</span></p>}
 {account.hasSession?<div className="account-signed">
  <div className="account-identity"><span className="profile-avatar" aria-hidden="true"><UserRound size={16}/></span><p>{account.email?'Signed in as '+account.email:'Checking saved session'}</p></div>
  <Button variant="outline" className="account-secondary" disabled={busy} onClick={()=>void act(()=>provider.signOut(),'Choose an account to sign in again.','signout')}>{spinner('signout')||<LogOut size={16} aria-hidden="true"/>}Sign out or switch account</Button>
 </div>:
 <form className="account-form" aria-describedby={message?statusId:undefined} onSubmit={e=>{e.preventDefault();void act(async()=>{if(sent)await provider.verify(email,code.trim());else await provider.send(email);setSent(!sent);setCode('');},sent?'':'Check your email for a one-time code.');}}>
 <label htmlFor={emailId}>Email address</label>
 <input id={emailId} type="email" autoComplete="email" value={email} required readOnly={sent} onChange={e=>setEmail(e.target.value)} aria-invalid={failed&&!sent||undefined}/>
 {sent&&<><label htmlFor={codeId}>One-time code</label>
 <input id={codeId} className="account-code" required autoComplete="one-time-code" inputMode="numeric" value={code} onChange={e=>setCode(e.target.value)} aria-invalid={failed||undefined}/></>}
 <div className="account-actions">
  <Button className="account-primary" disabled={busy} type="submit">{spinner('email')||<Mail size={16} aria-hidden="true"/>}{sent?'Verify code':'Send email code'}</Button>
  {sent&&<Button variant="ghost" className="account-secondary" disabled={busy} type="button" onClick={()=>{setSent(false);setCode('');}}>Change email</Button>}
 </div>
 <p className="account-divider" aria-hidden="true"><span>or</span></p>
 <Button variant="outline" className="account-secondary account-google" disabled={busy} type="button" onClick={()=>void act(()=>provider.google(),'','google')}>{spinner('google')}Continue with Google</Button></form>}
 <p role="status" id={statusId} className="account-status" data-tone={failed&&!account.message?'error':undefined}>{message}</p></section>;
}
