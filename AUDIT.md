# Human Atlas technical audit

**Decision.** Keep the React/Vite application, the Three.js batch renderer and the existing dataset. The most urgent learning defect is a wrong answer supplied by the application itself: opening an ear condition selects a forearm structure. Fix identity mapping before building exams or AI on top of it. The other release priorities are dependency exposure, repeatable browser checks, offline correctness and content rights.

## Evidence and scope

Reviewed checkout `b76f3c6868d295a5c194bf18bb3132ad14aa0a67`. “Observed” means a command, data check or browser interaction produced the stated result. “Code” identifies behavior established by the named implementation. “Risk” means the mechanism is plausible and the user impact still requires measurement or external confirmation. High findings affect educational correctness, release integrity, security or a core promised workflow. Medium findings affect reliability, performance, accessibility or the cost of change. Low findings are localized maintenance issues.

| Check in this checkout | Result |
| --- | --- |
| Node 24.22.3, npm run check, both scripts/validate-*.mjs, npm run build | All passed. Vite 8.0.13 transformed 2,486 modules and warned about chunk size. |
| Model inspection | 2,234 unique mesh IDs, 3,432 distinct concept IDs, 2,288,268 triangles in 15 chunks. Every part belongs to its declared concept. No duplicate members within a concept. Every gzip chunk inflated byte-for-byte to its raw counterpart. Bounds were ordered, finite and contained the stored vertices to 0.000001 m tolerance. |
| Production artifact | Single entry JS 1,873.32 kB (552.83 kB gzip), CSS 219.81 kB (35.00 kB gzip), per Vite. Catalogue 1,335,285 bytes. Model binaries total 59,546,744 bytes raw or 32,956,129 bytes as shipped gzip files. These are artifact sizes. Actual transfers depend on server headers and cache state. |
| Production browser smoke | Served dist with a local static HTTP server. Headless Chromium 156, software WebGL, 390×844, fresh context. Canvas appeared, loading completed, search for “femur” returned Femur with two pieces, selection opened its detail sheet. On first-session offline reload the body was empty. Desktop 1400×900 disease selection reproduced the wrong ear target. |
| Dependency inventory | npm audit on the lockfile reported 36 affected package entries (4 critical, 14 high, 17 moderate, 1 low), including transitive/build tooling. Registry results vary with time. |
| Limits | No production-host header inspection, hardware GPU profiling, physical multitouch, assistive-technology certification, clinical expert review or legal clearance. The measurements above establish neither frame rate nor device memory requirements. |

## Findings and recommended changes

### 1. High · Wrong anatomy can be taught on disease navigation (observed)

In `app/page.tsx`, `chooseDisease` chooses the **first** catalogue name matching any alias, including substrings. Catalogue order wins even when a later exact organ exists. `clinicalForOrgan` in `app/bhms-pathology-data.ts` applies similar substring logic in reverse. In the disease index, choosing Ear → Otitis Media & Ear Conditions opened **Interosseous Membrane Of Forearm**, FMA23706, alongside ear study text. Applying the same resolver to this catalogue maps Urinary Bladder to cystic duct and Eye to tarsal bone. This is a navigation error independent of geometry integrity.

Use reviewed, dataset-specific organ-to-concept IDs with explicit one-to-many and unmapped states. Keep the selected pathology key when opening a disease or favorite. Currently both actions discard it and reopen the organ. Disable isolation on text-only records with zero selected meshes. Test the actual disease, favorite, search, mesh-pick and tool entry points, including legitimate compound concepts and content without a counterpart in the male dataset.

### 2. High · Dependency advisories require exposure-based triage (observed and code)

`package.json`, `package-lock.json`, `vite.config.ts` and `vercel.json` describe a static Vite client. The lockfile audit flags `react-server-dom-webpack` directly at critical, `vite` at high and `oxfmt` through `tinypool` at critical. No server-function endpoint appears in the deployment configuration. The production entry module inventory contains Three.js and study data and yielded no react-server-dom-webpack module. Vite itself runs during development and builds, and the dev command binds all interfaces. A package advisory is evidence for triage. Public endpoint exposure has not been demonstrated. [React server components advisory](https://github.com/advisories/GHSA-xqc2-xf4c-x3h3)

Inventory browser, dev server, build and optional mobile paths separately. Use npm explain to trace direct and transitive edges. Remove unused stacks after verifying consumers and peer requirements, update active tooling to compatible patched releases, refresh the lockfile, and rerun clean-install, build and browser checks. Record owner, affected environment and disposition for outstanding advisories. Serve dist in production.

### 3. High · Offline cold reopen can render an empty page (observed and code)

`web/main.tsx` registers `public/sw.js` on production window load. The initial HTML has already requested hashed JS and CSS. APP_SHELL precaches the HTML, favicon assets and manifest only. On a clean first visit the worker activated and cached all 15 gzip chunks, but the cache lacked the entry JS, CSS and model catalogue. Going offline and reloading left the app empty. `app/offline-models.ts` checks only model URLs for readiness. That cannot certify an executable shell.

The worker caches stable `/models/body-0.bin.gz`-style paths and `atlas.json` cache-first under a fixed v2 name. Different releases can reuse those paths. Activation deletes **every** other origin cache, and a non-navigation miss can receive HTML from networkFirst. Install suppresses precache failures. These are code findings. Cross-release corruption and collateral cache deletion were not exercised on the public deployment.

Generate a release-specific asset list, isolate app-owned caches, version catalogue and chunks together, and verify essential responses before advertising readiness. Limit HTML fallback to navigation. Show partial/download/retry status through desktop and mobile controls. Exercise first controlled visit, explicit download, airplane-mode cold reopen, storage denial and an upgrade with an old tab open. Preserve optional audio as an online feature.

### 4. High · Release verification stops short of user workflows (code)

`scripts/validate-atlas.mjs` checks counts, positions, index ranges and concept membership. `scripts/validate-interactions.mjs` exercises pure packing geometry, pointer classification and tool callbacks. Neither mounts React, compiles a shader in a browser, checks focus, registers a real worker, nor verifies what a disease button selects. There is no tracked CI workflow. `vercel.json` correctly installs with npm ci and serves dist, but its build skips type checking and validators. Repository history of manual browser checks in README is distinct from a repeatable gate.

Gate PRs on frozen install, types, both validators, production build and a production-browser smoke test. Include negative tests for wrong anatomy and incomplete offline caches. Keep software rendering suitable for CI and maintain a small physical-device matrix separately. Capture screenshots, console errors and build artifacts on failure. Smoke-test static deployments for shell MIME types, raw/gzip handling, license assets and worker updates.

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

### 11. Medium · Eager study modules enlarge the anatomy entry point (observed and code)

`app/page.tsx` statically imports clinical panels, repertory, remedy index and the pathology table. `app/clinical-panel.tsx` and the search tools reach the Allen corpus. A write-free Vite build exposed rendered module lengths of 946,471 for allen-remedies.ts, 78,879 for bhms-pathology-data.ts and 754,463 for three.module.js in the same entry. Rendered lengths describe module contribution before final bundle compression. They are not independent transfer sizes.

Lazy-load study panels and their data, moving direct imports out of Home as well. Keep a small organ-ID index available for navigation. Use an accessible panel-loading/error state and include lazy assets in the offline contract. Compare entry bytes and actual cold-route requests before and after. Avoid splitting Three.js solely to suppress the build warning if it is still needed immediately.

### 12. Low · Installed dependencies and duplicate code (code)

`tsconfig.json` includes vinext and Cloudflare types and .next paths, although the documented build is client-only. `package.json` includes RSC, Wrangler, OpenAI Sites and Cloudflare Vite tooling absent from the Vite configuration. `components/ui/chart.tsx` imports recharts and carousel.tsx imports embla-carousel-react. These are consumers even though the atlas entry does not import the widgets. Capacitor has a tracked config pointing to dist. Keep optional native intent explicit. Dependency count does not predict browser bundle size.

Audit import reachability, type-only use, CLI and peer dependencies before changing package declarations. Remove obsolete tooling in small batches with npm ci and types/build/smoke checks. `app/scene.tsx` repeats the latest/select ref assignments on consecutive lines. `app/page.tsx` declares an unused toolButton helper. The repeated CSS breakpoints in `app/globals.css` merit visual regression coverage before consolidation.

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
| Offline PWA | Existing manifest, worker, download UI and local favorites provide a base. Fix the release/cache contract before expanding content. | First-install control, storage quota, stale versions, lazy assets and system eviction. |
| Adaptive graphics | Current fixed device-pixel-ratio caps and dirty rendering offer a reversible quality control. Start with pixel ratio and optional decoration. | Profile real devices. Use hysteresis, a user override and fixed visual baselines. Preserve selectable parts, color cues and identity at every tier. |
| Female reference | Historical HRA female v1.5 source and CC BY attribution are documented. Optimizer has a female path. | No shipped female manifest/chunks. Types constrain sex to male, About is hard-coded, compression enumerates only atlas.json. HRA has partial coverage and distinct IDs. Require source verification, dataset-scoped selection and coverage review. |
| AI-assisted exploration | Build local guided queries using deterministic search/inspect, source-linked cards and bounded optional WebMCP calls. | Distinguish ambiguous or absent structures and cite evidence. Any later model integration must be opt-in, avoid sending study history by default, and keep the complete learning workflow available without keys or paid services. |

See [ROADMAP.md](ROADMAP.md) for sequencing and release acceptance criteria.
