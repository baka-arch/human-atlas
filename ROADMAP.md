# Human Atlas development roadmap

Use the measured checkout in [AUDIT.md](AUDIT.md) as the baseline. Deliver changes in reviewable PRs that preserve the current visual design, BHMS tools, source identifiers and static, key-free deployment. Effort and change risk below are qualitative engineering estimates. “Risk” describes the change itself.

## Next five improvements

| Priority | Improvement and impact | Complexity / change risk | Acceptance |
| --- | --- | --- | --- |
| 1 | Resolve the edition-specific rights and review gaps recorded in [the content inventory](CONTENT-PROVENANCE.md). This is the largest remaining obstacle to an open-source medical curriculum. | Medium engineering, external review / high release risk | Each included corpus has edition-specific permission or a rights-cleared replacement. A named reviewer signs off the initial anatomy unit. |
| 2 | Independent clinical controls and keyboard regressions implemented. Complete assistive-technology review. | Low–medium / low | Tab, Space and Enter operate both independently. Escape restores focus. Check both themes, text zoom and a real screen reader. |
| 3 | Implemented source and release validation with malformed fixture coverage. Apply the same checks to future datasets. | Medium / low | Validate normal spans, aligned offsets, defined systems, bounds, reverse membership and gzip equivalence. Invalid fixtures fail. Preserve current IDs and attribution. |
| 4 | Profile rendering and memory on a representative phone. This establishes where GPU optimization will benefit learners. | Medium / low for instrumentation | Publish device, viewport, DPR, cache state, frame intervals, calls/triangles and retained resources for idle, orbit, isolation and explosion. Repeat mount and teardown. |
| 5 | Make resident geometry selectable before the last chunk finishes. This improves access on slow or interrupted connections. | Medium–high / medium | With one chunk stalled, a resident part can be inspected; partial compound concepts identify missing members. Retry and reset preserve selection and geometry identity. |

The numbered phases below retain implementation history and the broader feature plan. Cardiovascular or other pilot lessons should start once reviewer and rights records exist.

## Phase 1 · Restore correctness and establish release gates

1. **Implemented on the clinical identity branch.** Audited all 28 clinical categories against the shipped BodyParts3D 4.0 catalogue. Eighteen categories use explicit organ-context targets cross-checked against Uberon. Ten open as clinical-only pending suitable geometry or educator review. Disease and favorite navigation now retain pathology, and isolation requires a mesh selection. The catalogue and production-browser regressions cover the acceptance paths below. Curriculum sign-off remains open. [Mapping decisions and tests](CLINICAL-MAPPINGS.md)
2. **Implemented.** Removed unused server and deployment stacks, patched Vite and Capacitor, and refreshed affected transitive dependencies. Both lockfile audits returned zero findings. [Dependency inventory and remediation](SECURITY-AUDIT.md)
3. **PR workflow added.** Frozen install, types, three validators, production build, Chromium navigation checks and dependency audit reporting run on pull requests. Screenshot baselines and physical-device coverage remain future work. [Workflow](.github/workflows/validate.yml)
4. **Ledger and production check implemented. Rights clearance pending.** Maintain the rights ledger for geometry, data tables, clinical text, fonts/icons and audio links. Record source edition, license/permission, modifications, attribution location, reviewer and unresolved items. Arrange anatomy educator review of the initial map and teaching content.

**Exit criteria**

- The ear disease route cannot select FMA23706. Every mapped disease/favorite opens its reviewed target and pathology, or presents a clear clinical-only view. Text-only entries cannot isolate an empty scene.
- A clean checkout builds with the lockfile. High and critical advisories have verified remediation or a documented reachability assessment, owner, review date and release decision. Ordinary learners can use the static site without credentials.
- A PR fails if a known wrong mapping, broken shader/entry module, missing model or dangling mesh reference is introduced. CI verifies the Femur compound selection, isolation and reset. Both appearance and original affordances survive.
- Public redistribution of each included corpus has recorded evidence. Unresolved content is a release decision for maintainers. Existing geometry credits, license and change notices ship in dist.

## Phase 2 · Ship a reliable offline experience and a smaller first load

Offline release packaging, resumable downloads and deferred study modules are implemented on the offline-loading branch. The production entry is 50.5% smaller under gzip. The accessibility milestone repairs native Back navigation, audio switching and clinical keyboard controls. [Verification](ACCESSIBILITY-VALIDATION.md) [Measurements and verification](OFFLINE-PERFORMANCE.md)

1. Precache the complete production shell by build revision. Give model catalogues and binaries matching revisioned URLs or digests. Download/stage the chosen dataset and verify all required responses before marking it available. Retry missing files after interruption.
2. Give navigation requests an HTML fallback and asset requests appropriate file/error responses. Clean only old atlas-owned caches once safe for active clients. Offer download, partial progress, retry and storage feedback on desktop and mobile.
3. Extract panel boundaries and lazy-load clinical data, remedy index and repertory. Keep directly needed anatomy metadata in a small common module. Recheck offline availability for every promised study panel.
4. Separate scene/UI transitions and add checks at JSON and favorites storage boundaries. Repair Back navigation, the clinical star/accordion button nesting and audio source switching. Preserve labels, layout, keyboard search, day/night appearance and existing favorites.

**Exit criteria**

- Start in a clean production browser profile, complete the download, close the page, disable network, reopen, search, isolate and open a deferred study panel. Each works. A quota failure yields partial/error with a working retry. A v1 tab survives a v2 activation or gets an explicit safe reload, and a sentinel cache owned by another app survives.
- A cold online anatomy visit fetches no Allen corpus before a relevant study feature opens. Publish comparable raw/gzip entry sizes, request traces and first usable selection timings with environment and cache state. Initial JS gzip decreases versus the 552.83 kB baseline and opening the panel still loads the complete corpus.
- Legacy favorites load. Invalid persisted data recovers without crashing. Keyboard users can independently favorite and expand a pathology, close a panel and regain focus. Back can leave the app. Switching audio streams A → B uses B.

## Phase 3 · Improve first interaction and GPU efficiency

1. Instrument cold first visible part, first selectable part, full readiness, CPU merge, frame intervals, draw calls and retained resources. Record browser, model version, hardware, viewport, pixel ratio, network/cache conditions and repetitions. Profile desktop plus a midrange phone in idle, orbit, full explosion and single-concept isolation.
2. Track resident, pending and failed chunks. Prioritize visible/requested concepts, retry individual failures, cancel obsolete requests and keep transforms, progress and offline state consistent. Define how a partially resident multi-mesh concept behaves.
3. Skip entirely invisible draw batches, share picker materials, clean up event ownership and improve idle scheduling. Use one effective-visibility rule for draw, pick, UI counts and later labels. Evaluate acceleration structures only where hit testing dominates.
4. Add a reversible adaptive pixel-ratio policy based on sustained frame-time samples, with hysteresis and manual override. Keep reduced-motion behavior independent of resolution. Test restored contexts and remeasure before changing compression formats or adding LOD.

**Exit criteria**

- With one chunk deliberately delayed, a resident part is selectable before final completion. Selecting an incomplete concept reports pending members. A failed chunk can be retried without recreating successful chunks or changing selected IDs.
- Fully hidden batches contribute zero submitted anatomy triangles. Pick fixtures agree with effective visibility in assembled, isolated, skin-only and exploded states. Same-view comparisons document frame-time distributions, draw counts and quality settings. No throughput claim without recorded measurements.
- Repeated mount/load/unmount and interrupted loads release owned resources with no sustained upward trend after settling. Record device-specific evidence for GPU/memory conclusions. Quality transitions preserve identity, selection and color cues. Physical pinch, cancel, rotate and small-screen sheet fit pass.

## Phase 4 · Deliver an anatomy learning unit

1. Add a reviewed pilot set of concept-ID cards with anatomy, relations, function, provenance and accessible text. Keep existing clinical tabs and distinguish system summaries from structure-specific facts.
2. Attach a selectable label to a reviewed anchor, sharing transforms with the picked part. Limit visible labels and resolve collisions, panel overlap and occlusion. Provide a keyboard-accessible list and persist label preference locally.
3. Add a seeded local spotter session with reviewed prompts, accepted concept/mesh IDs, laterality, score, reveal and review. Keep the existing self-scored remedy quiz available. Provide an equivalent non-pointer answer path.
4. Implement reversible hide/undo as a first dissection step. Prototype one optional movable plane with accessible controls. Apply clipping consistently to anatomy materials, picking and annotations. Decide on capped surfaces only after checking geometry and teaching requirements.

**Exit criteria**

- Every pilot card and question has a reviewer, stable dataset/structure ID and source. A missing card shows the existing system fallback. All pilot lessons run offline.
- A selected label stays attached through orbit, zoom and explosion, disappears when hidden/clipped, and is readable in portrait and landscape. No label is required to operate search.
- A fixed seed yields repeatable questions and scoring for compound structures. The prompt conceals the answer across tooltips, inspector and tool responses until reveal. Missed answers show the cited explanation. Keyboard and touch users can finish the same lesson.
- Hide, undo and reset restore prior visibility. Raycasting cannot select discarded surfaces. Plane-off snapshots match baseline and plane-on controls preserve smooth inspection on the profiled devices. Mark open sections explicitly in the UI when teaching interpretation.

## Phase 5 · Expand datasets and guided exploration

1. Introduce a dataset descriptor with stable namespace, source, version, extent, units, credits, supported systems and manifest URL. Keep the current BodyParts3D IDs and default view. Make validators and compression scripts take explicit dataset descriptors.
2. Verify the historical female reference source, license, version, adaptations and partial coverage. Stage its geometry independently. Review units/axes, mesh-to-concept mappings, bounds and instructions for pregnancy reference elements. Load and cache a second dataset only on request.
3. Implement local guided search and disambiguation using reviewed cards and exact IDs. Pin a supported WebMCP host/version and adapter. Test discovery, optional registration failure, schema errors, inspection and cleanup. Consider opt-in local inference only if retrieval and browser resource measurements justify it.

**Exit criteria**

- Both datasets pass independent identity, bounds, digest, licensing and concept membership checks. Switching preserves valid preferences and clears or maps selection explicitly. An ID from one dataset cannot silently select geometry in another. Both sources and coverage limitations appear in the UI and offline attribution.
- Guided exploration returns existing IDs with cited descriptions, handles ambiguity and absent structures, and avoids unsupported clinical advice. Navigation, cards and exams work offline without an AI host. No paid service, account or mandatory key is required.
- In a supported host an agent can find a structure, inspect it visibly and see the same concept as manual search. Unmounting removes registered tools. In an unsupported browser manual exploration still passes its full smoke suite.

## Phase 3 implementation

Resident picking, compound selection progress, per-chunk retry, hidden-batch culling, renderer diagnostics and context remount coverage are implemented. Representative laptop and phone profiling remains open. Record device measurements before changing DPR, shader quality or the geometry format. See [rendering results](RENDERING-PERFORMANCE.md).

## Phase 4 implementation

The layers panel now offers selected-structure labels, reversible dissection and one adjustable anatomical section plane. Sections expose the original surfaces without synthesized caps. See [implementation and verification](LABELS-DISSECTION.md). Educational cards, exams and additional datasets remain separate milestones.

## Phase 5 implementation

A metadata-based card pilot, isolated 3D spotters, timed exams, practice and local revision tracking are implemented. Further curriculum development requires rights evidence, item-level sources and educator review. See [study and spotter verification](STUDY-SPOTTER.md).

## Phase 6 implementation

Mobile graphics preferences, bounded adaptive resolution, demand-driven scene scheduling, touch recovery and visual-viewport handling are implemented on the mobile performance branch. See MOBILE-PERFORMANCE.md for measurements and validation. Native packaging, durable device downloads, hardware certification and distribution clearance remain future gates; NATIVE-APP-READINESS.md describes their dependencies.

## Phase 7 Android implementation

The Android project, Gradle wrapper, native lifecycle/Back handling, durable Preferences storage, offline compressed bundle and document export are implemented on feat/native-android-app. Public commands and Gradle release tasks use the strict provenance gate. Integration pushes and scheduled security audits are configured. See ANDROID-BUILD.md and ANDROID-VALIDATION.md for reproducible commands and current evidence. Device certification, content clearance, signing and distribution remain separate completion gates.

## Phase 8 · Personalized onboarding and local profiles

Implemented optional display-name onboarding, persistent guests, profile editing/switching and stable local IDs. Favorites, bookmarks, revision history, results and persistent exam drafts are profile-scoped. Legacy migration verifies copies and retains source records; Android Preferences hydrates the same versioned namespaces. Device-level theme/graphics settings and native/offline lifecycle behavior are preserved. See [LOCAL-PROFILES.md](LOCAL-PROFILES.md).

Acceptance: real onboarding, restart persistence, interrupted migration/retry, profile isolation, backup recovery, cross-tab ownership and native bridge recovery pass alongside the existing regression suite. Physical Android certification remains open. Local profiles do not implement authentication, synchronization or payments; a future account identity must remain distinct from the local ID.

## Future feature considerations (recorded 2026-12-09, not implemented)

Requested by the maintainer for later planning only. Each needs its own approved task, content sources that allow commercial redistribution, provenance rows and reviewer sign-off before implementation. None is part of the A6 rendering PR.

| Feature | Notes and dependencies |
|---|---|
| Dedicated joint anatomy module | BodyParts3D covers bones, ligaments and some capsules; joint concepts and coverage gaps must be mapped explicitly. |
| Muscle origin and insertion | Needs a reviewed, redistributable attachment dataset keyed to catalogue identities. |
| Attached bone highlighting | Builds on origin and insertion data; reuse the existing selection and part-state textures. |
| Exact anatomical attachment landmarks | Needs landmark coordinates in the converter's axis space (see LABELS-DISSECTION.md) and a reviewer. |
| Bone-to-muscle reverse lookup | Derived from the same attachment data; must handle partial dataset coverage explicitly. |
| Joint movement animations | BodyParts3D meshes are static; rigging or per-part transforms would need design, performance and accuracy review. |
| MBBS and BHMS course-specific interfaces | Course modes over the shared viewer and study engine; keep historical BHMS content distinct from reviewed anatomy and medical evidence. |
