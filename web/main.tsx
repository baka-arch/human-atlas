import {createRoot} from 'react-dom/client';
import {nativePlatform} from '../app/platform';
import ProfileApp from '../app/profile-app';
import '../app/globals.css';

const root = createRoot(document.getElementById('root')!);
if(nativePlatform()==='android'){
 Promise.all([import('../app/native-storage').then(m=>m.restoreNativeStorage()),import('../app/native-events').then(m=>m.startNativeEvents())])
  .catch(()=>console.warn('Native services unavailable')).finally(()=>root.render(<ProfileApp/>));
}else root.render(<ProfileApp/>);
window.addEventListener('pagehide', event => {
  // A cached history entry resumes with the same DOM and renderer.
  if (!event.persisted) root.unmount();
});
