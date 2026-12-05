# Human Atlas UI/UX audit

Visual and interaction audit for the premium redesign milestone. Evidence comes from the production build of integration commit `5e17090` (PR #23 merge, 2026-12-04), served locally and captured with headless Chromium using software WebGL (SwiftShader). Nothing here is physical-device evidence. Proposed fixes are in [DESIGN-CONCEPTS.md](DESIGN-CONCEPTS.md) and under Proposed in [DESIGN.md](DESIGN.md); none are approved.

## Method

- Build: `npm ci && npm run build` on `5e17090`, `dist/` served with `python3 -m http.server` on loopback so the service worker can register.
- Viewports: desktop 1440×900, tablet 834×1112 (touch), phone portrait 390×844 (touch), phone landscape 844×390 (touch). Device scale factor 1.
- Path per viewport: fresh profile → welcome → continue as guest → viewer → layers → search "heart" → detail (Anatomy, then Clinical & Materia Medica) → disease index → repertory → remedy index → favorites → labels and dissection → Study & Spotter (cards, spotter) → local profiles → night theme → night detail. 63 screenshots; 17 representative ones are committed in [docs/design/redesign-2026-12/audit](docs/design/redesign-2026-12/audit).
- Automated scans in the page: WCAG contrast of every visible text node against its composited background, and size of every visible interactive element (buttons, tabs, switches, inputs, links, options).
- Code review of `app/globals.css`, `app/page.tsx`, `app/learning.tsx`, `web/index.html`, `app/night-theme.ts`, `app/native-events.ts`.
- Design skills used, within the documented restrictions: Impeccable critique and rubric (instructions only, no engine), UI/UX Pro Max read-only search (no `--persist`), Web Design Guidelines bundled rules, Emil `mobile-native`, Sakuga VFX `HUMAN-ATLAS-NOTES.md` only. UI/UX Pro Max recommended neumorphism and claymorphism for "healthcare" and "education"; those conflict with PRODUCT.md and were rejected.

## Integration status checked

- All PRs #1 to #23 are merged into `docs/human-atlas-technical-audit` (GitHub API, 2026-12-05). `main` (last commit 2026-10-18) is an ancestor of integration.
- Stale documentation: HANDOFF.md still lists PR #17 as "Review PR #17" and PR #23 as awaiting review; both are merged (#17 at 21:43 UTC, #23 at 22:12 UTC on 2026-12-04). ROADMAP.md "Next five improvements" predates phases 7 to 9 and the content clearance PRs #18 to #22. DESIGN.md says Current "has not been re-measured in a browser"; this audit is that measurement.

## Summary

The product is functionally rich and already restrained in colour. What keeps it from feeling premium is not missing features but **inconsistency and layering**: three generations of CSS stacked with `!important`, a night theme whose shared tokens never apply, panels that cover the model on touch devices, and learning screens that were never brought into the visual system. The 3D model is good-looking; the chrome around it competes with it, especially on phones.

| Severity | Count | Theme |
|---|---|---|
| P0 (blocks use) | 2 | Night theme hides text; panels cover the selected structure on phones and tablets |
| P1 (major) | 6 | Learning UI unstyled, landscape navigation unlabeled, type scale sprawl, layered CSS, touch targets, status bar |
| P2 (minor) | 7 | Header overlap, search popover overflow, preset row clipping, sticky hover, motion, empty states, identity copy |
| P3 (polish) | 4 | Dock density, remedy badges, profile sheet, credits |

## Findings

### P0-1 Night theme makes key text invisible

Evidence: [desktop-16-night-detail](docs/design/redesign-2026-12/audit/desktop-16-night-detail.webp), [phone-16-night-detail](docs/design/redesign-2026-12/audit/phone-16-night-detail.webp). Contrast scan with "heart" selected at 1440×900, night theme:

| Element | Measured contrast | Required |
|---|---|---|
| Structure title ("heart", 25px) | 1.01:1 | 3:1 |
| Included-structure list items (12px) | 1.01:1 | 4.5:1 |
| "Study card" and "Close" buttons | 1.01:1 | 4.5:1 |
| Inactive tab "Clinical & Materia Medica" | 1.26:1 | 4.5:1 |
| Explode value "0 %" | 1.13:1 | 4.5:1 |
| Preset segments (Study & Spotter, All, Skeleton, Organs) | 2.16:1 | 4.5:1 |
| "Hide all" | 2.08:1 | 4.5:1 |

Cause in code: the shared token block is written `html.night :root{…}` (`app/globals.css:216`). `:root` is `html` itself, so that selector cannot match and every shadcn token (`--background`, `--foreground`, `--card`, `--muted`…) stays at its day value. Night appearance comes only from about 80 per-class overrides, and anything not covered (titles, member list, secondary buttons, the output chip, the learning panel which uses `var(--background)`) keeps dark-on-dark or light-on-light colours. This confirms DESIGN.md P-2. It is a bug inside the Current system and can be fixed without the redesign.

### P0-2 Panels cover the selected structure on touch layouts

Evidence: [phone-05-detail](docs/design/redesign-2026-12/audit/phone-05-detail.webp), [tablet-05-detail](docs/design/redesign-2026-12/audit/tablet-05-detail.webp), [landscape-05-detail](docs/design/redesign-2026-12/audit/landscape-05-detail.webp), [landscape-08-repertory](docs/design/redesign-2026-12/audit/landscape-08-repertory.webp).

- Phone portrait: selecting Heart opens a sheet 400px tall over the chest; the heart is entirely behind it and only the head is visible. The camera does not refit to the space above the sheet.
- Tablet portrait (834px): the detail sheet floats over the torso of the full figure, while 40% of the screen below the model is empty.
- Phone landscape: the repertory, remedy and disease panels span the full width and cover the whole model and the dock.

This contradicts PRODUCT.md principle 1 and the design skill rule "never covers the selected structure by default".

### P1-1 Learning, study and exam screens are outside the design system

Evidence: [desktop-12-study](docs/design/redesign-2026-12/audit/desktop-12-study.webp), [phone-12-study](docs/design/redesign-2026-12/audit/phone-12-study.webp). The Anatomy learning panel uses native `select` and plain buttons with 4px radius (`.learning-panel` rules), no headings hierarchy, raw catalogue text ("Model location (metres): X -0.036 to 0.079…") as primary content, and actions as unstyled text buttons ("Isolate and highlight", "Favorite card", "Revision bookmark"). There is no study dashboard: progress, due revision, exam history and favorites are spread across the layers panel, a tools-menu panel and a tab inside learning. On phones the panel overlays the model and pushes it to the top 25% of the screen.

### P1-2 Phone landscape navigation is ten unlabeled icons

Evidence: [landscape-02-viewer](docs/design/redesign-2026-12/audit/landscape-02-viewer.webp). Profile, offline, diseases, repertory, remedies, favorites, search, platform, theme and about sit as a row of ten 44px icon buttons with no labels. Several icons are ambiguous (Sparkles for repertory, a link-like Pill for remedies, CircleOff for platform). They have accessible names, but sighted users must guess.

### P1-3 Type scale sprawl

`app/globals.css` uses 22 distinct font sizes (8, 9, 9.5, 10, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 18, 20, 22, 23, 25, 28, 32px and more), with 33 rules at 10px and 8 at 9px. `.structure-title` alone is declared 8 times with `!important` at 18 to 28px. Contrast scan, day theme, desktop: 32 text nodes below AA, mostly 10 to 11px grey counts, captions ("Assembled", "Every piece", "Source & credits") and the gesture hint. Body copy at 14px/1.7 is good; the problem is the many tiny secondary sizes.

### P1-4 Layered CSS with heavy overrides

The stylesheet is 62 KB in three generations ("original", "Modern studio surfaces", touch and mobile patches) with 25 `!important` declarations, 40 media queries, 10 distinct border radii (3 to 16px plus pills), and comments that contradict each other ("Mobile: the tool row is now a single menu button" after "Phones: tool row sits below the title"). This is the root of most visual inconsistency and the reason small fixes regress other breakpoints. Confirms DESIGN.md P-1.

### P1-5 Touch targets

Scan on phone portrait (day, Heart selected): 7 interactive elements below 44px, including the detail tabs (161×28), "Study card" (328×32), "Source & credits" (102×24), the ambient sound button (40×40) and an inline source link (14px tall). Tablet and desktop share the desktop controls: preset segments 25 to 94×30, system switches 32×18 and the dissection button 88×32. Tablets are touch devices, so desktop sizing is not enough there.

### P1-6 System bars and native feel

- `web/index.html` sets a fixed `theme-color` of `#f3f4f4`; `app/night-theme.ts` does not update it, so the browser and Android status bar stay light in night mode.
- 22 `:hover` rules without a `(hover:hover)` guard, so hover states can stick after a tap on Android WebView (Emil mobile-native symptom 1).
- No `-webkit-tap-highlight-color` reset and no `user-select` control on buttons (symptoms 2 and 8). Physical-device confirmation is needed.
- Good: `viewport-fit=cover`, 28 safe-area rules, `100dvh`, 16px search input on phones, Capacitor back-button handling in `app/native-events.ts`.

### P2 findings

1. Header collision: with a long offline status ("Offline storage unavailable. Reopen online to retry.") the top action row overlaps the "Human Atlas" title at 1440px (first capture run, service worker blocked). The header and actions are absolutely positioned independently (`.identity`, `.top-actions`).
2. Search results popover is wider than its panel and overflows its right edge (desktop and tablet search captures, kept outside Git).
3. Layer preset row clips "Organs" past the panel edge at 1440px; the systems list is cut mid-row ("Urinary") with no scroll affordance.
4. Sticky hover on touch (see P1-6).
5. Motion: only colour transitions exist; panels and sheets appear without any transition, so state changes feel abrupt rather than calm. Reduced-motion handling is a single global rule, which is correct.
6. Empty states are text-only and inconsistent (Favorites explains how to add items; Spotter shows "16 resident, visible pilot concepts…" engineering language).
7. Identity block takes 100 to 120px on phones and repeats product copy ("BHMS CLINICAL STUDY COMPANION", "Pathology & Materia Medica for the Homeopathy student", "2,234 modeled pieces · BodyParts3D") on every screen.

### P3 findings

1. Bottom dock combines Systems, explode slider, Reset and sound in one card; on phones it takes 140px permanently.
2. Remedy index uses purple "Allen's" badges, the only purple in the product.
3. Local profiles sheet blurs the whole viewer; its form is functional but unbranded. The pilot account section is unstyled (DESIGN.md P-5).
4. "Source & credits" and the gesture hint are 10 to 11px grey at 3.6:1 contrast; attribution must stay visible, so it needs AA contrast, not less prominence.

## Area by area

| Area | Works | Problems |
|---|---|---|
| Anatomy viewport | Model fills the screen, orbit/zoom/tap are clear, platform toggle | Model is small on tablet portrait; panels cover it on phones (P0-2) |
| System selection | Per-system switches with counts and colour dots, presets | Desktop-sized controls on touch, preset clipping, list cut without affordance |
| Anatomical details | Cited explanation, source link, notices, member list, isolate | Night invisibility (P0-1), 8-way title overrides, catalogue jargon in study card |
| Search and clinical exploration | Keyboard `/` shortcut, pieces count per result, clinical tab with year badge and quiz mode | Popover overflow, clinical tab not reachable from search results directly |
| Materia medica, repertory, remedies | Historical notice always visible, compare mode, multi-symptom builder | Purple badge, full-width panels in landscape, dense rows |
| Study dashboard, quizzes, exams | Cards, spotter, progress tabs exist and work | No dashboard; unstyled form controls; engineering copy (P1-1) |
| Favorites and revision | Profile-scoped, quick to open | Split between favorites panel and learning bookmarks |
| Onboarding, profiles, auth | Clear local-only explanation, guest path, night toggle on welcome | Welcome is a generic split hero; profile sheet unbranded; account section unstyled |
| Day and night themes | Day is calm and coherent | Night tokens never apply (P0-1); status bar stays light |
| Typography, spacing, icons | One family stack, lucide icons, tabular numbers | 22 sizes, 10 radii, ambiguous icons |
| Accessibility | Named controls, focus ring, reduced motion, status regions | Contrast failures, small targets, unlabeled icon rows |
| Native feel | Safe areas, dvh, back button, no zoom on input | Static theme-color, sticky hover, no tap-highlight reset |

## What must be preserved

Every feature in PRODUCT.md, all citations, notices, provenance badges and attribution (BodyParts3D CC BY 4.0, upstream MIT), keyboard search, tap-versus-drag picking, offline operation without remote fonts or CDNs, Android lifecycle and back handling, local profiles and the pilot auth gate, and the content provenance and release authorization gates.

## Limits of this audit

Software WebGL in headless Chromium, emulated touch and viewports. No physical Android or iOS device, no screen reader, no text-zoom pass, no frame timing. Contrast values are computed from CSS colours over composited backgrounds and do not account for text over the 3D canvas. Re-run on a device before claiming native-feel fixes.
