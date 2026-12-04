# Android integration evidence

The native platform uses application ID com.drriya.bhmsatlas and display name Human Atlas. It hosts the shared React, Vite and Three.js application. Launcher and splash images reuse existing application artwork. Capacitor native inset handling, viewport-fit=cover and CSS safe areas support Android edge-to-edge display. Orientation remains unlocked. INTERNET supports optional audio streams. JSON export uses ACTION_CREATE_DOCUMENT without external storage permissions or temporary files. Backups are disabled to keep study records app-private.

## Offline and durable data

The Capacitor copy hook checks retained assets against the web release SHA-256 manifest, then keeps compressed geometry, current versioned metadata, shell, study chunks and notices. Raw buffers and duplicate unversioned models are excluded. The native manifest retains the web release ID. Each model response is checked before decoding or publishing geometry. The APK's read-only bundle updates as a unit.

Native installs skip the browser service worker and offer no separate pack download. A future dataset updater must stage files in release-specific app-private directories and verify every hash before atomically changing its active pointer. No dataset updater is implemented here. Android's package installer handles insufficient space for APK installation.

Preferences hydrate before React mounts. Migration validates scalar settings and versioned envelopes. Existing catalogue-aware learning and favorite parsers validate their contents. A serialized native write queue and WebView journal retain recovery records if a write fails. Original records remain after migration. Native examinations use Preferences and a persistent local mirror, supporting recovery after sessionStorage loss. An abrupt OS kill before both stores commit remains a timing limitation. Corrupted records fall through to validated defaults.

## Lifecycle, Back and export

Capacitor app-state events feed renderer suspension and gesture cancellation. The React tree stays mounted during backgrounding, retaining selection, camera, clipping and dissection. Examination deadlines use wall-clock time on resume. Native ambient audio stops when backgrounded and requires user interaction to restart. Permanent departure keeps the existing resource disposal and deferred context retirement.

An active learning panel consumes Back first and asks for confirmation before pausing an unfinished session. Other dialogs, menus, view pickers, panels and details close in order. Root Back traverses available history or minimizes the application. AndroidX Back dispatch and the manifest opt-in support Android gesture dispatch. Predictive preview animation requires device verification.

The export plugin writes versioned UTF-8 JSON directly to the chosen document URI. Cancellation preserves progress. Write failure returns an error to the UI. Browser downloads retain their existing path.

## Evidence and limitations

Capacitor platform creation and synchronization passed with the CLI tar override. Native assets verified one compressed geometry copy and zero raw geometry files. Chromium bridge tests exercise packaged anatomy, Back, background suspension, durable quality, examination recovery after sessionStorage loss and export through mocked plugin calls. This evidence covers the web-to-native contract. It does not establish Android WebView behavior.

Final build and regression outcomes are recorded below when available. There is no emulator or physical device attached to this environment.

## Physical-device acceptance

Record phone model, Android and System WebView versions. Use the private debug build and the installation commands in ANDROID-BUILD.md.

- Start in airplane mode on the first launch. Check anatomy, all systems, clinical content, study content and full attribution.
- Rotate, pinch, pan, select a small organ and try all graphics modes. Test labels, remove/undo, clipping and reverse clipping.
- Exercise hardware and gesture Back on every panel. Cancel and accept pause during an examination. Confirm normal minimization and restoration at the root.
- Background a timed examination past its deadline. Lock/unlock during a gesture and while loading geometry. Verify camera, selection and deadline recovery.
- Force-stop with adb shell am force-stop com.drriya.bhmsatlas, then relaunch. Check preferences, progress and the interrupted examination. A killed process starts a fresh viewer; temporary backgrounding retains the viewer.
- Install an update with adb install -r using the same key. Check persisted data and the bundled release. Exercise corrupted and unavailable preferences with a test build.
- Export, cancel and retry using the system picker. Verify the JSON format and destination. Test full or read-only document providers.
- Check portrait, landscape, cutouts, gesture insets, TalkBack and software-keyboard space for search and typed answers.
- Use remote WebView inspection for context loss/restoration. Check a single canvas and preserved quality. Record physical GPU measurements separately from software-rendered tests.

## Packaging check

Android AAPT expands assets ending in .gz and removes the suffix. Native copy assigns those unchanged bytes a .gz.atlas alias and records original-to-packaged names in the native manifest. The original catalogue and SHA-256 values remain unchanged. The native loader resolves this alias before fetching. validate-apk.py opens the generated archive and checks every bundled file against the manifest to catch packaging transformations.

## Repository protection

The validation workflow runs on pull requests and pushes to docs/human-atlas-technical-audit. The security job also runs weekly. Android CI builds both the application and instrumentation APK and validates the application archive. It uploads neither APK. The Vercel configuration now invokes strict release validation.

Configure branch protection or a ruleset for the integration branch and main with required reviews, required validate/security/android checks, stale-review dismissal and restricted direct pushes. These repository settings have not been verified or enabled by this change. Content-provenance failure is a distribution block, and should remain separate from the private engineering validation checks.

## Local Android build result

Both `:app:assembleDebug` and `:app:assembleDebugAndroidTest` succeeded using a complete JDK 21, SDK platform 36, build tools 35/36 and the checked-in wrapper. `validate-apk.py` verified every packaged asset against native release `87d30ff6e97a74d5862f4cb5`, including unchanged compressed geometry bytes. The private debug APK is 38,466,993 bytes with SHA-256 `2e8ca473950466b2b282b40dc92a1992e62ea892bdd71246904fe31a62cbb0b5`. It is stored at the standard output location in ANDROID-BUILD.md and excluded from Git and CI uploads.

The unrestricted root instrumentation aggregate also tried building dependency libraries' test APKs and encountered a legacy Kotlin duplicate-class conflict in the generated Cordova shim. The documented and CI command targets the application instrumentation APK explicitly; that application APK compiled successfully. This dependency-test aggregate limitation remains documented for anyone developing tests inside those libraries.

`assembleRelease` failed at `:app:validateContentProvenance` with the ten expected unresolved corpora. No release APK was generated. The complete JDK and SDK were provisioned under temporary workspace directories after resolving the environment's missing compiler and Java networking settings. ADB could not start its daemon because its default user directory is read-only. No emulator, KVM device or physical phone was available, so compiled instrumentation has not been executed on Android.

## Integration validation

Implementation commit 164a73a passed hosted engineering validation in run 47288580597 and Android compilation/archive validation in run 47288580529. Validation ran TypeScript, atlas/clinical/interaction/graphics/learning/provenance validators, all 17 malformed geometry fixtures, the engineering build and release-model checks. Clinical, accessibility, rendering, dissection, study, mobile, native bridge and offline suites ran sequentially. The native bridge suite included corrupted compressed-chunk rejection/retry, migration fallback, a pending-write recovery record, Back confirmation, foreground recovery, durable examinations and picker cancellation. Both dependency audits reported zero vulnerabilities.

The local legacy suites also passed across the final reruns. One earlier clinical click stability timeout passed on rerun with its original assertions and timeout. Chromium contract and browser tests used software WebGL. No native WebView or physical GPU performance result is claimed. The Android instrumentation APK compiled and remains ready for execution on a phone.

Vercel's deployment failure is expected because strict release validation rejects the ten unresolved content records. The private engineering validate, security and android jobs pass independently.

The final local sequential runs passed clinical, accessibility, rendering, dissection, study, mobile, offline and native bridge checks. A mobile repeat exposed test-state interference from the earlier label-selection step. That step now restores the label preference, and the pinch test verifies both contacts hit the canvas before waiting for the existing distance threshold. The corrected matrix passed at DPR 1, 2 and 3. The geometry and camera behavior were not changed for this test correction.
