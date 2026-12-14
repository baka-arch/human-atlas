# Changelog

All notable changes to Human Atlas. Versions follow the Android `versionName`; dates are release dates. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]: planned 0.1.0-alpha

**Not released.** These are draft notes for the first planned Android alpha (`versionName 0.1.0-alpha`, `versionCode 1`, application ID `com.drriya.bhmsatlas`). No public APK, tag or GitHub Release exists, and publication is not authorized ([RELEASE.md](RELEASE.md), [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md)). The notes describe `main` as of this commit; the final section will be written against the commit that is actually released.

Human Atlas is a fork of [ashemag/human-atlas](https://github.com/ashemag/human-atlas) (MIT). This alpha adds BHMS study tools, offline Android packaging and a new interface to the upstream 3D viewer.

### Anatomy explorer

- BodyParts3D 4.0 adult male reference: 2,234 selectable meshes, 3,432 named concepts, 15 systems (CC BY 4.0, credited in the app).
- Orbit, zoom and tap to select; system layers and presets; explode into a spaced inventory; isolate with optional original colours; search by name or source identifier; distraction-free full screen.
- Anatomical labels, section-plane dissection, anchored structure callouts and an inspector with cited explanations.
- Adaptive graphics quality (Auto, Low, Balanced, Ultra) and progressive loading of the compressed model.

### BHMS study tools

- Clinical pathology: 40 modern summaries written from cited US federal health sources, labelled "not yet medically reviewed".
- Materia medica: H. C. Allen's keynotes and comparisons rebuilt from the 1899 public-domain edition, and Boericke 1927 keynotes and relationships, each with page citations and a historical-literature label.
- Disease index, remedy index and compare, repertory phrase matcher, and a self-scored clinical quiz.
- Study overview with study cards, practice, timed examinations and revision, recent results, most-missed structures and favourites; unfinished exams resume with their original deadline.

### Profiles and privacy

- Local profiles on the device (optional display name or guest), each with its own favourites, history and exam drafts; time-of-day greeting in the header.
- Export of learning progress as JSON to a location you choose.
- No accounts, analytics, advertising or tracking. Data stays on the device; Android cloud backup is off and backup rules exclude all app data from cloud backup and Android device-to-device transfer ([PRIVACY.md](PRIVACY.md)).
- In-app About now contains the privacy summary, the educational-use notice and all licence notices, all available offline.

### Android

- Fully offline from first launch: model, content, fonts and notices are bundled and verified by hash.
- Clinical Immersion interface: top navigation on larger screens, bottom navigation on phones, side rail in short landscape, sheets with detents.
- Predictive Back, theme-matched edge-to-edge system bars, display cutouts and keyboard handling.
- Meridian launcher icon (adaptive, round and Android 13 themed) and native splash screen in day and night.
- Day and night themes, local Inter typeface, optional generated ambient sound.
- Minimum Android 7.0 (API 24), target API 36.

### Content, licences and safeguards

- Every content corpus has a recorded source and licence ([CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md)); strict provenance validation passes.
- Upstream MIT licence, attribution, third-party notices for bundled web packages and Android libraries, and the Inter and Lucide licences ship in the app.
- Public builds require both strict provenance and the maintainer's release authorization; release signing is configured from the environment only.

### Known limitations

- **Reviews pending.** No medical, educator or editorial review has been completed. Historical homoeopathic texts are not evidence-based medical guidance ([DISCLAIMER.md](DISCLAIMER.md)).
- **Trademark search** for the Human Atlas name and Meridian mark is still open.
- **Physical-device coverage** is limited to the maintainer's iQOO 13. A private release-signed candidate (`fc4c0e2`, not published) passed the maintainer's 17-item device check on 2026-12-14 ([ANDROID-VALIDATION.md](ANDROID-VALIDATION.md), "Signed candidates"); an update from one release-signed build to the next has not been tested. Android, WebView and OEM variations are untested.
- **Rendering resolution** on some phones looks soft, especially in landscape (observation A6). This build raises the Balanced resolution on dense displays and adds a quick graphics control; measurements on a physical phone are still pending.
- **Data transfer:** app data is excluded from Android cloud backup and device-to-device transfer, so a new phone starts empty; export progress to move it. Manufacturer phone-cloning apps that use their own copy methods may not honour these rules, and the transfer exclusion has not yet been tested on a physical device.
- **No profile deletion** inside the app; uninstalling or clearing storage removes all local data. Profiles are not a privacy boundary on a shared device.
- **Moving from a test build** to the release-signed alpha requires uninstalling first (different signing key); export progress before doing so.
- **No accounts or sync.** The optional pilot sign-in in the code is disabled in this build; cross-device sync, subscriptions and iOS are not built.
- The anatomy model is a single adult male reference and does not show every structure or variation.
- Optional browser features (WebMCP) and the web build are outside the scope of this Android alpha.

[Unreleased]: https://github.com/baka-arch/human-atlas/tree/main
