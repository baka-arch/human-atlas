# Human Atlas handoff

Verify the current revision and PR status before resuming. Keep verbose test logs outside Git.

- Current milestone — Clinical Immersion Phase 7 (see the last section). Earlier: Phase 9A authentication foundation in [PR #17](https://github.com/baka-arch/human-atlas/pull/17), branch `feat/auth-foundation`, reconciled with PR #22 at integration `b94e1ab`.
- Authentication — Optional email OTP and Google PKCE, Android Keystore storage, validated callbacks, and the PostgreSQL ownership migration. Sign-out retires the old SDK client and clears the device session and OAuth handshake before attempting remote revocation. The regression covers offline, HTTP 503, held refresh, reconnect, restart, and unchanged local learning data.
- Content and artwork — Integration retains the content replacements from PRs #18–21 and the original mark, repository screenshot and Android launch resources from PR #22. The [provenance register](CONTENT-PROVENANCE.md) documents all 14 corpora for redistribution. Medical, educator, editorial, audio, and design reviews remain pending.
- Release controls — Strict provenance passes. Separate [release authorization](RELEASE-AUTHORIZATION.md) blocks web, Android and iOS distribution, and integration disables Vercel Git deployments. Both CI workflows retain the release-gate checks and private engineering builds. Follow the release doc for dashboard settings and older branches.
- Validation — Prior integration logs are in /tmp/ha9-integration and sign-out logs in /tmp/ha9-logout. This reconciliation records local logs in /tmp/ha9-pr22 and hosted results in PR #17. Runtime auth tests use isolated GoTrue or synthetic Chromium responses and a simulated Android vault.
- Remaining — PR #17 merged into integration 2026-12-04 21:43 UTC. Before enrolling private pilot users, verify live Google, SMTP, Android App Links and on-device Keystore behavior using [AUTH-PILOT.md](AUTH-PILOT.md). Keep account import and cloud sync outside this milestone.

## Parallel checkpoint: UI/UX design tooling

Kept separate so concurrent checkpoints above are not overwritten.

- Branch chore/ui-ux-design-skills (PR #23) from integration da44ce9, reconciled with eff2fa0 (PR #17 merge). Development tooling and documentation only, plus two Tailwind `@source not` lines in app/globals.css that keep skill text out of the production CSS (approved by the maintainer 2026-12-04 as a narrow scope exception; dist byte-identical to integration when built at the same path).
- Added: human-atlas-design skill; vendored ui-ux-pro-max, impeccable (instructions only, no engine) and web-design-guidelines in .agents/skills with .claude/skills symlinks; optional Emil (4 skills) and Sakuga VFX reference in .agents/optional-skills; PRODUCT.md; DESIGN.md (Current vs Proposed); .agents/THIRD-PARTY-SKILLS.md; .agents/skills-lock.json; scripts/validate-agent-skills.mjs.
- PR #23 merged into integration 2026-12-04 22:12 UTC. The redesign milestone is now in exploration (next section).

## Parallel checkpoint: premium UI/UX redesign exploration

- Branch claude/project-thread-893d7g from integration 5e17090 (PR #23 merge). Design exploration and documentation only; no production component, dependency, auth, artwork or release-authorization change.
- Added: UI-UX-AUDIT.md (screenshot and code evidence), DESIGN-CONCEPTS.md (directions A, B, C, recommendation, phased plan), static HTML prototypes in docs/design/redesign-2026-12/concepts; screenshots, renders and prototype images are kept out of Git (provenance gate admits only documented images) and published in the private review gallery https://claude.ai/artifact/9Npy8BX94vyhnMuuFG3KQX, DESIGN.md Proposed rows P-6 to P-8 and a browser-verified note on the night token selector.
- Evidence: production build at 5e17090 captured with Playwright Chromium and SwiftShader at 1440×900, 834×1112, 390×844 and 844×390; contrast and touch-target scans in the page. Not physical-device evidence.
- 2026-12-05 decisions (Atul): Direction A base with C's study overview and B's callout; bundle Inter locally (verified, see REDESIGN-IMPLEMENTATION.md); Phase 0 approved as four separate PRs. Consolidated hybrid mockups in concepts/hybrid-final.html, superseded the same day by the refined A+B+C mockups in concepts/final-hybrid.html (34 frames; DESIGN.md P-6g to P-6l).
- Visual design "Clinical Immersion" APPROVED by Atul 2026-12-05 (DESIGN.md P-6, decision log). Next action — Codex implements phases 1 to 8 from REDESIGN-IMPLEMENTATION.md after the Phase 0 PRs merge; Claude does not implement the redesign. Physical Android observations A1 to A6 (2026-12-05, Atul's APK in airplane mode) are in UI-UX-AUDIT.md and mapped to phases in REDESIGN-IMPLEMENTATION.md; screenshots kept privately outside Git; no device fix claimed until Atul tests a new APK. Phases 1 to 8 stay blocked until DESIGN.md records visual approval. Codex handoff: REDESIGN-IMPLEMENTATION.md.


## Clinical Immersion Phase 1 checkpoint

- Branch `design/clinical-immersion-foundations` from `4d667e9`, after Phase 0 PRs #25–28. Scope is foundations and Inter only.
- Applied the approved palette and semantic type, spacing, radius and surface tokens to the existing interface. Browser chrome and the renderer backdrop follow the same theme. Anatomy, navigation, auth and release control paths retain their previous behavior.
- Inter 4.1 Latin and its OFL licence are release-scoped shell assets, validated in source, offline browser and native packaging. Source and checksum records are in CONTENT-PROVENANCE.md.
- See the Phase 1 review evidence in REDESIGN-IMPLEMENTATION.md, local logs in /tmp/ha-phase1 and the PR checks for the exact tested revision. Screenshots live outside Git. Review Phase 1 only.


### PR #29 independent review

- Applied six Phase 1 corrections after `7736229`. The identity and tools now reserve space together, the presets fit a two-column grid, the clinical action row can wrap as a group while the Quiz label stays whole, and the portrait caption flows above its dock.
- The audio fallback inherits the active control's on-primary role. A simulated failure measured 7.75:1 day and 9.09:1 night across the four reference sizes. All panel surfaces are opaque and unblurred in the checked states. The original day fallback reproduced at 1.16:1.
- Verification — `scripts/test-foundations-browser.py` checks rendered bounds, intersections, coarse-pointer targets, Quiz activation and visible height, audio contrast, and computed panel styles. The four reference sizes passed in both themes. TypeScript, atlas/graphics/learning/profile/clinical/interaction validators, malformed fixtures, production and native packaging, APK hash and credential scans, strict provenance, and release-gate checks passed. Additional narrow-phone, native-browser, offline and hosted results are recorded in the PR and in /tmp/ha29-review.
- Review screenshots remain outside Git. Inter source, licence, and packaged bytes carry forward. Review PR #29 before beginning a later phase.

### PR #29 laptop header correction (R1)

- Re-review of `5ad1eed` found the identity sized from space left beside the labelled toolbar: between 1361 and 1440px "Human Atlas" wrapped, and the real "Offline storage unavailable…" status shrank the title block to 0–52px over the Systems panel.
- Fix, authorized by the maintainer on this branch: toolbar labels collapse up to 1440px (was 1360px); the visible offline label is capped at 136px with an ellipsis; from 768px the identity keeps at least 200px. The offline button's name, tooltip and live region carry the full message, including the "Offline · " prefix, and the collapsed live region stays in the accessibility tree instead of `display:none`. The duplicate identical `button.glass` rule was removed; the remaining copy still follows `.glass`, so the cascade is unchanged.
- Regression — `scripts/test-foundations-browser.py` now checks the header at 1360, 1366, 1440 and 1441px, with service workers blocked (real unavailable status) and allowed, online, offline and with the longest worker message, in both themes: title block ≥200px, one-line title, no overlap with the tools or Systems panel, tools inside the viewport, collapsed status ≤46px at ≤1440px and the full message exposed. These assertions failed on the `5ad1eed` build and pass after the fix; the six earlier contracts still pass at the five reference sizes. Logs in /tmp/ha-r1/logs, screenshots outside Git.
- Scope excludes Phase 2, release authorization, auth and artwork. Next action: Atul's review of PR #29.

## Clinical Immersion Phase 2

The shell branch `design/clinical-immersion-shell` starts at integration `99414a5` (PR #29 merged, including its laptop and long-status fix). The four destinations use the existing disease index, remedy index, learning panel and live atlas. Desktop and tablet share the top navigation, portrait phones have a 52px app bar and bottom navigation, and short landscape uses a 72px labelled rail. Profile, offline, ambience and theme controls share the shell. The renderer, data, credentials, learning formats and release authorization remain under their existing owners.

Keyboard order starts with Explore, Clinical, Materia Medica and Study, then the available utilities. Enter or Space opens a destination. Slash opens search outside editors and study. Escape dismisses the current popup. Android Back dismisses a sheet or temporary tool, closes the underlying panel, returns to Explore, then delegates to the platform. Unfinished study sessions retain their existing pause confirmation on Back and when changing destinations.

The production foundations suite covers all four destinations, target sizes, focus order, responsive fit, and the existing audio, preset, caption, quiz and laptop-status contracts. The native-browser suite exercises sheet → panel → Explore → platform exit, and the study suite checks cancellation of a tab switch during an exam. Software-rendered browser captures stay private and outside Git.

TypeScript, engineering build, model/content/interaction/learning validators, strict provenance, release-gate fixtures, npm audits at the CI threshold, Android asset validation and a clean debug and instrumentation build passed during implementation. A stale incremental Android resource cache failed to link the existing launcher artwork; assembling the tracked Android project with a fresh build directory succeeded. See [PR #30](https://github.com/baka-arch/human-atlas/pull/30) for the final revision and hosted validation. Local evidence is in /tmp/ha-shell. Next action is maintainer review of Phase 2 and a physical-device navigation check.

### PR #30 review corrections

Applied by Claude on the shell branch with the maintainer's authorization while Codex was out of quota. Scope stays inside Phase 2.

- Landscape rail with a detail sheet: a pre-shell rule in app/globals.css hid every `.top-actions` while a detail sheet was open in short landscape, which now matched the rail utilities. The rule keeps hiding only the view controls, so Search, ambient sound and the tools menu stay visible and clickable beside the sheet.
- Tablet bar: from 768 to 1099px the offline, theme and profile buttons move into the menu when it opens, so the identity absorbed 138px and the tabs jumped right. The utilities row now reserves its closed width (six 44px controls), so tabs and controls stay put.
- Dissection check at the coronal plane end: a timing issue, not a rendering regression. The hosted failure on `3cdb9bb` ended with the plane at position 100 and the label already hidden, but the draw that applied the plane took 6.2s on SwiftShader against the 5s assertion wait; the whole hosted job ran about 50% slower than the passing `337b21f` run, and no renderer, label or dissection code changed between the two. The diagnostics now expose `drawnSection`, the plane applied by the most recent draw (labels resolve in that draw), and the suite waits for that draw before asserting the label is hidden. The assertion itself is unchanged.
- Regression: the foundations suite now checks that opening and closing the tools menu leaves every tab and bar control in place at each reference size, and that the short-landscape rail utilities stay visible, hit-testable and usable with a detail sheet open.

Remaining low-priority findings, assigned to later phases:

| Finding | Phase |
|---|---|
| Study hides the shell utilities (app/shell.tsx renders them only outside Study); the design keeps them on every tab | 5 Study overview |
| Back or closing a panel can leave Clinical or Materia Medica selected with no panel open | 4 Clinical and materia medica |
| Favourites count is no longer shown on the tools button | 4 Clinical and materia medica |
| Phone keyboard order reaches the bottom tabs before the top bar utilities | 3 Explorer and inspector (phone layout) |
| Desktop bar is 60px; the approved design uses 56px | 3 Explorer and inspector |
| In the 300px short-landscape detail sheet the "Clinical & Materia Medica" tab label runs past its tab | 4 Clinical and materia medica |
| The header no longer names BodyParts3D. Attribution stays reachable through Source & credits, About this atlas and the Study panel; Phase 3 adds the visible credit line, including in full screen | 3 Explorer and inspector |

Next action: maintainer review of PR #30 and a physical-device navigation check. Phase 3 has not started.

## Clinical Immersion Phase 3, checkpoint A (explorer and inspector)

Implemented by Claude on branch `design/clinical-immersion-explorer-p3a` from integration `b0dd36c` (PR #30 merged), authorized by the maintainer while Codex was out of quota. Draft PR into `docs/human-atlas-technical-audit`. Scope: P-6d, P-6g, P-6h and P-6k for the explorer. Original-colour isolation (P-6i), full screen (P-6j) and Phases 4 onward are not started.

What changed

- Layouts. `app/explorer-layout.ts` derives `desktop` (from 1100px), `tablet` (768 to 1099px), `phone` and `landscape` (landscape up to 600px tall, whatever the width) and sets `data-layout`, `data-systems` and `data-inspector` on `.studio`. `app/explorer.css` (imported after shell.css in web/main.tsx) places every explorer surface from those attributes; older rules in globals.css stay underneath and are overridden there.
- Desktop and tablet. The systems panel floats on the left (264px) and collapses to a 56px rail (`Collapse systems panel` / `Show systems panel`, remembered as `atlas-systems-collapsed`). On tablets and on desktops narrower than 1280px it shows as the rail while the inspector is open, unless the user shows it. The inspector floats on the right (384px) and collapses to a 56px rail (`Collapse inspector` / `Show inspector`). The model controls are one pill toolbar centred between the panels: views menu, rotate, labels, dissection, explode slider, reset. Words drop below 1280px; every control keeps its name.
- Phone and tablet inspector. A bottom sheet with peek (one 92px row: name, system, Isolate, expand, close), half and full detents. The sheet is drawn at full height and moved with `transform` only; content below the visible part is `inert`. The grab bar and header follow the finger, can be caught mid-animation and snap by position plus release velocity (last 100ms). The expand button cycles the detents and Arrow Up / Arrow Down step them. Clinical records open at full on phones and half on tablets; anatomy opens at peek. The full detent stops below the credit line.
- Phone and landscape controls. A stack of 44px round buttons at the right edge (systems, labels, camera views and explode, reset); the camera popover holds the four views, spin, dissection and the explode slider. In landscape the stack sits beside the 300px inspector and the credit sits at the bottom left. Phone tabs now follow the top bar in keyboard order (Phase 2 low-priority item).
- Safe frame (P-6h). `app/safe-frame.ts` measures the stage less the safe-area insets (`.safe-area-probe`) and every visible surface (largest first). `app/scene.tsx` fits the camera to that frame only on explicit actions (reset, view preset, explode, isolate, study target). When a panel, sheet or detent changes, only the projection moves: a view offset recentres and, if needed, scales the fitted content into the new frame over 240ms (instant under reduced motion). Camera position and orbit target never change for layout. A window resize refits only a camera the user has not moved. The frame freezes while the sheet is at full. When the render loop goes idle, the orbit damping residual is discarded so a later panel change cannot replay it as drift (this also affected the integration build).
- Isolation fits all eight projected corners of the selection box inside the frame. The fixed `reservedHeight` framing is gone; at 800×360 the assembled body fills at least 80% of the frame height (A4).
- Diagnostics (`?atlasDiagnostics`): `safeFrame`, `fitFrame`, `fittedContent` (current projected content bounds), `projection` (with `settled` and `userScale`), `modelBounds`, `selectionBounds`, `manualCamera` and `loopIdle`, in stage pixels.
- Attribution. "Model: BodyParts3D, CC BY 4.0 · Source & credits" is an opaque credit line at the top of the stage (bottom left in landscape, shortened to "BodyParts3D, CC BY 4.0 · Credits" on phones and landscape). It stays visible with the inspector open at every detent.
- Shell. The desktop and tablet bar is 56px (was 60px). `SheetContent` accepts a portal `container` so the inspector renders inside `.studio`, under the phone tab bar.

Physical Android evidence (Phase 2 APK, release `ac037a4c689f26dc8dbfe3a2`): the wide landscape panel, clipped tab label and Quiz Mode row, the oversized landscape controls, the sheet over the explode toolbar, the tiny portrait model and the credit under the toolbar are the failures this checkpoint targets. They are addressed in software WebGL only; none is confirmed on a device until the maintainer tests a new APK.

Verification (software WebGL, Chromium with SwiftShader; not physical-device evidence)

- New `scripts/test-explorer-browser.py` (added to CI): at 1440×900, 1366×768, 834×1112, 390×844, 844×390 and 800×360 in day and night, the safe frame never intersects the header, tabs, systems panel, inspector, toolbar or credit; the toolbar never overlaps the inspector, panels or credit; the model and the selected structure stay inside the frame at peek and half, collapsed and expanded panels and after isolation; selection, detent, panel and collapse changes leave camera position and target unchanged; the peek row is 92px with inert hidden content; detents work by button, keyboard and pointer drag; 44px targets on touch layouts; the credit is visible and unobstructed; safe-area overrides on phone and landscape keep surfaces and frame inside the insets; a manual orbit survives panel and detent changes with motion enabled.
- Adapted existing contracts: foundations (portrait caption must not intersect the control stack instead of sitting above a full-width dock), accessibility (contrast scan includes the credit and tab labels, which are the visible chrome in short landscape), rendering (Isolate is found by its accessible name; its visible word is now "Isolate").
- Container results (PR #31, checkpoint commit 114ce1e plus the mobile tap-timing fix): npm run check and all validators (atlas, interactions, clinical navigation, learning, graphics, profiles, atlas integrity, provenance --release, release gates, agent skills, auth config, release models, content sources --built, native assets) pass; browser suites foundations, explorer, clinical, accessibility, rendering, dissection, study, mobile, profiles, storage, offline and native pass. Docs edits leave the built CSS hash unchanged. Hosted CI status is reported on PR #31.
- test-mobile-browser.py now waits for the settled projection before tapping a label anchor: the panel close animates the view offset for 240ms, and one run tapped the moving anchor.
- Review screenshots are private in /mnt/project-files/reviews/phase3a/ and stay out of Git. No physical-device verification has been done for this checkpoint.

QA round (independent QA on 114ce1e; fixed in 9f31a07 on the same PR)

- Toolbar clipped by both panels at 1280×768: the toolbar now sizes to the room between the panels (container query on `.studio-dock`, words and slider width shed by available width, never wider than its dock). `app/explorer.css` is excluded from Tailwind source detection in globals.css so the container query does not generate utility classes.
- Body filled 38.8% of the 800×360 frame after a manual orbit and resize: the projection scale now comes from the current projected bounds of the visible geometry (`contentBounds` in scene.tsx, cached world box, recomputed when visibility or explode offsets change), scaled about the camera axis so it fits the frame. It no longer uses a size stored at the last fit, so orbiting, resizing and tablet detents use live bounds. An intentional zoom past a frame fit is kept as `userScale` (diagnostics `projection.userScale`); explicit fits reset it to 1.
- Framing lagged a detent change: `measureSafeFrame` reads where a sheet or docked toolbar will rest (end of its running transform transition), so the projection moves with the sheet.
- Credit pill under search, disease and remedy drawers: on desktop and tablet drawers open below the credit; on phones the credit moves above the tab bar (and the caption hides) while a drawer is open.
- Tablet systems rail ran behind the sheet and counts stayed hidden: the folded rail is a single button above the sheet, `Show systems panel` now works with the inspector open (sheet drops to peek, panel stops above the toolbar), and the tablet panel shows per-system counts.
- New explorer checks: 1280×768; orbit then 800×360 (≥80% of frame height, camera unchanged), 834×1112 half and 1280×768; model vs toolbar, credit and systems surfaces; toolbar not clipped; drawers vs credit; tablet rail and counts; wheel zoom kept across an inspector collapse. Waits use the new `loopIdle` diagnostic, which hosted runners need.
- CI split: the `explorer` job runs the foundations and explorer suites beside the main `validate` job, with 60 and 45 minute limits. Orbit damping decays per frame and coasts for minutes at hosted frame rates, so the explorer suite stops it with the diagnostics-only `atlasSettleCamera()` hook before checking that layout changes leave the camera still. On hosted software WebGL the same suite took 7 to 19 minutes from run to run, and the single job (24 of 30 minutes on the integration branch) ran out of time. Suites that resize the viewport and then use explorer panels must wait for `.studio[data-layout]` to match, because the layout follows a matchMedia listener that can land late on hosted runners (dissection suite updated).
- Before/after evidence is private in /mnt/project-files/reviews/phase3a-qa/ (before, after, compare-*.png, metrics). Container runs on 9f31a07: all validators and all 12 browser suites pass.

Remaining for Phase 3 (next checkpoint and follow-ups)

- P-6i original-colour isolation switch beside an isolation chip; P-6j full screen (Fullscreen API on web, immersive bars on Android, credit kept, Esc and Back exit, toolbar dims after 3s).
- Android Back could step the sheet down a detent before closing it; today Back closes the sheet (unchanged contract in the native suite).
- Frame timing on a named phone before and after, and the maintainer's APK check of A2 to A4.
- The tablet systems panel and desktop collapse animations are instant; a 180ms fade and 12px slide (P-6f) can be added without moving the camera.
- Phase 2 items still assigned to Phase 4 and 5 are unchanged.

## Clinical Immersion Phase 3B

Branch `design/clinical-immersion-explorer-p3b` starts at `2269c50`, after PRs #31 and #32. The isolation chip can restore surrounding anatomy without clearing the selected concept. Its per-profile switch changes only the batched material's tint uniform. Fullscreen uses the browser root API with an in-page fallback and Capacitor SystemBars on Android. Escape and Android Back restore the explorer layout. BodyParts3D attribution remains accessible, and model controls dim after three idle seconds.

The production SwiftShader test changed 109,498 pixels on isolated FMA15900 while retaining its camera, projected bounds and catalogue identity. All 31 source model file hashes match the integration base. The focused fullscreen test covered desktop, tablet, portrait and short landscape, including the credit dialog, Escape, browser-driven exit and restored focus. The Android engineering and instrumentation APKs compiled. Packaged assets and the client credential scan passed. Strict provenance and the separate release authorization gates passed, with public release blocked for all three targets.

Review [PR #33](https://github.com/baka-arch/human-atlas/pull/33) for the integrated results and latest revision. Local evidence is in /tmp/ha3b. Screenshots stay private and outside Git. The Android browser suite simulates the bridge. System bars, hardware Back and frame timing on a physical Android device remain to be verified.

The safe-frame observer watches fullscreen changes explicitly. The resize path defers projection and buffer changes while the canvas is zero-sized. The Android configuration keeps Capacitor's native inset handling. The production presentation suite includes a transient zero-sized host regression.

### PR #33 hosted pixel regression

At `e612451`, foundations and explorer layout passed on the hosted runner. The presentation suite timed out in Chromium screenshot capture after viewer readiness and font loading. The underlying compositor or SwiftShader scheduling cause is unconfirmed. The test now reads the same selected region from the WebGL drawing buffer within the renderer's animation callback and verifies the sampled frame matches the settled render. The presentation suite has a separate hosted runner. Local evidence is in /tmp/ha33-fix and final checks are linked from PR #33.

The PR #33 review also reproduced the long FMA3874 chip extending 244px into the short-landscape inspector, a 174px chip on a 320×568 phone, the compact fullscreen Dissection action, the desktop fullscreen hint, premature fallback fullscreen exit, and the chip remaining behind phone search. The chip now uses both stage boundaries and a single-line name with the full accessible description. Search suspends the chip and restores the same isolation and colour choice on close. Fullscreen removes Dissection and the hint from both toolbars and dismisses the camera popover first. The production presentation suite passes the requested sizes in day and night themes, checks 44px targets and asserts the narrow-phone safe frame is at least 220px high. See PR #33 for final hosted results.

## Clinical Immersion Phase 4 (clinical details and materia medica)

Implemented by Claude on branch `design/clinical-immersion-phase4` from integration `6f28e00` (PR #33 merged), authorized by the maintainer while Codex was out of quota. Scope: Phase 4 of REDESIGN-IMPLEMENTATION.md only (frames `f-*-clinical-*` in `concepts/final-hybrid.html`). Phase 5, merge, deploy and release authorization are untouched.

What changed

- `app/clinical.css` (new, imported after explorer.css in web/main.tsx and excluded from Tailwind source detection like explorer.css) restyles the Clinical & Materia Medica tab, the disease index, remedy index and comparison, repertory and exam favourites with the existing theme roles: opaque 16px floating drawers with an icon heading, pill search fields, a segmented Index/Compare and Multi-Symptom/Keywords switch, 12px bordered pathology cards with the favourite inside the header, remedy records as name, citation and keynotes on a hairline, sentence-case section labels and 10px notice surfaces. Touch layouts use 44px rows, chips and buttons; fine pointers use 40/32px.
- Drawer placement: right of the stage on desktop and tablet, below the credit, clear of the systems panel (width from `--occ-left`) and the bottom toolbar; the comparison widens to 640px and shows two columns whenever the drawer is at least 480px wide (container query), otherwise stacks. Phones: full height between the app bar and the credit above the tab bar, with the control stack hidden behind the drawer. Short landscape: beside the rail, full height; on screens up to 600px tall the whole drawer scrolls as one column (before, the landscape disease list showed a single row and the comparison had no room).
- Clinical tab links (approved frame): Disease index, Compare remedies (opens the comparison), Repertory matcher and Exam favourites with its count, each selecting its destination tab.
- Phase 2 follow-ups assigned to Phase 4: closing the destination's own index (Escape, close button or Android Back) now returns to Explore in the same step, and closing the inspector with no index open selects Explore, so Clinical or Materia Medica is never selected without its panel; Android Back from an inspector still steps back to the index first (native suite updated). The favourites count is back on the tools star (badge while labels are collapsed, full count in its tooltip and the menu label). The short-landscape tab label fits (asserted).
- A CSS bug that uppercased provenance badges inside remedy relationships is gone (labels are scoped to their own span).
- Accessibility: mode switches expose `aria-pressed` in a named group, decorative icons are `aria-hidden`, icon-only controls have tooltips, Allen's Keynotes summaries and accordion triggers have visible focus rings.
- No content text, citation, notice, data file, storage key, dependency or release file changed. Data files (`app/bhms-pathology-data.ts`, `allen-remedies.ts`, `repertory-suggestions.ts`, `clinical-quiz.ts`, `anatomy.ts`, `content-provenance.ts`, `public/`, `sources/`, `RELEASE-AUTHORIZATION.json`) diff to zero against `6f28e00`.

Verification (software WebGL, Chromium with SwiftShader; not physical-device evidence)

- `scripts/test-clinical-browser.py` gains `test_clinical_immersion`: at 1440×900, 834×1112, 390×844 and 844×390 in day and night it checks drawer placement against the credit, header, tab bar, systems panel and viewport, a usable list height, AA text contrast and 44px touch targets inside every drawer and the clinical tab, no clipped controls or sideways scrolling, notices, year badge, provenance and sources present, Quiz Mode toggling, the tab label fitting, the clinical links, side-by-side comparison from tablet width, mode switch states, the repertory chip and the Explore return.
- Local results and logs are in /tmp/p4-logs; the PR lists the final revision and hosted CI. Before and after screenshots (4 sizes × 2 themes × 6 states) are private in /mnt/project-files/reviews/phase4/ and stay out of Git.

Remaining: maintainer review; physical-device check of the clinical drawers on the next APK; DESIGN.md rows move to Current only when the PR merges. Phase 5 has not started.

### PR #34 QA corrections

Independent QA of `c2de8fa` (relayed by the maintainer) found three issues; all reproduced in the container before fixing.

- Night favourites: `html.night` drawer row rules matched every button in `.disease-group`, including the favourite's remove control (which shares the row class), so remove buttons grew to 336–350px. The row selector now names the pathology button, the favourite's name and the remedy row only; the remove control has its own fixed 44px circle. No `!important`.
- Isolation chip over drawers: the chip (Phase 3B) stepped aside only for search. It now also steps aside while the disease index, remedy index or comparison, repertory or exam favorites is open, and returns on close with the same structure, colour choice, camera and manual zoom (isolation state itself never changes).
- Drawer origin: a drawer opened from the clinical tab's links (disease index, comparison, repertory, exam favorites) now closes back to that clinical tab with close, Escape and Android Back, instead of detouring to the Disease Index. Drawers opened from the destination tabs or the tools keep their contract, and Back from the inspector still steps to the index. The links' accessible names start with "Open" so they never collide with the toolbar's own Repertory matcher and Exam favorites buttons; visible spelling is "Exam favorites" everywhere.
- Regression: `test_qa_corrections` in `scripts/test-clinical-browser.py` runs at 1440×900, 1280×768, 834×1112, 390×844, 844×390, 800×360 and 320×568 in day and night: populated favourites (44px remove controls inside the drawer, readable names), the FMA3874 isolation chip absent under each of the five drawers and restored with the same name, colour switch, camera position, target and user scale, and the origin-aware close paths.
- CI: with the new coverage the hosted `validate` job (browser suites run in sequence) reached its 45-minute limit on `c714536` and was cancelled during the offline step, after every browser suite had passed. The clinical suite now runs as its own `clinical` entry in the separate browser-regression matrix (60-minute limit), the same split Phase 3 used for explorer and presentation. No test was removed or shortened.
- Hosted presentation failure on `180a463` (run 47636419757): `button('Isolate structure').click()` timed out after Playwright logged "performing click action", with the button visible, enabled and stable and no "intercepts pointer events" retry, so nothing covered it. `180a463` changed only the workflow and this file; the hosted logs show the same JS and CSS bundles (`index-1cxU-x3Q.js`, `index-DrAjnXV1.css`) and the same requests as the passing `c714536` presentation job, on the same runner image and Chromium 151. Locally the suite passed 8 of 8 runs on that build, including CPU throttled 4x and 8x (click acknowledged in 0.27 and 0.62s). Conclusion: the browser did not acknowledge the input, the same hosted SwiftShader scheduling class as the PR #33 screenshot timeout, not an interaction regression. The test is unchanged except that an unacknowledged Isolate click now reports whether the page thread still answers, the render loop state and the topmost element at the button's centre before re-raising the original timeout (checked locally with a deliberate cover: it names the cover and re-raises). No timeout, force or assertion changed.

Pre-existing, out of scope (not changed here): on the tablet layout with the inspector at its full detent, the camera controls button overlaps the sheet's top edge. QA reported it as predating Phase 4 (not re-measured in this round); it belongs with the Phase 3 sheet and toolbar follow-ups.

## Tablet camera-controls hotfix

Scratch branch `fix/tablet-camera-controls` starts at integration `a275d89`. On the untouched production build, both 834×1112 and 768×1024 exposed the camera button at full detent. Its bounds were y=50–94, crossing the 56px header boundary, while the settled sheet began at y=112. The camera nav's explicit visibility overrode its hidden parent. The full-detent rule now removes the entire dock from layout and keyboard navigation on tablet and phone. Lowering the sheet restores the same controls. This follows the approved full reading detent and changes no camera or renderer code.

The explorer regression checks the camera button and accessibility landmark directly, adds 768×1024 in both themes, and opens and closes camera views by keyboard after lowering the sheet. Existing camera and safe-frame checks still run. Before/after captures and local logs are in /tmp/ha-tablet. The PR records final checks. Physical Android verification remains separate.

## Clinical Immersion Phase 5

Scratch checkout /workspace/scratch/atlas-study, branch `design/clinical-immersion-phase5` from integration `c10ce2e`. The Study destination previously opened a small default card panel or jumped directly into the saved question. Baseline captures cover all eight requested sizes in both themes, with two additional empty-profile captures. The redesigned Overview shows a saved session, four study modes, recent recorded results, most-missed structures from `missed()`, and the three profile-scoped saved counts. The inspector still opens a structure card directly. Users explicitly resume a saved draft, and starting a different session requires confirmation before replacing an unfinished draft.

The existing card catalogue, exam grading, timer lifecycle, profile storage formats, export, geometry and release protections remain the source of truth. Local logs and private before/after captures are under /tmp/ha5. See the Phase 5 PR for final test results and any intermittent hosted failures. Physical Android evidence is still outstanding.

### Phase 5 Study shell parity

Study keeps Search, ambience, offline status, theme and local profiles in the existing responsive shell. Searching from Study Overview, cards, setup or results returns to Explore and opens the existing search drawer. Search and its shortcut are disabled during an active question session, and the viewer and WebMCP answer-masking rules still apply. Anatomy-changing tools stay in Explore and the clinical destinations. Theme and audio changes can stay in an assessment. Confirming a local profile switch preserves the outgoing profile's draft and remounts the viewer for the incoming identity. On Android, Back closes an open profile sheet, audio widget or tools menu before acting on the assessment.

Pause and profile-switch prompts mention the running timer only for timed examinations. Practice, Revision and untimed Examination keep their saved answers without deadline language. The existing FMA3874 long-title inspector overlap at 320×568 half detent belongs to a separate hotfix. The private before/after archive is `human-atlas-study-utilities-review.zip`. The Study suite checks utility keyboard access across the eight viewports in both themes. The profiles suite exercises opening the dialog from an active exam, focus return, and declined and accepted profile switches with saved answers. See PR #36 for exact hosted results.

### Narrow-phone inspector follow-up

Branch `fix/inspector-long-title`, scratch checkout `/workspace/scratch/atlas-inspector`, based on integration `0770318` (PR #36 merged). Reproduced FMA3874 at 320×568 in Day and Night. At half detent the title grew inside the translated full-height sheet and pushed Study card to y=535.6–579.6 under navigation beginning at y=504. Hit testing identified the bottom navigation above the button.

The responsive CSS limits the title to an ellipsized line in the short, narrow phone half detent and lets all three labelled actions fit on one row with 44px minimum targets. The semantic heading retains its full name and the full detent renders it wrapped. Peek stays at 92px. Layout, camera projection logic, clinical data, learning storage and release rules are unchanged outside this CSS adjustment.

The explorer suite covers long titles, detents and actual hit testing in both themes, with alternate long and short titles, keyboard access, isolation and Study entry at 320×568. Captures and measurements are under /tmp/ha37. The PR records final hosted checks. Physical Android remains unverified.

## Clinical Immersion Phase 6

Scratch checkout `/workspace/scratch/atlas-callout`, branch `design/clinical-immersion-phase6`, based on integration `1e113d7` (PR #37 merged). The baseline label used the picker but could cover the selected anatomy. At 320×568 the isolated bladder's old button was entirely inside its projected box in both themes. Three.js is 0.159.0 in the lockfile and installation. Context7 was unavailable. The installed Vector3, PerspectiveCamera and Raycaster source verified that projection and unprojection use the active view offset.

The existing Labels preference controls one DOM callout backed by the same clipping-aware surface picker as a canvas tap. Placement checks the projected selection and available space around current and transitioning controls in canvas CSS pixels. The leader starts at the projected hit point. Invalid candidates, active gestures, unavailable geometry, hidden anatomy and learning suppress the callout. Renderer diagnostics separate annotation time from WebGL submission time. See `scripts/test-callout-browser.py` and /tmp/ha38 for the regression and private measurements. Existing dissection pixel thresholds remain in force and its comparison explicitly excludes the DOM overlay. The Study suite enables labels before exercising answer masking.

Hosted explorer exposed an inset-sheet visibility race at 390×844. With reduced motion, clearing Base UI's `data-starting-style` changes opacity without a resize or transition event. A local fixture reproduced y=734 for the frame bottom after the sheet at y=654 became visible. The safe-frame observer now invalidates on the sheet's starting and ending styles. The explorer fixture covers the visibility change and checks that the camera pose remains unchanged.

Two hosted clinical attempts stalled waiting for the guest button to become stable at the start of the second test group. The first navigation group's page still owned a live viewer until the entire job ended. Each clinical group now gets a fresh Chromium process after teardown of the preceding one. The application and every clinical assertion and pointer interaction keep their original behavior.

PR #38 merged into integration 2026-12-06 21:00 UTC (`7773fad`); DESIGN.md records Phases 1 to 6 as Current.

## Clinical Immersion Phase 7 (welcome, local profiles, pilot account)

Implemented by Claude on branch `design/clinical-immersion-phase7` from integration `7773fad` (PR #38 merged), in a scratch checkout, authorized by the maintainer while Codex is out of quota. Scope: Phase 7 of REDESIGN-IMPLEMENTATION.md and DESIGN.md P-5 only. `concepts/final-hybrid.html` has no welcome, profile or account frames, so the approved tokens, opaque surfaces, pill controls and type scale are applied to the existing structure. Phase 8, merge, deploy and release authorization are untouched.

What changed

- `app/profiles.css` (new, imported after clinical.css in web/main.tsx, excluded from Tailwind source detection) replaces the welcome and profile rules that were in app/globals.css. Both themes use the shared roles only.
- Welcome: 56px top bar with the mark and a labelled Day/Night pill (icon only below 360px), intro left and an opaque 16px panel right on wide screens, stacked on phones, compact in short landscape; inputs 48px, pill primary and outline guest buttons. The theme control moved from the bottom to the top bar, so it now precedes the form in keyboard order.
- Profile manager: opaque floating sheet on tablet and desktop (20px radius, 12px inset), full screen on phones with safe-area padding; current profile with an initial avatar, rename row, profile rows with initials, ellipsized long names (full name in `title` and the accessible name) and a "Current" chip, new-profile row. The sheet height follows `--keyboard-inset`.
- Pilot account: heading with an "Optional" badge, labelled email and code fields, primary Send/Verify, ghost Change email, outline Google, an offline notice (nothing is disabled offline), a busy spinner in the acting button (`aria-busy` on the section, stopped by reduced motion), error tone and `aria-invalid` after a failed action, signed-in identity row and outline sign-out. Provider calls, messages and their order are unchanged.
- Not changed: `app/profile-store.ts`, `app/profile-model.ts`, `app/auth/provider.ts`, `app/auth/storage.ts`, `app/auth/config.ts`, native storage, storage keys and schemas, release files, data and content. No dependency added. Local profile deletion does not exist and stays out of scope (maintainer decision 2026-12-06); the profiles suite asserts there is no delete control.

Verification (software WebGL, Chromium with SwiftShader; auth is simulated with synthetic responses, not a live provider)

- `scripts/browser_profile.py` gains `audit_surface` (viewport fit, no sideways overflow, 44px targets, AA text contrast) and `assert_focus_ring`, with the eight reference viewports.
- `scripts/test-profiles-browser.py`: welcome bar, intro and form, then the profile sheet with a 40-character name, at 1440×900, 1280×768, 834×1112, 768×1024, 390×844, 844×390, 800×360 and 320×568 in day and night; focus rings, maxlength, a single current row, chip inside its row, no delete control, field visible with a 336px keyboard inset. The audit caught the 55px sideways overflow of the first implementation at 320px and fails on injected overflow, 30px targets and low-contrast labels.
- `scripts/test-auth-browser.py`: the account at the same 16 combinations in signed-out, offline, code-sent, error and signed-in states; held OTP request (busy, all actions disabled, spinner without animation under reduced motion), rejected code (error tone, invalid field), Change email cancellation, sign-out.
- Local results and logs: /tmp/p7/logs (summary.txt). `scripts/test-account-ownership.sh` and `scripts/test-local-auth.py` need Docker, which the container lacks; they run in hosted CI. Before/after captures (96 each) are private in /mnt/project-files/reviews/phase7/{before,after} and stay out of Git.

Remaining: maintainer review; live Google, SMTP, App Links and Keystore verification per AUTH-PILOT.md; physical Android check of the welcome and profile sheet with the on-screen keyboard; DESIGN.md moves Phase 7 to Current only when the PR merges.
