import {useState} from 'react';
import {ArrowUpRight,ChevronDown} from 'lucide-react';
import {verifyNativeResponse} from './native-integrity';

// Every file below ships in the offline shell and the Android assets (build/offline.ts).
export const LICENCE_NOTICES = [
  {path: '/ATTRIBUTION.md', title: 'Sources and attribution', detail: 'Upstream credit, BodyParts3D and content sources'},
  {path: '/LICENSE.txt', title: 'Human Atlas licence', detail: 'MIT License, Copyright (c) 2026 ashemag'},
  {path: '/THIRD-PARTY-NOTICES.txt', title: 'Open-source notices', detail: 'Bundled packages and Android libraries'},
  {path: '/fonts/Inter-LICENSE.txt', title: 'Inter typeface licence', detail: 'SIL Open Font License 1.1'},
  {path: '/ICON-LICENSE.txt', title: 'Lucide icon licence', detail: 'ISC License, Feather-derived icons MIT'},
] as const;

type Loaded = {status: 'loading'} | {status: 'ready'; text: string} | {status: 'error'};

function Notice({path, title, detail}: (typeof LICENCE_NOTICES)[number]) {
  const [state, setState] = useState<Loaded | null>(null);
  const load = () => {
    if (state?.status === 'ready' || state?.status === 'loading') return;
    setState({status: 'loading'});
    fetch(path).then(async response => {
      if (!response.ok) throw Error(path);
      await verifyNativeResponse(path, response);
      setState({status: 'ready', text: await response.text()});
    }).catch(() => setState({status: 'error'}));
  };
  return <details className="licence-notice" onToggle={event => { if (event.currentTarget.open) load(); }}>
    <summary><span><span>{title}</span><small>{detail}</small></span><ChevronDown size={16} aria-hidden/></summary>
    {state?.status === 'ready'
      ? <pre tabIndex={0} aria-label={title + ' text'}>{state.text}</pre>
      : <p role="status">{state?.status === 'error' ? 'This notice could not be loaded. Reinstall or reload Human Atlas.' : 'Loading…'}</p>}
  </details>;
}

export function LicenceNotices() {
  return <section className="licence-notices" aria-labelledby="licence-notices-heading">
    <h3 id="licence-notices-heading">Licences and notices</h3>
    <p>Human Atlas is derived from Human Atlas by ashemag, released under the MIT License. These notices are stored in the app and open offline.</p>
    <a href="https://github.com/ashemag/human-atlas" target="_blank" rel="noreferrer">Upstream repository <ArrowUpRight size={14}/></a>
    {LICENCE_NOTICES.map(notice => <Notice key={notice.path} {...notice}/>)}
  </section>;
}
