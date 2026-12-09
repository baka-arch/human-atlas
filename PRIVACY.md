# Privacy

Human Atlas is an offline-first study app. Profiles, learning records and settings stay on your device. Human Atlas has no analytics, advertising, crash reporting or tracking code, and in the builds described here it makes no network requests of its own. This notice describes the planned **v0.1.0-alpha** for Android and the web build as they exist in this repository. It was checked against the code at the commit that added it (see "How these statements were verified"). A short version is in the app under **About this atlas → Privacy**, and it opens offline.

If the app changes what it stores or sends, this file and the in-app summary must change in the same pull request.

## What the app stores on your device

| Data | What it contains | Where it is kept |
| --- | --- | --- |
| Local profiles | A random profile ID, an optional display name (up to 40 characters, you choose it; it can be left empty for a guest), the profile type and its creation time. A backup copy of this list protects it from corruption | Browser: `localStorage` (`human-atlas.profiles.v1`, `.backup.v1`, `.recovery.v1`). Android: the app's private Preferences, mirrored in the app's private WebView storage |
| Learning records, per profile | Revision bookmarks, favourites, results of completed practice and examination sessions (date, mode, which structures were answered correctly, incorrectly or not at all), saved exam favourites from the clinical module, and whether isolated structures keep their original colours | Same as above, under keys starting `human-atlas.profile.v1.<profile id>.` |
| Unfinished examinations, per profile | The questions, your answers so far and the original deadline, so an exam survives a restart | Same as above. Android also keeps a short recovery journal so an interrupted write can be replayed on the next launch |
| Device settings | Day or night theme, graphics quality, labels on or off, and whether the systems panel is collapsed | Browser `localStorage`. Android: Preferences or the app's private WebView storage. Not tied to a profile |
| Offline copy of the app (web only) | The application files, the anatomy model and the bundled notices, cached by the service worker so the web app opens offline | The browser's Cache Storage for this site only. On Android these files are inside the installed app instead |

The header greeting ("Good morning, …") is computed on the device from the local display name and the device clock. It is not stored or sent anywhere.

Local profiles are a way to keep study records apart on a shared device. They are **not** accounts and not a privacy boundary: anyone who can open the app on that device or browser can switch to any profile and see its records. A temporary visit, offered when storage is unavailable, keeps data only for that visit.

The app does not ask for or collect your real name, email address, phone number, location, contacts, photos, camera, microphone or device identifiers. It does not read files you have not chosen to save.

## Network behaviour

- **Android alpha.** The anatomy model, all study content, the fonts and the licence notices are bundled in the APK and loaded from the app itself, so the app works in airplane mode from the first launch. Human Atlas's own code makes no network request in the alpha build. The APK still declares Android's `INTERNET` permission because the optional pilot account below needs it when a pilot is configured, and Capacitor apps include it by default.
- **Web build.** All files are served from the same site, and the service worker only caches requests to that site. After the first visit the app works offline. If a web version is published later, the web host necessarily receives the ordinary request information (such as IP address, browser user agent and requested file) when the files are downloaded. No web version is authorized for public release yet (RELEASE.md).
- **Links you tap.** Source, licence and citation links (for example BodyParts3D, MedlinePlus or the upstream repository) are ordinary links. Tapping one opens that website in your browser, which then applies its own privacy policy. The app sends no referrer with them.
- **Optional browser tools (WebMCP).** In browsers that offer it, the app registers two read-only anatomy tools (find a structure, open its detail panel). They do not expose profiles or learning records, and they pause during study sessions. Nothing is sent unless you use such a tool in your browser.
- **Ambient sound** is generated on the device. No audio is streamed or recorded.
- **System components** such as Android System WebView, Google Play services or your browser are outside the app and follow their own settings (for example Safe Browsing or crash reporting you have enabled for them).

## Backups and device transfer

- **Android, what the app sets.** The manifest keeps `android:allowBackup="false"` and adds two rule files that leave out every area where Android can back up app data (the app's private files, databases, Preferences, WebView storage, its app-specific external folder and the device-protected equivalents):
  - `android/app/src/main/res/xml/data_extraction_rules.xml` (`android:dataExtractionRules`, Android 12 and later) excludes all of it from **cloud backup** (such as Google Drive) and from **device-to-device transfer** (setting up a new phone by cable or direct wireless transfer). Cloud backup is additionally limited to devices that can encrypt it. No cross-platform transfer section is declared, so the app names no app on another platform to receive its data.
  - `android/app/src/main/res/xml/backup_rules.xml` (`android:fullBackupContent`, Android 11 and earlier, where `allowBackup="false"` already turns backup off) excludes the same areas as a second layer.
  - This covers local profiles and their backup and recovery copies, learning records, unfinished examinations, device settings, the native recovery journal and the pilot sign-in records. On a new phone set up through Android's backup or transfer, Human Atlas starts empty.
- **What this cannot guarantee.**
  - Android's documentation states that on devices from some manufacturers `allowBackup="false"` does not stop device-to-device transfer; that is why the rules above exclude it explicitly. Some manufacturers also ship their own phone-cloning or backup apps that may copy data by their own methods rather than through Android's backup service. Android does not document whether those apps honour these rules, and this has not been tested on any device, so it cannot be promised for every phone.
  - Anyone with root access to the phone, or developer tools on a debuggable build (the private test APKs are debug builds; the release build is not debuggable), can read the app's private storage directly.
  - Pilot sign-in records are encrypted with a key held in the Android Keystore that cannot be exported, so a copy of those records would not be readable on another device.
- **Browser.** Browsers do not back up site storage to a cloud service, but a browser profile that you sync or copy yourself may include it.
- **Moving your progress.** The only way the app itself moves your data off the device is an export that you start (below). To keep your progress on a new phone, export it first.

## Exporting your records

In Study, **Export progress JSON** saves the active profile's learning progress (bookmarks, favourites and completed results) as `human-atlas-progress.json`.

- On Android it opens the system "Save to" picker; nothing is written until you choose a location, and the file is then yours to keep, move or delete.
- In a browser it downloads the file through the browser's normal download flow.

The export is plain JSON and is not encrypted. It does not include other profiles, device settings or the pilot sign-in session.

## Removing your data

- **Android.** Uninstalling Human Atlas removes all of its profiles, learning records, unfinished exams, settings and journal. So does **Settings → Apps → Human Atlas → Storage → Clear storage**. Exported files you saved elsewhere are not touched. Export first if you want to keep your progress; an update signed with a different key (for example, moving from a debug test build to the release build) also requires uninstalling.
- **Browser.** Clear this site's data in the browser's settings (cookies and site data, including storage and cache) to remove profiles, records, settings and the offline copy.
- **Inside the app.** Study → **Reset learning history** erases the active profile's learning history, card favourites and bookmarks after a confirmation.
- There is no in-app control to delete a single profile yet (a deliberate Phase 7 decision; DESIGN.md decision log). Because there is no server copy, there is nothing for the maintainer to delete on your behalf.

## Accounts: disabled pilot versus future features

- **Today.** The code contains an optional private **pilot account** (email one-time code or Google sign-in) for testing with invited people only (AUTH-PILOT.md). It is active only when the build is made with the three `ATLAS_*` pilot settings. The planned v0.1.0-alpha and the private test APKs are built **without** them, so the alpha has no sign-in screen, no account and no authentication traffic. `scripts/check-auth-artifact.py` is used to confirm that a build contains no pilot configuration.
- **If a pilot build is ever used** (invited testers only, separate approval): signing in sends your email address or Google identity to the pilot's authentication service (Supabase); Android keeps the session encrypted with the Android Keystore, the web keeps it only in that tab's memory. Learning records, favourites and drafts still stay on the device. This notice must be updated before any such build is given to anyone.
- **Future, not built.** Accounts for everyone, syncing progress between devices, personalised profiles across devices and premium subscriptions are planned but do not exist. Before any of them ships, this notice will describe what is collected, where it is stored, who processes it, how long it is kept and how to delete it, and the in-app summary will change with it. Local data will only be linked to an account through an explicit step you choose.

## Children

Human Atlas is intended for students and educators in professional medical education, not for children. It collects no personal information from anyone.

## How these statements were verified

Checked against the source on branch `docs/alpha-release-preparation` (based on integration `19279f6`), 2026-12-09:

- Backup and transfer rules (added on branch `fix/android-backup-privacy`, based on integration `4b4fad2`, 2026-12-09): the manifest attributes and both rule files above. `scripts/test-backup-rules.mjs` checks that every domain stays excluded and that weakened variants are rejected; `scripts/validate-apk-backup.py` checks that the built APK carries the same attributes and rules. The rule formats and the manufacturer caveat follow [Back up user data with Auto Backup](https://developer.android.com/identity/data/autobackup) and [Android 12 backup and restore changes](https://developer.android.com/about/versions/12/backup-restore), checked 2026-12-09. Whether a new phone actually starts empty after a transfer has not yet been tested on a physical device.

- Storage keys and Android Preferences use: `app/native-storage.ts`, `app/profile-model.ts`, `app/profile-store.ts`, `app/night-theme.ts`, `app/favorites.ts` (LOCAL-PROFILES.md describes migration and recovery).
- Network: the app's only `fetch` calls are to its own files (`app/page.tsx` model catalogue, `app/native-integrity.ts`, `app/licence-notices.tsx`) and the pilot client in `app/auth/provider.ts`, which is created only when `app/auth/config.ts` finds a pilot configuration. `build/worker.js` ignores requests to other origins. No analytics or telemetry package is in `package.json`.
- A browser regression (`scripts/test-privacy-browser.py`) records every request while a fresh guest goes through onboarding, opens About, the privacy summary and every licence notice, and fails on any request to another origin. It also reopens About with the network switched off.
- Android: `android/app/src/main/AndroidManifest.xml` (`allowBackup="false"`, `INTERNET` permission only), `AtlasFilesPlugin.java` (export uses `ACTION_CREATE_DOCUMENT`), `capacitor.config.json` (WebView debugging off). Android backup behaviour: [Back up user data with Auto Backup](https://developer.android.com/identity/data/autobackup), checked 2026-12-09.

Physical-device network monitoring of the APK has not been done; the statements above rest on the source, the browser regression and the airplane-mode device tests recorded in ANDROID-VALIDATION.md.

## Contact

This is a private alpha maintained by the project owner. Questions or requests about privacy can be raised through the repository's issue tracker once the release is public; until then, through the maintainer directly.
