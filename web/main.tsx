import {createRoot} from 'react-dom/client';
import Home from '../app/page';
import '../app/globals.css';

const root = createRoot(document.getElementById('root')!);
root.render(<Home/>);
window.addEventListener('pagehide', event => {
  // A cached history entry resumes with the same DOM and renderer.
  if (!event.persisted) root.unmount();
});
