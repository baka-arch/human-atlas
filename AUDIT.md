# Human Atlas technical audit

**Reviewed implementation: `2a984f5` on `fix/offline-loading`.** Keep the static React/Vite viewer and per-structure GPU state. The immediate release question is whether the project can redistribute its educational text and substantiate each teaching claim. The next engineering priorities are keyboard access, dataset validation, device profiling and interaction during partial loading. The underlying geometry and renderer match the earlier audit at `b76f3c6`.

## Evidence and scope

“Observed” identifies a command, artifact measurement or browser result. “Code” describes a directly inspected implementation. “Risk” identifies a possible consequence requiring measurement or external confirmation. High severity affects release rights, educational correctness or a core workflow. Medium affects usability, reliability or resource costs. Low covers localized maintenance.

| Verified area | Evidence and limitation |
| --- | --- |
| Identity and geometry | The atlas validator passed 2,234 individually indexed meshes, 3,432 concept mappings and 2,288,268 triangles. Earlier byte comparisons verified all 15 gzip chunks against the identical tracked raw assets. Catalogue consistency cannot certify medical correctness. |
| Build and dependencies | TypeScript and the Vite production build passed. Both full and production-install npm audits returned zero known findings. The build still warns about large chunks. |
| Browser behavior | Production Chromium with software WebGL exercised search, compound and single-mesh selection, clinical favorites, isolation/reset and simulated WebMCP. Portrait and short-landscape checks covered night mode. No real-host WebMCP result, physical-device GPU benchmark or screen-reader certification is available. |
| Loading | Initial JS is 949,940 bytes raw and 271,090 bytes under Python gzip level 6, down from 1,871,397 and 548,034. Initial CSS is 219,816 bytes raw. The geometry payload remains 32,956,129 bytes in shipped gzip files. Artifact sizes do not establish time to usable interaction. |

## Findings and recommended changes

### 1. Clinical identity · Former high-severity defect resolved; editorial review open

`app/clinical-navigation.ts` validates dataset identity, concept IDs and complete mesh membership. Eighteen of 28 categories have explicit targets. Ten open as clinical-only. Ear conditions no longer select forearm anatomy; bladder resolves to FMA15900 and the eye lesson selects both globes. The clinical validator and production browser test cover these paths. Have an educator review the scope of each organ association before using it to score a spotter. [Mapping evidence](CLINICAL-MAPPINGS.md)

### 2. Dependency exposure · Former high-severity findings remediated

The earlier lockfile reported 36 affected packages. Unused server and deployment stacks were removed and the active Vite and Capacitor toolchains were updated within their existing majors. The current static build uses the checked-in component library. Continue full and production-install audits in CI and reassess deployment reachability for new advisories. [Package-level review](SECURITY-AUDIT.md)

### 3. Offline reopening · Former blank-screen defect repaired; deployment checks remain

`build/offline.ts` emits a release manifest for the actual shell, deferred study modules and model files. `build/worker.js` checks SHA-256, stages saved packs before activation and cleans atlas-owned caches. Browser tests exercised interrupted download, quota retry, cold offline reopening and a version transition. Legacy compatibility duplicates model paths in the build output. Validate quota behavior on physical devices and MIME/content-encoding behavior on the release host. [Offline evidence](OFFLINE-PERFORMANCE.md)

### 4. Automated release checks · Medium residual coverage gap

`.github/workflows/validate.yml` configures frozen install, type and data checks, production build, security reports and browser workflows for pull requests. Local checks exercise the UI and a real worker. Remaining release evidence includes deployed headers, raw/gzip delivery through the CDN, real touch hardware and screen-reader behavior. Record a staging smoke run and a small device matrix with each change to renderer or release packaging.

### 5. High · Geometry attribution exists, clinical-text redistribution needs evidence (code and unresolved rights)

`LICENSE` covers original code. `public/ATTRIBUTION.md` records BodyParts3D 4.0, the Database Center for Life Science, CC BY 4.0, archive, coordinate conversion, simplification, normal quantization and scope. The About sheet includes source and license links. Preserve that chain in every distribution. The attribution records the provider's updated license and historical OBJ notice. Archive the applicable upstream terms for each version.

`app/allen-remedies.ts` credits a specific tenth edition published by B. Jain. `app/bhms-pathology-data.ts` names several texts and editions/translations. The repository gives no corresponding release permissions or item-level rights record for that derived corpus in its attribution file. Public-domain status of an earlier work does not establish the rights for a later edition. Verify sources and permissions with the maintainer before representing the entire corpus as openly licensed. Where rights cannot be established, plan rights-cleared replacement with editorial review. The audit makes no infringement determination. For medical students, distinguish sourced anatomical facts, anatomical model limitations and historical homeopathic study material in cards, exams and search results. Keep historical remedy associations out of evidence-based anatomy answer keys.

### 6. Medium · State ownership and input boundaries (code)

`web/main.tsx` mounts one React root. `app/page.tsx` combines catalogue fetch, scene controls, search, clinical navigation, favorites, menus, history, offline and tool registration. The same event can update chosen, selected, details, tab and isolate separately. Home's popstate handler pushes a new entry and resets the atlas even at its home state, which can intercept ordinary Back navigation. `app/anatomy.ts` supplies useful shared types and tsconfig is strict, but the fetched JSON is cast to Atlas. `app/favorites.ts` catches JSON parse errors while accepting valid JSON of the wrong shape, which can later break array methods.

Introduce narrow transition functions for inspect, clear, isolate, reset and panel navigation. Keep the canvas instance stable. Parse manifests at the boundary and validate persisted favorites with migration for existing keys. Model browser history around real UI transitions and verify Back eventually returns to the referring page. Extract one responsibility per change behind behavioral tests.

### 7. Medium · Batching helps draw submission but hiding still costs GPU work (code, impact unmeasured)

`app/scene.tsx` loadChunk merges geometry by chunk and system. This dataset forms **69 nonempty chunk/system groups**. That is a batch count, not measured draw calls. Shared materials read per-part displacement/visibility and selection textures. The shader translates positions, discards hidden fragments and tints selected parts. Batches disable frustum culling to accommodate explosion. Even a fully hidden batch remains submitted when rendering an isolated part. The idle loop requests frames continuously and calls controls.update, although renderer.render is dirty-gated. In explosion, layout keys, state arrays and picker transforms are rebuilt during movement, with eight corners projected per visible target on dirty frames.

Measure renderer.info calls/triangles, CPU profiles and frame intervals for idle, orbit, isolation and full explosion on named devices. Keep per-part textures and batch membership. First skip batches with no effective visible members, including selected exceptions. Cache immutable membership and reuse scratch storage before changing geometry format. Use conservative bounds that account for shader displacements if enabling culling. Keep damping and camera transitions responsive when scheduling frames on demand.

### 8. Medium · Picking and render visibility have separate implementations (code and risk)

The tap path in `app/scene.tsx` suppresses dragging, skips hidden parts and prefers solids over translucent skin. It intersects translated boxes before raycasting per-part meshes, then can fall back to projected rectangles in explosion. UI inspection can reveal a selected part in a disabled system. Preserve those semantics and the distinction between one picked mesh and all members of a concept. Scene materials use DoubleSide, while picker meshes get Three.js's default front-sided MeshBasicMaterial. Back-face picks and overlap/nearest-target fallback can diverge from visible surfaces. Their frequency has not been measured.

Centralize effective visibility and eligible hit selection. Add fixtures for skin-only, hidden systems, selected exceptions, near/far overlaps, thin surfaces, group isolation and reset. Match surface sidedness deliberately. If profiling warrants a spatial index, retain the broad-phase bounds and return the same source mesh IDs. Any clipping feature must apply the same plane to pick hits, markers and fallback targets.

### 9. Medium · Progressive display exists, interaction waits for the last chunk (code)

Three concurrent workers fetch and decode chunks, immediately merge each into the scene, then report completion as a percentage of chunks. The pointer-up handler returns until **all** workers finish. A single failed chunk reports an error and leaves ready false. Other workers may continue. `app/model-download.ts` handles gzip-file versus already HTTP-decoded bytes using the signature and checks raw length. `scripts/optimize-anatomy.mjs` simplifies per mesh with a .002 relative error limit and packs aligned arrays. Gzip is transport compression. Download, decompression, JS merge and GPU upload are distinct costs.

Track resident parts per chunk, prioritize chunks needed for the chosen concept or visible system, keep pending groups explicit, and retry failed chunks independently. Retain raw fallback for browsers without DecompressionStream. Add checksum/version checks before cache reuse. Instrument time to first visible and first selectable part separately. Evaluate worker decoding or offline premerged draw buffers only if the measured bottleneck justifies a format change.

### 10. Medium · Retained memory and cleanup (code and risk)

In `app/scene.tsx`, typed-array views for every picker retain the decoded buffers, while mergeGeometries creates additional batch arrays. Part-index attributes are also retained. PMREM intermediates, environment target, geometries, registered render materials, textures, observers, RAF and controls have explicit cleanup. Each new Mesh(g) used for picking creates a default material. Picker meshes sit outside the traversed scene, and those materials are absent from the disposal list. The canvas listeners are attached directly, then the canvas is removed. These are ownership issues. Unrendered picker materials may be garbage collected and detached listeners alone do not prove a persistent GPU leak.

Share one owned picker material, explicitly detach listeners, abort outstanding work on fatal load errors, and provide a defined context-loss recovery path. Inspect heap snapshots and renderer resource counters across repeated mounts, aborted loads and context restoration. Compare trends after settling. Do not count CPU buffer length as VRAM or claim a leak without retained-object evidence.

### 11. Initial JavaScript · Medium residual performance risk

`app/page.tsx` defers clinical data and the clinical, remedy and repertory panels. The offline browser test checks cold requests for both educational datasets. The measured 50.5% initial gzip reduction addresses the earlier eager import. Three.js is still needed on the first anatomy route. Profile network, JS parse, model assembly and first selectable part separately before setting further bundle targets.

### 12. Redundant code · Low (code)

The component catalogue includes consumers beyond the main entry, including charts and carousels. Keep those import and peer relationships in scope for future cleanup. Consecutive duplicate ref assignments in `app/scene.tsx`, the unused toolButton helper in `app/page.tsx` and overlapping rules in `app/globals.css` remain maintenance candidates. Remove them only with interaction and visual coverage.

### 13. Medium · Touch handling is intentional; focus and motion need coverage (observed and code)

`app/pointer-tap.ts` and scene handlers distinguish taps from orbit/pinch/cancel, with 12 px touch and 5 px mouse thresholds. CSS uses safe-area insets and portrait/short-landscape rules. Camera fitting reads sheet geometry on portrait phones but also uses fixed reserved widths/heights. Search provides a keyboard-accessible route to concepts. The detail sheet sets initial heading focus, and status/error use live roles. In the clinical view, Chromium found a button inside a button: StarButton sits inside AccordionTrigger. This can confuse keyboard activation and screen reader semantics. The mobile tools popup declares menu semantics with mixed button roles. CSS reduced-motion rules do not govern Three.js damped explosion or rotation.

Place favorite and accordion actions side by side, preserve focus after panel close, and use consistent disclosure semantics or implement menu keyboard behavior. Honor reduced motion in the scene while keeping explicit view changes usable. Test Tab, Escape, Enter, Space, slash search, focus return, contrast in both themes, screen readers, text zoom, 320×568, 390×844 and 844×390. Verify pinch, cancellation, rotation and sheet occlusion on real phones.

### 14. Medium · Reproducibility and trust boundaries (code)

`scripts/convert-anatomy.py` requires external prepared join and system maps, assigns a default connective grouping for missing mappings and writes the checked-in catalogue path. `scripts/validate-atlas.mjs` hard-codes male totals and checks positions/indices but does not compare gzip content, normals, declared system vocabulary, reverse membership or bounds against vertices. Good numerical output cannot validate anatomical naming or editorial correctness. Maintain dataset-specific expected identities/counts, raw source digests, map provenance and a staged regeneration recipe. Test alignment, ranges, normals, bounds and referential integrity before publishing a versioned asset set.

The viewer fetches local static data, renders names as React text and uses textContent for the tooltip. `app/ambient-audio.tsx` contacts three third-party HTTPS audio providers on user selection. `vercel.json` has no project-defined security headers. Live response policy remains unknown. Verify actual headers, trial a CSP in report-only mode covering worker, assets, styles and optional media, then enforce a tested policy. Validate same-origin model paths and cap manifest-declared sizes. In the audio effect, switching directly between streams pauses the first but the retained ref short-circuits creating the next. Clear the previous ref/source on cleanup and test A → B, stop and unmount.

### 15. Medium · WebMCP tools are testable; real registration is unverified (code and observed)

`app/agent-tools.ts` exposes bounded results (30), rejects empty query and unknown concept IDs, and marks visible inspection as a state-changing tool. `app/page.tsx` uses the same concept selection callback as search. Registration only probes document.modelContext, silently swallows synchronous/async failures and aborts its signal on cleanup. The interaction script calls the tools directly. In the tested Chromium context both document.modelContext and navigator.modelContext were undefined, and search still worked.

Confirm the host object, method, output shape and disposal contract against the targeted browser/version before advertising support. Isolate that adapter, test successful registration, unsupported browser, partial rejection and remount, then run one end-to-end host invocation. Reject unsupported fields consistently with the declared schema. Keep inspection local, ID-based and user-visible.

## Feature feasibility and dependencies

| Capability | Starting point and feasible first increment | Main uncertainty or prerequisite |
| --- | --- | --- |
| Virtual dissection and clipping | Add reversible per-part hide/restore with undo. Prototype one Three.js clipping plane on the shared anatomy materials with labelled position/axis and reset controls. | Align the plane with displaced world geometry, picking and labels. Open cut faces show surfaces only. Capped sections and anatomically accurate tissue cutting require separate geometry/content evaluation. |
| Anatomical labels | Project an anchor for the currently selected ID to a DOM label. Reuse centers, transforms and camera events. | Concave/compound structures need curated anchors. Cull offscreen, hidden and occluded anchors and resolve collisions before adding multiple labels. |
| Detailed study cards | Extend the existing Anatomy tab with sparse, reviewed concept-ID records covering location, relations, function and citations. Keep system fallback labelled. | Editorial review and rights per record. No implied structure-specific fact from a system description. |
| Spotter exams and quizzes | Existing QuizMode is a self-scored remedy recall loop. Build a separate local seeded spotter with prompt, target concept, allowed member IDs and scored answer/reveal. | Mask title, tooltip, selection text and tool answers during the attempt. Define equivalent answers, laterality, keyboard alternative and feedback. |
| Progressive loading | Current per-chunk display and bounds support resident-part selection and priority scheduling without changing IDs. | Multi-chunk concept completeness, cancellation, retry, offline variants and low-memory behavior. |
| Offline PWA | Existing manifest, worker, download UI and local favorites provide a base. The implemented release-cache contract now needs CDN and physical-device validation. | First-install control, storage quota, stale versions, lazy assets and system eviction. |
| Adaptive graphics | Current fixed device-pixel-ratio caps and dirty rendering offer a reversible quality control. Start with pixel ratio and optional decoration. | Profile real devices. Use hysteresis, a user override and fixed visual baselines. Preserve selectable parts, color cues and identity at every tier. |
| Female reference | Historical HRA female v1.5 source and CC BY attribution are documented. Optimizer has a female path. | No shipped female manifest/chunks. Types constrain sex to male, About is hard-coded, compression enumerates only atlas.json. HRA has partial coverage and distinct IDs. Require source verification, dataset-scoped selection and coverage review. |
| AI-assisted exploration | Build local guided queries using deterministic search/inspect, source-linked cards and bounded optional WebMCP calls. | Distinguish ambiguous or absent structures and cite evidence. Any later model integration must be opt-in, avoid sending study history by default, and keep the complete learning workflow available without keys or paid services. |

See [ROADMAP.md](ROADMAP.md) for sequencing and release acceptance criteria.

## Phase 7 Android follow-up

The Android platform is now checked in. Native hooks provide App lifecycle events, Back dispatch, Preferences-backed learning recovery and document-picker export. Copy-time and load-time integrity checks bind the compressed-only native geometry to its web release. Native geometry filenames use packaging aliases because Android AAPT expands .gz assets; the catalogue and hashes preserve their original values. ANDROID-VALIDATION.md records build and test evidence. Physical WebView behavior and OS eviction remain device validation items. The ten unresolved content permissions remain open.
