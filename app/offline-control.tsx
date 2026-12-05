import {nativePlatform} from './platform';
import {useEffect,useRef,useState} from 'react';
import {Wifi} from 'lucide-react';
import {Button} from '@/components/ui/button';

export default function useOfflineControl(){
  const [status,setStatus]=useState('Preparing offline support…');
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const [online,setOnline]=useState(navigator.onLine);
  const active=useRef<() => void>(undefined);

  function request(type:'download'|'status'){
    if(nativePlatform())return;
    active.current?.();
    const worker=navigator.serviceWorker?.controller;
    if(!worker){setStatus('Offline storage unavailable. Reopen online to retry.');return;}
    const channel=new MessageChannel();
    let timer:ReturnType<typeof setTimeout>;
    const close=()=>{clearTimeout(timer);channel.port1.close();};
    active.current=close;
    const watchdog=()=>{clearTimeout(timer);timer=setTimeout(()=>{
      close();setBusy(false);setReady(false);setStatus('Offline setup paused. Close atlas tabs and reopen online to retry.');
    },30000);};
    setBusy(type==='download');
    watchdog();
    channel.port1.onmessage=({data})=>{
      if(data.progress!==undefined){setStatus(`Saving ${data.progress}/${data.total}`);watchdog();return;}
      close();setBusy(false);setReady(data.state==='ready');
      setStatus(data.state==='ready'?'Ready for offline use':data.reason || 'Download for offline');
    };
    worker.postMessage({type,entry:new URL(import.meta.url).pathname,gzip:typeof DecompressionStream!=='undefined'},[channel.port2]);
  }
  useEffect(()=>{
    if(nativePlatform()){setStatus('Bundled anatomy · available offline');return;}
    if(!import.meta.env.PROD)return;
    const refresh=()=>request('status');
    const network=()=>setOnline(navigator.onLine);
    refresh();
    navigator.serviceWorker?.addEventListener('controllerchange',refresh);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    return ()=>{active.current?.();navigator.serviceWorker?.removeEventListener('controllerchange',refresh);
      window.removeEventListener('online',network);window.removeEventListener('offline',network);};
  },[]);
  // The visible label can be truncated or collapsed on laptops; the name, tooltip and live region keep the full message.
  const label=`${online?'':'Offline · '}${status}`;
  return <Button variant="ghost" className="offline-status" disabled={!!nativePlatform()||busy||ready||!online} onClick={()=>request('download')} aria-label={label} title={label}>
    <Wifi size={16}/><span aria-live="polite">{label}</span>
  </Button>;
}
