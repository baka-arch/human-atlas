# Human Atlas design concepts

Three directions for the premium UI/UX redesign milestone, a recommendation and a phased implementation proposal. **Nothing here is approved.** Implementation waits for the maintainer's visual approval, recorded in [DESIGN.md](DESIGN.md). The problems these directions answer are documented with screenshots in [UI-UX-AUDIT.md](UI-UX-AUDIT.md).

## How the mockups were made

- Static HTML prototypes in [docs/design/redesign-2026-12/concepts](docs/design/redesign-2026-12/concepts) (one file per direction, 7 frames each), rendered to images in [renders/](docs/design/redesign-2026-12/concepts/renders) at 2× with Chromium. They are not imported by the app and the production build is unchanged (see the PR's build identity check).
- The anatomy in every frame is the app's own BodyParts3D model (CC BY 4.0), rendered by the current production build with software WebGL and cut out from the night background. Nothing was redrawn. The brand mark is the existing `public/favicon.svg`. Icons are lucide paths, the set the app already uses (ISC).
- All text is real app content: system names and counts, the Heart explanation and its SEER source, FMA7088 and 83 pieces, the historical notice, pathology names, and Boericke 1927 keynotes for Crataegus Oxyacantha with page numbers. Learner progress in the study frames is **illustrative sample data** and is labelled as such in each frame.
- Mockups use Inter, which is installed in the cloud rendering environment. The app currently ships no font file, so Android shows Roboto. Typography choices depend on decision P-3 below.
- Each direction was checked for AA contrast of its text and accent pairs (script in the PR description): every body, secondary and accent pair is at least 4.5:1 in both themes.

## Shared requirements (all directions)

- The model is the largest element on every explore screen and no panel covers the selected structure by default. On phones the selection sheet has detents (peek, half, full) and the camera refits to the space above it.
- One navigation model per form factor: desktop top-level sections, phone bottom tab bar, short landscape side rail. Search stays on `/` and is one tap away on touch.
- Citations, source links, historical notices, provenance badges and BodyParts3D and upstream attribution stay visible at AA contrast. Content text is not rewritten.
- Touch targets 44px minimum on coarse pointers (48dp preferred on Android); no hover-only affordances; `(hover:hover)` guards; reduced motion honoured.
- No new runtime dependencies, remote fonts or CDNs. Motion uses CSS `transform` and `opacity` only, never animates the canvas idle state, and lasts 150 to 250 ms.
- No invented features. Every screen maps to an existing capability (see "Feature mapping").

---

## Direction A · Clinical Precision

Professional, minimal and medically credible. A quiet instrument: flush docked panels with hairline dividers, almost no shadow, one deep clinical teal. It evolves the current slate and teal identity rather than replacing it.

Mockups: [HTML](docs/design/redesign-2026-12/concepts/a-clinical-precision.html) ·
[A1 desktop day](docs/design/redesign-2026-12/concepts/renders/a-desktop-light.webp) ·
[A2 desktop night](docs/design/redesign-2026-12/concepts/renders/a-desktop-dark.webp) ·
[A3 study overview](docs/design/redesign-2026-12/concepts/renders/a-desktop-study.webp) ·
[A4 phone day](docs/design/redesign-2026-12/concepts/renders/a-phone-light.webp) ·
[A5 phone night](docs/design/redesign-2026-12/concepts/renders/a-phone-dark.webp) ·
[A6 phone study](docs/design/redesign-2026-12/concepts/renders/a-phone-study.webp) ·
[A7 phone landscape](docs/design/redesign-2026-12/concepts/renders/a-land-light.webp)

**Palette**

| Role | Day | Night |
|---|---|---|
| App background | `#F6F7F8` | `#0E1317` |
| Viewport stage | `#EFF2F3` | `#11171C` |
| Surface | `#FFFFFF` | `#161D23` |
| Ink | `#14202B` | `#E6EBEF` |
| Secondary text | `#465462` | `#AEB9C3` |
| Tertiary text (minimum) | `#5F6C78` | `#93A0AB` |
| Hairline | `#DDE2E6` | `#28323B` |
| Primary (clinical teal) | `#1E5A66` | `#7CC6CC` |
| Primary tint | `#E5EFF0` | `#173038` |
| Historical notice | `#7A4F0E` on `#FBF3E3` | `#E6C07A` on `#2A2214` |

System colours stay as they are in `app/anatomy.ts`.

**Typography and spacing.** Inter (bundled, see P-3) or system UI. Five sizes only: 12 caption, 13.5 UI, 14 body (line height 1.6), 18 to 22 section and structure titles on phones, 24 structure and page titles on desktop, weights 400/500/600. Tabular numerals everywhere. Sentence case, no tracked all-caps eyebrows. 4px grid (4, 8, 12, 16, 24, 32); radii 4 (chips), 6 (controls), 8 to 12 (containers, sheets).

**Navigation.** Desktop: 56px top bar with the mark, four sections (Explore, Clinical, Materia medica, Study), a persistent search field with the `/` hint, offline status, theme and profile. Phone: compact app bar (mark, search, profile) and a four-item bottom tab bar. Short landscape: 72px labelled side rail, so nothing spans the full width.

**Anatomy explorer.** Systems and tools in a 264px left sidebar (collapsible); model in the centre; inspector docked on the right at 384px only when something is selected; a single centred toolbar for views, explode and reset; attribution at the bottom left. Isolation is shown as a removable chip. On phones: floating layer, rotate and reset buttons on the right edge and a selection sheet at peek height with Isolate, Card and Favourite.

**Study dashboard.** A Study section with Continue, three session modes (cards, spotter practice, timed exam), revision bookmarks as a table, progress by system and exam favourites. All built from data the app already stores per profile.

**Interaction and motion.** Sheets and inspector slide 12px and fade in 180ms ease-out; selection changes are instant; no springs, no decorative motion; reduced motion removes the slide and keeps the fade at 0ms.

| Advantages | Disadvantages | Implementation risks |
|---|---|---|
| Closest to the current identity, so the lowest change risk | The least visually distinctive of the three | Docked panels reduce desktop canvas width by about 650px when both are open; the renderer's inspector offset must be extended to the left sidebar |
| Fixes both P0s directly; easiest AA compliance | Hairline-only surfaces can look flat on low-quality phone screens | Bottom tab bar changes the phone information architecture and the Android back stack (sheet, tab, viewer) |
| Docked layout means no glass, no blur and fewer overdraw costs on mid-range GPUs | Dense desktop sidebar needs care at 1000 to 1100px widths | CSS consolidation (P-1) is a prerequisite and touches every breakpoint |

---

## Direction B · Immersive Anatomy

Anatomy-first, spatial and visually sophisticated. Night is the default theatre: the model sits on a dark stage with a soft lift behind it, and the interface floats as a few opaque islands. Labels attach to the model with leader lines.

Mockups: [HTML](docs/design/redesign-2026-12/concepts/b-immersive-anatomy.html) ·
[B1 desktop night](docs/design/redesign-2026-12/concepts/renders/b-desktop-dark.webp) ·
[B2 desktop day](docs/design/redesign-2026-12/concepts/renders/b-desktop-light.webp) ·
[B3 study overview](docs/design/redesign-2026-12/concepts/renders/b-desktop-study.webp) ·
[B4 phone day](docs/design/redesign-2026-12/concepts/renders/b-phone-light.webp) ·
[B5 phone night](docs/design/redesign-2026-12/concepts/renders/b-phone-dark.webp) ·
[B6 phone spotter](docs/design/redesign-2026-12/concepts/renders/b-phone-study.webp) ·
[B7 phone landscape](docs/design/redesign-2026-12/concepts/renders/b-land-dark.webp)

**Palette**

| Role | Day | Night (default) |
|---|---|---|
| Stage | `#E6E9E8` with `#F2F4F3` lift | `#0B0E11` with `#141A20` lift |
| Surface | `#FFFFFF` | `#151B21` |
| Raised surface | `#F3F5F5` | `#1C232A` |
| Ink | `#12181D` | `#EDF1F3` |
| Secondary text | `#4C5862` | `#AAB5BE` |
| Line | `#D4DADE` | `#28313A` |
| Accent (mint) | `#1F6B63` | `#8AD4C9` |
| Accent tint | `#E1EFEC` | `#18302E` |

The stage lift is the only gradient and stands in for stage lighting; surfaces are opaque, not glass.

**Typography and spacing.** Inter Display for structure names (34px desktop, 26px phone, tight tracking) with Inter text at 15px/1.55. Pill-shaped controls (radius 22) and 14 to 20px panel radii; 8px grid.

**Navigation.** Desktop: floating search pill top centre, labelled vertical tool rail on the left (Explore, Systems, Dissect, Clinical, Remedies, Study), profile and theme top right. Phone: floating search pill, floating four-item dock, system chips above the selection card. Landscape: rail left, card right.

**Anatomy explorer.** Full-bleed model; selection shows a leader-line callout on the structure (reusing the existing single-label `viewport-label.ts`) and a floating focus card that can collapse to the callout; system chips and the explode scrubber share a bottom island.

**Study dashboard.** A study panel slides over the dimmed live model (B3). Spotter questions are full-screen with the model above and large answer rows below (B6).

**Interaction and motion.** Islands fade and lift 8px in 200ms; the callout leader draws in 150ms after the camera settles; the focus card collapses while the user orbits and returns on release. No motion on the idle canvas.

| Advantages | Disadvantages | Implementation risks |
|---|---|---|
| Most premium and memorable; the model dominates every screen | Night-first conflicts with day-time study in bright rooms; day theme is secondary | Floating islands over the canvas recreate the occlusion problem on small phones unless strictly managed |
| Callouts teach spatial relationships in place | Large type and pills reduce information density for clinical and materia medica reading | Callouts depend on per-frame label projection during orbit; must stay within the frame budget measured in MOBILE-PERFORMANCE.md |
| Spotter feels like an exam station | Text-heavy screens (remedies, repertory) fit this style least | Dark stage plus a lift gradient needs device testing for banding and OLED smear |

---

## Direction C · Modern Medical Workspace

A premium productivity tool optimised for learning. A persistent sidebar organises everything as places (Today, Explore 3D, Disease index, Materia medica, Repertory, Study, Library); content panes sit side by side so the model and the text can be read together.

Mockups: [HTML](docs/design/redesign-2026-12/concepts/c-medical-workspace.html) ·
[C1 desktop day](docs/design/redesign-2026-12/concepts/renders/c-desktop-light.webp) ·
[C2 materia medica night](docs/design/redesign-2026-12/concepts/renders/c-desktop-dark.webp) ·
[C3 Today dashboard](docs/design/redesign-2026-12/concepts/renders/c-desktop-study.webp) ·
[C4 phone day](docs/design/redesign-2026-12/concepts/renders/c-phone-light.webp) ·
[C5 phone remedy night](docs/design/redesign-2026-12/concepts/renders/c-phone-dark.webp) ·
[C6 phone Today](docs/design/redesign-2026-12/concepts/renders/c-phone-study.webp) ·
[C7 phone landscape](docs/design/redesign-2026-12/concepts/renders/c-land-light.webp)

**Palette**

| Role | Day | Night |
|---|---|---|
| App background | `#F4F5F7` | `#0F1115` |
| Sidebar | `#FAFAFB` | `#0C0E11` |
| Surface | `#FFFFFF` | `#171A20` |
| Viewport stage | `#EEF0F3` | `#13161B` |
| Ink | `#16191F` | `#E8EAEE` |
| Secondary text | `#4B5361` | `#A9B0BB` |
| Line | `#E2E5EA` | `#272B33` |
| Primary (cobalt) | `#2F5BA8` | `#8EB0F2` |
| Success / attention | `#1F7550` / `#985A0F` | `#6FCF9F` / `#E6C07A` |

**Typography and spacing.** Inter 14px base, 13.5 UI, 12 metadata, 22 page titles, 26 remedy titles; 4px grid; radii 7 (controls), 10 (containers), pill tags.

**Navigation.** Desktop: 240px sidebar with search, places, Study and Library groups, offline status, theme and credits. Phone: five-item tab bar (Today, Explore, Clinical, Study, Library) and app bars with breadcrumbs and back. Landscape: split view.

**Anatomy explorer.** Breadcrumb header with view and tool buttons, viewport pane, inspector pane with three tabs (Anatomy, Clinical & Materia Medica, Study card). Materia medica pages link back to the anatomy with a live preview (C2).

**Study dashboard.** Today is the home screen: Continue, revision queue built from bookmarks ordered by last review, recent timed exams, quick starts and accuracy by system.

**Interaction and motion.** Pane changes cross-fade in 150ms; list selection is instant; sheets on phones use detents as in A.

| Advantages | Disadvantages | Implementation risks |
|---|---|---|
| Best for long study sessions and for the planned accounts, profiles and premium areas | The model loses its primacy on desktop: sidebar plus inspector leave the viewport about half the width | Largest information-architecture change: a home screen and routing between places; history and Android back must map to it |
| Materia medica and repertory read like a reference work | Risks the generic "SaaS dashboard" look the brief asks to avoid | More screens to restyle and test at four breakpoints and two themes |
| Clear place for future features without crowding the viewer | Five tabs on phones push the model one tap further away | Today depends on progress data quality; empty states for new profiles need design |

---

## Comparison

| Criterion | A Clinical Precision | B Immersive Anatomy | C Medical Workspace |
|---|---|---|---|
| Anatomy first | Strong | Strongest | Moderate |
| Calm, credible, not generic | Strong | Strong, more theatrical | Risk of generic SaaS |
| Reading clinical and remedy text | Good | Weakest | Best |
| Study and exam flow | Good | Best for spotter | Best for revision planning |
| Phone portrait occlusion | Solved by sheet detents and refit | Needs strict island rules | Solved by sheet detents |
| Change risk to renderer, lifecycle and tests | Low to medium | Medium to high | High |
| Fit with existing tokens and components | Highest | Medium | Medium |

## Recommendation

**Adopt Direction A, Clinical Precision, as the base system, with two borrowed elements:**

1. C's study structure (Continue, session modes, revision list from bookmarks, progress by system) as the content of A's Study section. It is built only from data the app already keeps per profile.
2. B's anchored callout for the selected structure, implemented later through the existing single-label system, so labels feel spatial without floating panels.

Reasons:

- It answers the two P0 audit findings most directly: one token system that both themes actually apply, and panels that dock or sheet instead of floating over the model.
- It is the smallest step from the current identity (slate, teal, restraint) and from the existing shadcn components, so it can be delivered as incremental, reviewable PRs without a rewrite.
- It keeps the 3D model primary on every form factor while giving clinical and materia medica text a proper reading surface.
- It has the lowest risk to the protected areas: renderer frame budget, offline cache, Capacitor lifecycle and back handling, and the browser regression suites.
- It reads as a medical reference instrument rather than a marketing site or a generic dashboard.

## Phased implementation proposal

Each phase is its own branch and PR, with desktop, phone portrait and short landscape screenshots in both themes, and the suites AGENTS.md names for the touched area (accessibility, mobile, rendering, study, clinical, offline). Phase 0 fixes defects inside the Current system and could proceed as normal PRs; everything from Phase 1 needs the maintainer's approval of a direction first.

| Phase | Scope | Main checks |
|---|---|---|
| 0 · Defects in Current (no redesign) | Fix the `html.night :root` selector so night tokens apply; update `theme-color` with the theme; raise sub-AA text to AA; 44px targets on `(pointer:coarse)`; `(hover:hover)` guards; tap-highlight reset | Contrast scan both themes, accessibility and mobile suites |
| 1 · Foundations | Consolidate `app/globals.css` into one token layer (P-1): colour roles, five type sizes, 4px spacing, three radii; decide P-3 (bundle Inter locally under OFL, or adopt the system stack). No layout changes | CSS size diff, contrast scan, all browser suites, offline cache size |
| 2 · Shell and navigation | Desktop top bar with sections and search; phone app bar and four-tab bar; landscape rail; Android back order (sheet, then panel, then tab, then exit) | Clinical, accessibility and native browser suites; keyboard path; Android back on device |
| 3 · Explorer and inspector | Docked systems sidebar and inspector on desktop; phone selection sheet with peek, half and full detents; camera refit to the free area for selection (isolation already offsets for the inspector) | Rendering, dissection and mobile suites; frame timing on a named phone |
| 4 · Study | Study overview (A3/A6) from existing profile data; restyle cards, spotter and exams with shadcn components; sample-free empty states | Study suite, profile isolation, exam draft persistence |
| 5 · Clinical and materia medica | Disease index, clinical tab, remedy index and compare, repertory in the new system; notices and citations unchanged | Clinical suite, provenance validators |
| 6 · Onboarding, profiles, pilot account | Welcome, profile manager and the pilot account section (P-5) in the new system | Profile and auth regression tests |
| 7 · Native polish | Anchored callout (borrowed from B); sheet gestures following Emil `gestures`; Android status bar colour. Haptics or a status bar plugin would add a Capacitor dependency and need separate approval | Mobile suite, physical Android device |

Out of scope until separately approved: premium subscription screens, account sync UI, iOS-specific layouts, new content.

## Feature mapping

Every element in the mockups maps to an existing capability: systems, presets and counts; labels, dissection and section plane; views, explode, reset, isolate; search with `/`; detail tabs Anatomy and Clinical & Materia Medica with year badge and quiz mode; included structures; study card, bookmarks and favourites; disease index; remedy index and compare; repertory; study cards, spotter practice and timed exams with local progress; local profiles and guest; offline readiness; day and night themes; source and credits. The "Study card" inspector tab in C, the Study overview and the Today screen are new arrangements of existing data, not new features.

## Decisions requested from the maintainer

1. Approve one direction (recommended: A with the two borrowed elements), or ask for revisions.
2. P-3: bundle Inter locally (OFL licence, adds a font file to the offline cache) or adopt the platform font.
3. Whether Phase 0 defect fixes may start immediately as normal PRs before the redesign is approved.
