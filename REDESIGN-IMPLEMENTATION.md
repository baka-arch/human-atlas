# Premium redesign implementation handoff

Handoff for Codex (or any agent) implementing the Human Atlas premium redesign in independently testable phases. Read [AGENTS.md](AGENTS.md), the `human-atlas-efficient` and `human-atlas-design` skills, [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md), [UI-UX-AUDIT.md](UI-UX-AUDIT.md) and [DESIGN-CONCEPTS.md](DESIGN-CONCEPTS.md) first.

## Approval status (check DESIGN.md before starting any phase)

| Item | Status on 2026-12-05 |
|---|---|
| Direction | Maintainer's planning decision (refined 2026-12-05): Direction A "Clinical Precision" structure with Direction B's refined surfaces, rounded controls and spatial labels, and Direction C's study structure, all in one clinical teal (DESIGN.md P-6 to P-6l) |
| Final visual design | **Approved by Atul (maintainer) 2026-12-05 as "Clinical Immersion"**: `docs/design/redesign-2026-12/concepts/final-hybrid.html` (34 frames) and the review gallery section "Final hybrid" (DESIGN.md P-6, P-6a to P-6l). `hybrid-final.html` is superseded |
| Typeface | Decided: bundle Inter locally. Verification below |
| Phase 0 defect fixes | Approved as four separate narrow PRs, being prepared by Claude (see Phase 0) |
| Phases 1 to 8 | **Ready for Codex**, in order, one PR each. Start Phase 1 once the Phase 0 PRs have merged into integration (they touch the same CSS). The maintainer still approves and merges every PR; no deploys |

Never merge into `main`, deploy, touch `feat/native-android-app`, change `RELEASE-AUTHORIZATION.json`, or weaken a provenance or release validator. Each phase is its own branch from the latest `docs/human-atlas-technical-audit` and its own PR.

## Maintainer's implementation requirements (2026-12-05)

These come with the visual approval and are acceptance criteria for every phase that touches them.

| Requirement | How to meet and test it |
|---|---|
| Labels and controls must not obscure important anatomy | Model safe frame (P-6h) for panels, toolbar and sheet. Callouts sit on the free side of the selected structure, never over its projected bounds or over another panel, and hide while orbiting. Test: bounding-box assertions in the mobile and rendering suites at the four sizes; selected structure's projected centre stays inside the safe frame at every detent |
| Preserve manual camera control, avoid unnecessary camera jumps | Panel open, collapse and sheet detent changes shift the projection centre (`camera.setViewOffset` or equivalent) and never move or re-target the camera. The camera moves only on Reset, a view preset, Isolate, a search result, or a selection the user starts from outside the canvas (search, lists). Tapping a structure in the canvas never moves the camera. Test: record camera position and target after a manual orbit, then open and close every panel and detent; position and target unchanged |
| Accessible tooltips, focus states and touch targets | Every icon-only control has an `aria-label` and a visible tooltip on hover and keyboard focus (Base UI Tooltip, delay about 500ms, not the only source of meaning). Visible `:focus-visible` ring on every control in both themes. 44px targets on coarse pointers (Phase 0b rules stay). Test: accessibility suite plus a keyboard-only walk through each new surface recorded in the PR |
| Keep all features, citations, medical notices, auth, offline and release safeguards | PRODUCT.md feature list, every citation and source link, historical and medical notices, BodyParts3D credit (also in full screen), pilot auth gate, offline shell and model cache, `RELEASE-AUTHORIZATION.json` and all provenance validators unchanged. Test: full suite list below on every phase; data files diff to zero |
| No unnecessary runtime dependencies | Use React, Base UI, shadcn components in `components/ui`, lucide icons, CSS. Any new package (including Capacitor plugins) needs separate written approval before the PR |

## Visual references

All frames are in `docs/design/redesign-2026-12/concepts/final-hybrid.html` (open it with the assets from the review gallery, or view the rendered frames there). Frame ids:

| Phase | Frames |
|---|---|
| 1 Foundations | All frames, day and night (tokens, radii, shadows, type) |
| 2 Shell and navigation | `f-desktop-explore-*`, `f-tablet-selected-*`, `f-phone-explore-*`, `f-land-selected-*` |
| 3 Explorer and inspector | `f-desktop-selected-*`, `f-desktop-clinical-*` (rail, original colours), `f-desktop-fullscreen-*`, `f-tablet-selected-*`, `f-phone-selected-*` (92px sheet), `f-land-fullscreen-*`, `f-spec-desktop`, `f-spec-phone` |
| 4 Clinical details | `f-desktop-clinical-*`, `f-tablet-clinical-*`, `f-phone-clinical-*`, `f-land-clinical-*` |
| 5 Study | `f-desktop-study-*`, `f-tablet-study-*`, `f-phone-study-*`, `f-land-study-*` |
| 6 Anchored callout | `f-desktop-selected-*`, `f-desktop-fullscreen-*`, `f-phone-selected-*`, `f-land-selected-*` |

Mockup values are guides, not pixel specs: use the token scale. Study figures in the mockups are sample data; production shows only stored profile data and plain empty states.

## Physical Android observations to resolve (2026-12-05)

Atul tested the integration APK on a physical phone (details, cause analysis and evidence hashes in [UI-UX-AUDIT.md](UI-UX-AUDIT.md), "Physical Android observations"; screenshots are private evidence outside Git). Each phase that touches an item must state it in its PR. **No PR may claim a physical-device fix: the maintainer confirms it by testing an updated APK, recorded in ANDROID-VALIDATION.md.**

| # | Observation | Resolved in | Acceptance |
|---|---|---|---|
| A1 | Dark-mode structure title and clinical tabs nearly unreadable | Phase 0a (PR #25), then Phase 1 tokens | Night contrast scan 0 AA failures; device screenshot of a selected structure and both detail tabs in night theme |
| A2 | Detail sheet covers the selected structure | Phase 3 (P-6h safe frame, P-6k 92px collapsed sheet) | Selected structure's projected bounds inside the safe frame at every detent, portrait and landscape |
| A3 | Detail sheet overlaps the explode toolbar | Phase 3 | While a sheet is open, the toolbar is docked on the sheet edge or hidden; bounding boxes never intersect |
| A4 | Landscape: tiny model, oversized controls | Phase 2 (rail) and Phase 3 (framing from the measured safe frame instead of fixed `reservedHeight`; treat short landscape, height up to 600px, as touch layout whatever the width) | At 800×360 the body fills at least 80% of the safe frame height in Assembled; controls use the landscape sizes |
| A5 | Tall header, grey system bars, black cutout band in landscape | Phase 2 (52px app bar) and Phase 8 (edge-to-edge: `SystemBars` CSS insets with `env(safe-area-inset-*)`, theme-coloured bars, cutout handling; coordinate with the Android owner because it changes native configuration) | Header at most 52px plus the status inset; bars match the theme in both themes and orientations; no black band |
| A6 | Low-resolution model, worse in landscape | Separate rendering-resolution PR after on-device measurement (see below) | Device numbers before and after: DPR, CSS size, drawing buffer, quality level, frame median; no rise in sustained frame time or idle GPU work |

### Rendering resolution (separate, measured)

Do not raise quality levels blindly. First measure on the phone (audit section lists what to collect). Then, in its own PR:
1. Floor the pixel ratio at 1.0 when `devicePixelRatio` is at least 1, for every level (Low currently renders at 0.75), saving cost by other means.
2. Dynamic resolution: adaptive level while interacting, one settled redraw at a higher ratio about 150ms after interaction stops (rendering is already on demand, so idle cost stays near zero).
3. Keep the `AdaptiveQuality` thresholds, the manual Low, Balanced and Ultra preference, and the GPU texture and viewport caps.
Acceptance: rendering and mobile suites pass; `atlasRendering()` reports the new ratio; software-WebGL frame medians not worse; physical-device numbers recorded by the maintainer.

## Rules for every phase

- Preserve every feature listed in PRODUCT.md, all citations, notices, provenance badges and attribution, keyboard search on `/`, tap-versus-drag picking, local profiles, the pilot auth gate, offline operation and Android lifecycle and back handling.
- No new runtime dependencies, remote fonts or CDNs. Base UI and shadcn components in `components/ui`, lucide icons.
- The 3D viewport stays primary: no panel covers the selected structure by default; no glass blur, decorative motion, card grids or marketing headings; the only gradient is the soft stage wash of P-6g.
- Motion (P-6f, gallery notes): CSS `transform` and `opacity` only, 150 to 250 ms (panels and sheet detents 160 to 240 ms ease-out, callout fade 120 ms after selection, sheet follows the finger and snaps by velocity), interruptible, none on the idle canvas, removed under `prefers-reduced-motion`.
- Touch targets 44px minimum on `(pointer:coarse)`; hover styles inside `@media (hover:hover)`.
- After any edit to repository text (Markdown, HTML), rebuild and compare `dist/` hashes: Tailwind 4 scans repository text and can turn ordinary words into utilities (see `docs/design/redesign-2026-12/README.md`).
- `scripts/validate-content-sources.mjs` rejects any tracked image without a documented origin. Do not commit screenshots; attach them to the PR or the review gallery.
- Evidence per PR: screenshots at 1440×900, 834×1112, 390×844 and 844×390 in day and night; the suites below; the exact commands and results. Keep software-WebGL, emulator and physical-device evidence separate.

Suites by area (from AGENTS.md): `npm run check`; `node scripts/validate-atlas.mjs`, `validate-interactions.mjs`, `validate-clinical-navigation.mjs`; `npm run build`; `python scripts/test-offline-browser.py`; `test-clinical-browser.py`, `test-accessibility-browser.py`, `test-mobile-browser.py`, `test-rendering-browser.py`, `test-dissection-browser.py`, `test-study-browser.py`, `test-profiles-browser.py`, `test-native-browser.py` against a served `dist`; `node scripts/validate-provenance.mjs --release`, `test-release-gates.mjs`, `validate-content-sources.mjs`, `validate-learning.mjs`, `validate-graphics.mjs`, `validate-native-assets.mjs` after `npm run android:sync`. In cloud containers set `CHROMIUM_PATH=/opt/pw-browsers/chromium`.

## Inter typeface: verified source, licence and cache impact

| Question | Finding |
|---|---|
| Exact source | Upstream release `rsms/inter` v4.1 on GitHub, asset `Inter-4.1.zip` (33,707,794 bytes, sha256 `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`), file `web/InterVariable.woff2` (352,240 bytes, sha256 `693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3`). Downloaded and hashed 2026-12-05 |
| Licence | SIL Open Font License 1.1, `LICENSE.txt` in the archive: "Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)". The file declares no Reserved Font Name |
| Commercial redistribution | Allowed: OFL permits bundling and embedding with software, including software that is sold. The font may not be sold by itself |
| Requirements | Ship the copyright notice and the full OFL text with the font (for example `public/fonts/Inter-LICENSE.txt`, also copied into the Android payload) and list it in `public/ATTRIBUTION.md`. A subset is a Modified Version and stays under OFL 1.1. With no Reserved Font Name, the subset may keep the family name Inter |
| Provenance | Add a "Typeface" row to CONTENT-PROVENANCE.md (source URL, version, hashes of the original and the subset, subsetting command, licence, redistribution basis). Keep the original archive out of Git |
| Cache impact | Full `InterVariable.woff2`: 352,240 bytes. Latin subset made with fontTools `pyftsubset` (unicodes `U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD`; features `kern,liga,calt,tnum,cv11,ss01,case,ccmp,locl,mark,mkmk`; `--flavor=woff2`): **68,508 bytes**, all weights 100 to 900 in one file. No italic file is needed (the app renders two `<em>` elements, which can use synthetic or upright style) |
| Coverage | App text uses Latin-1 plus en and em dashes, bullet, ellipsis, curly quotes and Œ/œ, all inside the subset. Three symbols (■ ⚑ ☆) fall back to the platform font through `unicode-range` |
| Rejected alternative | `@fontsource-variable/inter` 5.3.0 on npm (OFL-1.1) would add a dependency and a different build of the font; use the upstream release |

Implementation notes for Phase 1b: commit only the subset and its licence; declare `@font-face{font-family:Inter;src:url(/fonts/InterVariable-latin.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:…}`; preload it from `web/index.html`; confirm `build/offline.ts` puts it in the shell cache and `scripts/validate-native-assets.mjs` and `package-native.mjs` carry it into Android; measure first-load and cache size before and after; keep the current fallback stack after Inter.

## Phases

Each phase lists scope, the files most likely touched, acceptance criteria and checks. A phase must leave the app shippable on its own.

### Phase 0 · Accessibility defects inside the Current design (approved; Claude)

Four PRs, each from integration, each narrowly scoped. No layout or visual-language change.

| PR | Scope | Acceptance |
|---|---|---|
| 0a Night-theme contrast and tokens | Make the night token block apply (`html.night` instead of `html.night :root`) and correct remaining night colours | Contrast scan in night theme: structure title, member list, tabs, explode value, presets, secondary buttons and learning panel at AA; day theme unchanged |
| 0b Touch targets | 44px minimum for interactive elements on `(pointer:coarse)`: detail tabs, study card button, source and credits link, ambient sound button, presets, switches, dissection | Target scan on phone and tablet emulation reports none under 44px except inline text links; desktop with fine pointer unchanged |
| 0c Theme-color sync | Update `<meta name="theme-color">` when the night theme toggles and on startup | Meta matches `#f3f4f4` in day and `#151a21` in night; persists across reload |
| 0d Touch hover and accessibility | Wrap hover rules in `(hover:hover)`, add tap-highlight reset, prevent long-press text selection on controls | No sticky hover after tap in emulated touch; keyboard focus visible; accessibility suite passes |

### Phase 1 · Foundations (approved, Codex)

Owner: Codex. Each phase below is approved for implementation; still one PR per phase, never merged or deployed without the maintainer.

- 1a Tokens: replace the three stacked generations in `app/globals.css` with one token layer from DESIGN.md P-6a, P-6b (colour roles for day and night, five type sizes, 4px spacing, radii 4/6/8 to 12). Map shadcn variables to the same roles. Add the P-6g surface tokens (floating panel radius 16px, pill radius, two-layer shadow per theme, stage radial wash). No layout change. Acceptance: contrast scan passes in both themes; every existing browser suite passes; CSS size reported before and after.
- 1b Inter: as above. Acceptance: font loads offline on a fresh profile after the first visit; Android payload includes font and licence; provenance validators pass.

#### Phase 1 review evidence

The branch uses the approved semantic roles in `app/globals.css` and maps shadcn variables to them. The five type sizes range from 12px labels to 24px display text. Touch text inputs remain 16px to avoid focus zoom. Existing navigation, positioning and breakpoints carry forward. Browser chrome and the stage clear color read the matching CSS roles.

| Measured production artifact | Phase 0 integration `4d667e9` | Phase 1 |
|---|---:|---:|
| CSS, raw | 233,836 B | 238,031 B |
| CSS, gzip | 37,806 B | 37,110 B |
| CSS, Brotli | 31,113 B | 30,510 B |
| Installed shell payload, raw | 2,646,807 B (10 entries) | 2,724,415 B (12 entries) |
| Inter WOFF2 / full OFL notice | 0 B | 68,504 B / 4,380 B |

CSS compression uses Node zlib defaults. Shell totals sum the files named by the service-worker manifest and exclude browser storage overhead and the optional anatomy download. The same geometry release remains in use. The 68,504-byte subset is 4 bytes smaller than the planning experiment. The actual tool versions and checksums are recorded in [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md).

Private review screenshots cover 1440×900 desktop, 834×1112 tablet, 390×844 portrait and 844×390 short landscape in both themes. They are kept outside Git with the review artifacts. Chromium used software WebGL. Android validation checks the compiled debug archive, and physical-device rendering is a separate check.

### Phase 2 · Shell and navigation (approved, Codex)

Desktop and tablet top bar (mark, Explore, Clinical, Materia medica, Study, search with `/`, ambient sound, offline status, theme, profile). Tooltips on every icon-only control. Phone app bar and four-tab bottom bar. Short landscape 72px labelled rail. Files: `app/page.tsx`, `app/globals.css`, possibly a new `app/shell.tsx`. Acceptance: every current panel is reachable within one tap or click; keyboard path and focus order documented; Android back closes sheet, then panel, then returns to Explore, then exits (extend `app/native-events.ts` without changing its lifecycle ownership); clinical, accessibility, native and mobile suites pass.

### Phase 3 · Explorer and inspector (approved, Codex)

Desktop: collapsible 264px systems sidebar and 384px docked inspector. Tablet and phone: inspector as a sheet with peek, half and full detents (CSS and pointer events, no library; follow Emil `gestures`). Desktop panels float (P-6g) and collapse to a 56px rail. The model stays inside the safe frame (P-6h: the stage minus panels, toolbar and sheet) by shifting the projection centre with a view offset whenever panels or detents change, extending the existing `inspectorOpen` framing in `app/scene.tsx`; the camera itself moves only on the explicit actions listed under the maintainer's requirements. Phone collapsed sheet is one 92px row (P-6k). Isolation shown as a removable chip with the Selection tint / Original colours switch (P-6i): pass a uniform for the tint factor in the existing selection shader (currently `partSelected * 0.75`), zero for original colours; no geometry, id or mapping change. Full-screen mode (P-6j) uses the Fullscreen API on web and immersive system bars on Android, keeps the credit visible and exits with Esc or back. Toolbar order: views, rotate, labels, dissection, explode, reset, full screen. Acceptance: selected structure visible at every detent and breakpoint, and no toolbar or panel pixel inside the safe frame (assert with bounding boxes in the mobile and rendering suites); original-colours switch changes only the tint uniform (pixel test on an isolated structure, geometry hash unchanged); full screen keeps the attribution link reachable; rendering, dissection and mobile suites pass; frame timing measured on a named phone before and after.

### Phase 4 · Clinical details and materia medica (approved, Codex)

Clinical & Materia Medica tab, disease index, remedy index and compare, repertory in the new system. Historical notice, year badge, quiz mode, favourites and every citation unchanged in content. Acceptance: clinical suite and provenance validators pass; no content text changed (diff the data files: zero changes).

### Phase 5 · Study overview and learning (approved, Codex)

Study section (P-6l): resume the saved session, then Study cards, Practice, Examination and Revision, then recent results, most-missed structures (`missed()` in `app/learning-model.ts`) and saved counts (bookmarks, favourite cards, clinical exam favourites), built only from existing profile-scoped data. No streaks, goals or time-studied figures. Restyle cards, spotter and exam with shadcn components; plain-language empty states. Acceptance: study and profile suites pass; exam drafts persist; profile isolation unchanged; no new stored data.

### Phase 6 · Anchored callout (approved, Codex)

Selected-structure callout with a leader line, built on the existing single-label `app/viewport-label.ts`. Hidden while orbiting, restored on release; never covers the inspector, another panel or the selected structure's projected bounds (place it on the free side). B-style label surface (10px radius, soft shadow) and a halo on the anchor dot; the Labels tool may show more labels in the same style. Acceptance: label coordinates match picking in the dissection suite; no extra draw calls per frame; reduced motion respected.

### Phase 7 · Onboarding, profiles and pilot account (approved, Codex)

Welcome, local profile manager and pilot account section (DESIGN.md P-5) in the new system. Acceptance: profile, auth and storage browser suites pass; no change to auth flows or storage keys. `concepts/final-hybrid.html` has no welcome, profile or account frames, so this phase applies the approved tokens, surfaces (P-6g), pill controls and type scale to the existing welcome, profile and account structure.

### Phase 8 · Native polish (approved, Codex)

Predictive back, status bar colour on Android, sheet gesture tuning. A Capacitor status bar or haptics plugin is a new dependency and needs separate approval. Acceptance: physical Android device evidence recorded separately in ANDROID-VALIDATION.md. Implemented by Claude on `design/clinical-immersion-phase8` (2026-12-07, no new dependency); simulated results, A1 to A6 review and the device checklist are in ANDROID-VALIDATION.md, "Clinical Immersion Phase 8". Device evidence pending.

## Hand-back checklist per phase

1. Branch from current integration, update HANDOFF.md at the start and end.
2. Screenshots at four sizes in both themes attached to the PR.
3. Suites for the touched area, with exact commands and results.
4. `dist/` hash comparison for documentation-only edits; provenance and release gates for everything.
5. Move the delivered DESIGN.md Proposed rows to Current only when the PR merges, with date, approver and PR.
