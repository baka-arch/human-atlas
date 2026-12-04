# Anatomical study cards and spotters

Open **Study & Spotter** in Systems, or **Study card** from a structure’s inspector. On small screens, open Systems from the dock. Study cards show the original mesh or concept identifier, dataset name, viewer system, member meshes, member concept identifiers and bounding coordinates in metres. A card can preview its resident geometry in isolation. Favorites and revision bookmarks are separate from existing clinical favorites.

## What the pilot teaches

The initial picker contains 16 BodyParts3D 4.0 concepts across skeletal, digestive, lymphatic, respiratory and urinary anatomy. It includes individual organs and paired or compound concepts. The inspector can also open a metadata card for another catalogue concept or a specifically picked mesh. Cards use the checked-in atlas and compute bounds on demand. They contain no copied textbook prose. Each credits the Database Center for Life Science, names CC BY 4.0, links to the provider and states that educator review is pending. The system labels are the viewer’s groupings. Bounds are model-space coordinates, not a clinical localization. The flattened catalogue supports concept membership but does not retain a typed edge for each member. The cards explicitly leave anatomical relations, subdivisions, function, blood supply, innervation and clinical significance unfilled. See [content provenance](CONTENT-PROVENANCE.md).

The spotter prompts ask for identification of the isolated, highlighted anatomy. All members of a target must be resident, visible under the selected systems and isolation, and present after dissection. The generator conservatively excludes every target while a section plane is enabled. Multiple choice requires at least two alternative pilot concepts from the same system. Options share neither target mesh membership nor normalized names or registered aliases. Typed mode also works for systems with only one pilot concept. The requested count is capped by eligibility; the interface reports a reduced count. Target and option order are shuffled. The accepted typed spellings include “oesophagus” and “kneecap”; the pilot has no comprehensive synonym dictionary.

## Sessions and local data

Practice is untimed. Check an answer to reveal feedback, retry or read the relevant card. Revision prioritizes concepts with the most recorded incorrect attempts. Examination mode supports navigation, flags, optional elapsed wall-clock deadlines, and review after submission. A paused timed session keeps its original deadline, including across reloads. Returning after expiry finalizes the result. Progress reports per-system accuracy over attempted answers and counts unanswered items separately.

The renderer instance and user-owned scene settings remain in place. Learning overrides the rendered selection, camera and isolation for a target and suppresses picking, hover names, labels, inspector and search. Even tool handles cached by a WebMCP host check the current learning state before disclosing results. These controls prevent incidental disclosure. Local storage, diagnostics and developer tools are accessible to the device owner.

Version 1 progress and draft payloads now live under an explicit local-profile namespace in browser localStorage or Android Preferences. The latest 200 practice attempts or completed examination records retain their per-item outcomes, timestamps, favorites and bookmarks. Exported JSON remains version 1. Unfinished drafts persist across restarts, including their original examination deadlines. First onboarding copies legacy records to the first profile, verifies writes and preserves originals; later profiles start empty. Switching confirms an unfinished session. Storage failures leave the in-memory session usable with feedback. Profiles are local device identities, with no account, network submission or cross-device sync. See [LOCAL-PROFILES.md](LOCAL-PROFILES.md) for exact keys, recovery and migration details.

The learning code is dynamically imported. The existing release worker includes it in the requested offline pack. Historical homeopathic material stays in its existing clinical modules; it supplies no spotter answers or card explanations.

## Production build sizes

Vite 8.4.0 production output, same checkout environment and lockfile. Baseline is integration commit 17d4464. Values below are decimal kB as reported by Vite.

| Artifact | Before raw / gzip | Phase 5 raw / gzip |
| --- | ---: | ---: |
| Initial JavaScript | 960.68 / 277.79 | 962.38 / 278.34 |
| Initial CSS | 220.94 / 35.29 | 221.90 / 35.54 |
| Deferred learning JavaScript | — | 15.23 / 5.49 |

These are build artifact sizes. Transfer time, compression on a specific host, physical-device rendering speed and learning outcomes were not measured.

## Dependency audit

During final validation the registry reported a critical cross-spawn advisory and high-severity tar advisories in the Capacitor development CLI tree. The lockfile now uses cross-spawn 7.1.2. A CLI-scoped override selects tar 8.0.2 because its declared 7.x range excludes the security fix. Both CLI tar consumers call the public extract API. A clean install and extraction of the shipped Android and iOS SPM template archives through Capacitor’s extractTemplate function passed. The production and full npm audits subsequently reported zero findings. Native platform builds were not exercised. Revisit the override when the CLI supports the patched major directly.

## Final verification

The TypeScript check, production engineering build, atlas and release-model validation, all 17 malformed geometry fixtures, interaction and clinical validators, learning validator and provenance inventory passed. The strict release check continues to exit 1 with ten unresolved pre-existing corpora.

Local headless Chromium ran the clinical, accessibility, rendering, dissection, offline and study suites sequentially against the same final build. The new study suite passed three consecutive times. It covered a withheld and failed chunk followed by individual retry, verified camera restoration across a WebGL context rebuild, practice retries and revision, grading, a real one-minute countdown, unanswered and flagged items, pause/reload/resume, masking of cached tool handles, malformed storage, export and confirmed reset. Keyboard sessions ran in portrait and landscape, with desktop and both themes exercised. The offline suite completed an examination with network access disabled. The accessibility suite verified native Back against the original history entry and full referring document text. These are local software-rendered tests; hosted CI and educator validation remain outstanding.
