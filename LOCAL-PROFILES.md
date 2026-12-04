# Local profiles and onboarding

Phase 8 adds an optional display name, a persistent guest profile and a profile manager in the study tools menu. Profiles are **local device identities**, not authenticated accounts, privacy boundaries or subscriptions. No personal information leaves the device. People sharing a browser or Android installation can access the profile list and its records. Clearing site data or uninstalling the application can remove them; export learning progress before doing so.

## Storage and migration

`app/profile-model.ts` defines the validated version-1 registry and stable opaque profile IDs. `app/profile-store.ts` owns registry transactions, verified migration and explicit ID-bound data access. The registry keys are `human-atlas.profiles.v1` and `human-atlas.profiles.backup.v1`. Each profile owns:

- `human-atlas.profile.v1.<id>.bhms-exam-favorites`
- `human-atlas.profile.v1.<id>.human-atlas.learning.v1`
- `human-atlas.profile.v1.<id>.human-atlas.spotter.v1`

The existing favorite, progress/export and draft payload formats remain version 1. Favorites, bookmarks, revision history, results and drafts are separated by profile. Display names are editable, optional, limited to 40 characters and rendered as text. IDs do not change on rename. Theme, graphics and label preferences remain device settings.

On first onboarding, copy the previous unscoped favorites/progress and the old sessionStorage examination draft to the first chosen profile (including guest). A persistent legacy draft is used when no session draft exists. Verify every write before publishing ownership. Keep original records, including malformed data, in place. A failed migration leaves the onboarding screen available for retry; it never deletes originals. A failed copy removes only the unpublished new ID’s partial copies where storage permits, so quota retries do not keep duplicating data. It never removes the original records. Later profiles start empty rather than inheriting legacy progress.

Registry writes use a validated backup. A corrupt primary can recover from it; a subsequent successful edit retains the damaged primary under `human-atlas.profiles.recovery.v1`. Existing learning readers validate individual records. Android hydration preserves its earlier source copies and recovery journal, restores the registry before enumerating scoped Preferences keys, and verifies native writes before publishing a migration. Browser drafts now use persistent localStorage; Android uses Preferences plus its journal and WebView mirror. No CacheStorage assumption is introduced.

Every mounted session binds its writes to an explicit profile ID. Selecting another profile in another tab cannot redirect the current tab's writes. The last saved selection is the default for the next launch. Web Locks serialize registry edits where available. Concurrent edits to the same record in the same profile remain last-writer-wins; this is not a collaborative storage engine. If both registry copies are damaged, original data is retained, but reconstructing orphaned profiles needs manual recovery.

When storage is denied, onboarding reports the failure and offers an explicitly temporary visit. An ongoing session remains usable with a storage warning. Native failures retain recovery data under the existing journal policy. This is not a guarantee against device storage loss. Temporary-visit data is not automatically merged into a newly created persistent profile.

## Lifecycle and future accounts

Profile changes confirm an unfinished session, retain its answers/deadline and remount the viewer with the new identity. Temporary backgrounding does not switch profiles or remount the viewer. Existing native renderer suspension, Back handling, camera recovery and WebGL ownership are unchanged. Hardware Back closes the profile sheet before the viewer; focus returns to a visible opener. Timed examinations retain their original deadlines after profile switching or process recovery.

Future authentication must map a stable local ID to a separate server identity through an explicit, validated import/merge flow. Keep repository access behind the profile store, version schemas/migrations, and define conflict resolution before introducing synchronization. Do not use display names as identities, infer authentication from `kind: local`, or treat local profile fields as verified subscription entitlements. Remote authentication, cloud storage and payments are outside this phase.

## Verification

`node scripts/validate-profiles.mjs` checks registry schema and namespace isolation. `python scripts/test-profiles-browser.py <production-origin>` uses the real welcome screen and profile manager to cover migration, interrupted writes/retry, names, guest persistence, backup recovery, drafts, isolation, cross-tab ownership and denied storage. Existing suites enter through real guest onboarding; scoped fixtures retain their previous functional assertions. `scripts/test-native-browser.py` additionally checks Preferences-backed profile recovery, switching and export after WebView mirrors are removed. These bridge tests do not certify physical Android storage or WebView behavior.

See HANDOFF.md and the PR for the actual integration results. Content provenance gates, release protection and existing anatomy/offline validations remain required.

## Phase 8 local evidence

On Phase 8 integrated with PR #14 (base `1194efb`), TypeScript, the profile schema check, atlas/graphics/learning/interaction/clinical validators, all 17 malformed fixtures, content-source and provenance engineering validation, engineering build, release-model and native-payload checks passed. Both dependency audits reported zero vulnerabilities. Strict release validation still failed as required on unresolved content permissions.

The real-UI profile suite passed; the Android bridge suite passed profile switching, hardware Back dispatch, Preferences recovery after WebView mirror loss, restored examination progress and JSON export. The existing browser-suite checkpoint is recorded in HANDOFF.md. The Phase 8 diff changes no geometry, identifiers, content corpus or dependency versions; merged PR #14’s Allen source and provenance records remain intact.

The existing JDK 21 / SDK 36 toolchain compiled `:app:assembleDebug` and `:app:assembleDebugAndroidTest`. The application archive passed `validate-apk.py`: native release `039ed85e6ebccd2a8b9fd54b`, 38,144,548 bytes, SHA-256 `2cb7f2eef1c5fb494065afde646be516d9835740b8a93c4e75cc73c57f2e7ca3`. Generated APKs remain ignored and unuploaded. No emulator or physical phone was exercised. For private installation use ANDROID-BUILD.md; additionally test initial onboarding, two profiles, force-stop/restart, interrupted exam deadlines and update from a Phase 7 installation without uninstalling.

The integrated rendering regression exposed a focus-ordering race: reset delivered a closed, transparent inspector that remained mounted after the test immediately focused the slider. Read-only diagnostics capture pointer/click/focus events, dialog attributes and animations. The test now asserts inspector teardown before transferring keyboard focus. Its original removal, focus, keyboard, pointer and actual displacement assertions and timeouts are preserved. No rendering-engine change was made. Three consecutive complete rendering-suite runs passed with this ordering; results are recorded in HANDOFF.md.

Visual review covered the day desktop welcome, night portrait/short-landscape welcome and night profile editor. The profile regression computes foreground/background contrast for headings, descriptions, labels and profile names/current indicators in both themes (minimum 4.5:1). The welcome theme control stays in normal page flow; short displays can scroll without a fixed control covering the form. The final focused stylesheet changes affect welcome/profile selectors only; profile, accessibility, native and offline checks cover the rebuilt assets.
