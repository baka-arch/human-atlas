import {nativePlatform} from './platform';

// Let the first model requests pass through the worker on a fresh installation.
// Storage restrictions or a slow install must not block online exploration.
export const offlineStartup = (async () => {
  if (nativePlatform() || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  const installed = workers.register('/sw.js', {updateViaCache:'none'});
  if (workers.controller) { void installed.catch(()=>{}); return; }
  let finish: () => void = () => {};
  const controlled = new Promise<void>(resolve => { finish = resolve; });
  workers.addEventListener('controllerchange', finish);
  const timeout = setTimeout(finish, 3500);
  try {
    await Promise.race([controlled, installed.then(()=>controlled)]);
  } catch { /* Continue online when service workers are unavailable. */ }
  finally { clearTimeout(timeout); workers.removeEventListener('controllerchange', finish); }
})();
