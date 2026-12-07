import {createRoot} from 'react-dom/client';
import {nativePlatform} from '../app/platform';
import ProfileApp from '../app/profile-app';
import {releaseParkedViewerResources} from '../app/scene';
import '../app/globals.css';
import '../app/shell.css';
import '../app/explorer.css';
import '../app/clinical.css';
import '../app/profiles.css';

import {pilot} from '../app/auth/config';
// Process cold callbacks even when the profile sheet is closed.
if(pilot&&(nativePlatform()==='android'||location.search.includes('code=')||location.search.includes('error='))){
 void import('../app/auth/account').then(m=>m.initializeAccount()).catch(()=>console.warn('Account unavailable'));
}
const root = createRoot(document.getElementById('root')!);
if(nativePlatform()==='android'){
 Promise.all([import('../app/native-storage').then(m=>m.restoreNativeStorage()),import('../app/native-events').then(m=>m.startNativeEvents())])
  .catch(()=>console.warn('Native services unavailable')).finally(()=>root.render(<ProfileApp/>));
}else root.render(<ProfileApp/>);
window.addEventListener('pagehide', event => {
  // A cached history entry resumes with the same DOM and renderer.
  if (!event.persisted) {
    root.unmount();
    // Unmounting parks the viewer's catalogue resources for a remount that will not come.
    releaseParkedViewerResources();
  }
});
