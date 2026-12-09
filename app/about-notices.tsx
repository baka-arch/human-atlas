import type {ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';
import {HISTORICAL_NOTICE, MODERN_NOTICE} from './content-provenance';
import {pilot} from './auth/config';

// Compiled into the application bundle, so these notices open offline on the web and in the APK.
// Keep them in step with PRIVACY.md and DISCLAIMER.md: change all three together.

function Disclosure({title, detail, children}: {title: string; detail: string; children: ReactNode}) {
  return <details className="licence-notice about-notice">
    <summary><span><span>{title}</span><small>{detail}</small></span><ChevronDown size={16} aria-hidden/></summary>
    <div className="about-notice-body">{children}</div>
  </details>;
}

export function EducationalUse() {
  return <section className="about-notices" aria-labelledby="educational-use-heading">
    <h3 id="educational-use-heading">Educational use</h3>
    <p>Human Atlas is an educational app for anatomy and BHMS study. It is not a medical device and does not diagnose, treat, prescribe or give medical advice. For a health problem, see a qualified, registered health professional.</p>
    <p>Medical and educator reviews of this content are still pending. Source records confirm redistribution rights, not medical accuracy, and the content may contain errors.</p>
    <Disclosure title="Historical texts and modern summaries" detail="How the two kinds of clinical content differ">
      <p><strong>Historical homoeopathic literature.</strong> Remedy keynotes and comparisons from Allen (1899) and Boericke (1927), with the repertory phrases and quiz clues drawn from them, are shown as historical teaching for the BHMS curriculum, with page citations. They are not evidence-based medical guidance. Each record is marked: “{HISTORICAL_NOTICE}”</p>
      <p><strong>Modern medical summaries.</strong> Pathology summaries are written from cited public health sources and are marked: “{MODERN_NOTICE}”</p>
      <p>The anatomy is one adult male reference model and does not show every structure or variation. Notices, citations and source links on each record always remain in place.</p>
    </Disclosure>
  </section>;
}

export function PrivacySummary() {
  return <section className="about-notices" aria-labelledby="privacy-heading">
    <h3 id="privacy-heading">Privacy</h3>
    <p>Your profiles, learning records and settings stay on this device. Human Atlas has no accounts, analytics, advertising or tracking, and it does not send your study data anywhere.</p>
    <Disclosure title="What is stored on this device" detail="Profiles, learning records and settings">
      <ul>
        <li>Local profiles: an optional display name you choose (or guest) and a random profile ID.</li>
        <li>For each profile: bookmarks, favourites, completed study and exam results, and any unfinished exam with its deadline.</li>
        <li>Device settings: theme, graphics quality, labels and panel layout.</li>
        <li>On the web, an offline copy of the app and anatomy model for this site only.</li>
      </ul>
      <p>Profiles are not accounts or a privacy boundary: anyone using this device can switch to any profile. The greeting is made on the device from the display name and the clock.</p>
    </Disclosure>
    <Disclosure title="Export and removal" detail="Your copy, and how to delete everything">
      <p><strong>Export.</strong> Study → Export progress JSON saves the active profile’s bookmarks, favourites and results to a place you choose. The file is not encrypted.</p>
      <p><strong>Reset.</strong> Study → Reset learning history erases the active profile’s history, card favourites and bookmarks.</p>
      <p><strong>Remove everything.</strong> On Android, uninstall Human Atlas or clear its storage in system settings. In a browser, clear this site’s data. This cannot be undone, so export first if you want to keep your progress.</p>
    </Disclosure>
    <Disclosure title="Network, backup and accounts" detail="Offline use and what is not built yet">
      <p><strong>Network.</strong> The anatomy model, content and notices are part of the app, so it works offline. Links to sources and licences open the website in your browser only when you tap them.</p>
      <p><strong>Backup and phone transfer.</strong> On Android, Human Atlas data is left out of cloud backups and of Android’s transfer to a new phone, so a new phone starts empty. Some manufacturers’ phone-cloning apps use their own copy methods, which these settings may not control. To move your progress, use Export progress JSON.</p>
      {pilot
        ? <p><strong>Accounts.</strong> This test build includes an optional private pilot sign-in for invited testers. Signing in sends your email address or Google identity to the pilot sign-in service; your learning records still stay on this device.</p>
        : <p><strong>Accounts.</strong> Sign-in is turned off in this version.</p>}
      <p>Accounts for everyone, sync between devices and subscriptions are planned but not built. This notice will change before any of them is offered.</p>
    </Disclosure>
  </section>;
}
