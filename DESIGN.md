---
name: Human Atlas
description: Calm, precise 3D anatomy study companion. Tokens below describe the CURRENT shipped design only.
colors:
  background: "#f3f4f4"
  foreground: "#20242b"
  card: "#ffffff"
  primary: "#263b48"
  primary-hover: "#3b5261"
  secondary: "#e9ecef"
  muted-foreground: "#4a5562"
  clinical-teal: "#458a85"
  focus-ring: "#538d9a"
  destructive: "#a8574a"
  night-background: "#151a21"
  night-card: "#1d242e"
  night-foreground: "#dfe4ea"
  night-primary: "#8fd3cd"
typography:
  family: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
  title:
    fontSize: "32px"
    fontWeight: 600
    letterSpacing: "-1.3px"
  structure-title:
    fontSize: "25px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontSize: "14px"
    lineHeight: 1.7
  label:
    fontSize: "12px"
  eyebrow:
    fontSize: "10px"
    fontWeight: 600
    letterSpacing: "0.14em"
rounded:
  base: "0.75rem"
  surface: "16px"
  control: "9px"
  chip: "6px"
spacing:
  edge-desktop: "30px"
  edge-phone: "12px"
  touch-target: "44px"
components:
  glass-surface:
    backgroundColor: "#ffffffeb"
    rounded: "{rounded.surface}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    minHeight: "44px"
---

# Human Atlas design system

Shared design record for Claude, Codex and reviewers. Read [PRODUCT.md](PRODUCT.md) first and follow [.agents/skills/human-atlas-design/SKILL.md](.agents/skills/human-atlas-design/SKILL.md).

This file has two parts. **Current** describes what ships on the integration branch and is binding. **Proposed** lists changes awaiting the maintainer's visual approval and is not binding. Frontmatter tokens describe Current only. Source of truth for values is `app/globals.css`; if this file and the code disagree, the code wins and this file gets corrected.

Current was recorded from `app/globals.css`, `components/ui` and `web/index.html` at integration commit `da44ce9` and rechecked against `eff2fa0` (PR #17 merge, 2026-12-04): those merges added the brand mark and an unstyled pilot account section, and changed no shared styles. It has not been re-measured in a browser for this document.

# Current

## Clinical Immersion delivery

The approved Clinical Immersion system (P-6) ships phase by phase. A phase is Current once its PR has merged into the integration branch; the sections below this table still describe the pre-redesign baseline where a later phase has not replaced it, and `app/globals.css`, `app/shell.css`, `app/explorer.css`, `app/clinical.css`, `app/learning.css` and `app/profiles.css` are the source of truth.

| Phase | Scope (REDESIGN-IMPLEMENTATION.md) | PR | Merged into integration |
|---|---|---|---|
| 1 | Foundations: P-6a tokens, P-6b type and radii, local Inter | #29 | 2026-12-05 (`99414a5`) |
| 2 | Shell and navigation (P-6c) | #30 | 2026-12-05 (`b0dd36c`) |
| 3 | Explorer and inspector: P-6d, P-6g, P-6h, P-6k (checkpoint A); P-6i, P-6j (checkpoint B) | #31, #33 | 2026-12-06 (`63f0233`, `6f28e00`) |
| 4 | Clinical details and materia medica | #34 | 2026-12-06 (`a275d89`) |
| 5 | Study overview and learning (P-6e, P-6l), narrow-phone title fix #37 | #36, #37 | 2026-12-06 (`0770318`, `1e113d7`) |
| 6 | Anchored structure callout (Direction B callout in P-6) | #38 | 2026-12-06 21:00 UTC (`7773fad`) |
| 7 | Welcome, local profiles and pilot account (P-5) | #39 | 2026-12-07 09:33 UTC (`1abce9c`) |

Branding "Meridian" (P-9: mark, launcher and themed icons, native splash, header greeting, honorific-aware profile initials) merged with PR #45 on 2026-12-09 05:02 UTC (`19279f6`) and is Current; see Components.

## Overview

A light, clinical studio. The 3D model fills the viewport; translucent "glass" panels sit at the edges: identity top left, actions top right, layers left, camera controls right, explode/reset dock bottom centre, detail sheet on the right. A night-study theme (`html.night`) swaps to dark slate surfaces with a mint primary. The look is restrained: neutral grey-blue palette, one teal accent for clinical content, thin borders, soft large-radius shadows.

## Colors

- Day: background `#f3f4f4`, ink `#20242b`, primary slate `#263b48` (hover `#3b5261`), secondary and muted `#e9ecef`, muted text `#4a5562`, borders as translucent slate (`#18253618`).
- Clinical accent: teal `#458a85` for status dots, remedy cards, loading progress and clinical icons.
- Focus ring: `#538d9a`, 2px outline, 4px offset.
- System dots: each anatomical system has its own color, set in code.
- Night: background `#151a21`, cards `#1d242e`, text `#dfe4ea`, primary `#8fd3cd`. Implemented as about 80 `html.night` overrides. Verified in a browser on 2026-12-05 ([UI-UX-AUDIT.md](UI-UX-AUDIT.md) P0-1): the shadcn variable block is written as `html.night :root`, a selector that cannot match, so night values come only from the per-class overrides and several elements render near 1:1 contrast in night mode.

## Typography

- One family stack: Inter, falling back to system UI fonts. Inter is not bundled or loaded remotely, so most devices render the system font. This keeps the app offline-safe.
- Title 32px/600, tight tracking; structure titles 25px/600 (20 to 22px on phones); body and descriptions 14px at 1.7 line height; labels 11 to 13px; eyebrows 9 to 10px uppercase, tracked.
- Tabular numerals for counts and values. Search inputs are 16px on phones to avoid focus zoom.

## Layout

- Full-viewport canvas (`100dvh`, minimum 340px). Overlays are absolutely positioned at the edges.
- Breakpoints: phone `max-width: 767px`; compact desktop `max-width: 1000px`; tablet `768 to 1100px` hides layers while the detail sheet is open; wide `min-width: 1400px`; short landscape `max-height: 600px` and landscape; very narrow `max-width: 350px`.
- Phones: layers become a sheet above the dock, the detail sheet docks bottom, camera controls stay right, safe-area insets on every edge.
- Short landscape: panels move to the sides so the model keeps the centre; controls hide while the detail sheet is open.

## Elevation & Depth

Glass panels: white at 92% opacity, 24px backdrop blur, 1px translucent border, very soft two-layer shadow. A faint radial vignette frames the model. No other depth effects.

## Shapes

Base radius 0.75rem. Surfaces 16px (14px on phones), controls 9 to 10px, segmented items and chips about 6px. Thin 1px dividers.

## Components

- Library: shadcn components on Base UI in `components/ui`, styled through `data-slot` selectors in `app/globals.css`. Icons: lucide-react.
- Primary action: filled slate, white text, 9px radius, 44px minimum height. Secondary: quiet text button.
- Segmented presets, switches per system row, slider for explode with a 16px thumb, tabs inside the detail sheet, combobox search, sheets for detail and about, remedy cards with a teal left border.
- Provenance badges, source links and content notices appear in the detail sheet, clinical panels and about sheet.
- Pilot account section (`app/auth/account.tsx`): lazy-loaded inside the local profile manager only when a pilot is configured. It uses shadcn `Button` and native labels and inputs, with no custom styles yet.
- Brand mark "Meridian" (P-9, approved 2026-12-08, merged in PR #45, `19279f6`): a standing figure in anatomical position inside a globe with one meridian and two curved parallels, light teal lines and a near-white figure on a flat deep teal tile (`#1e5a66`), generated by `scripts/build-brand-assets.mjs` (`public/favicon.svg`). It is used for the favicon, the PWA icons, the Android legacy, round and adaptive launcher icons (with an Android 13 monochrome layer for themed icons) and the splash screen.
- Native splash: Android 12+ SplashScreen API through the androidx compat theme. The splash icon draws its own 160 dp teal disc inside the 192 dp circle; the window background is `#f6f7f8` by day and `#0e1317` at night (`values/atlas.xml`, `values-night/atlas.xml`), matching the app background tokens.
- Header greeting: the identity line under the app name reads "Good morning", "Good afternoon" or "Good evening" (device clock: 05:00, 12:00 and 17:00 boundaries) followed by the local profile's display name; guest profiles show the salutation alone. When the whole greeting does not fit the identity line, the display name is shown alone (the salutation stays as visually hidden text, so the accessible text is always the full greeting); a name that still does not fit ends in an ellipsis. Type size and header height never change. It refreshes at each boundary and when the app becomes visible.
- Profile avatar initials skip leading honorifics (Dr., Prof., Mr., Mrs., Ms., Mx., Miss, Sir, Smt., Shri, Sri): "Dr. Riya" shows R; guests show G. Stored names are unchanged. It uses no data beyond the local display name and the device clock.
- About notices: the About sheet carries, in this order, the anatomy scope text, the historical-content notice, **Educational use** (short text and a disclosure contrasting historical homoeopathic literature with modern summaries), the source links, **Privacy** (one-line summary and three disclosures: what is stored, export and removal, network, backup and accounts) and **Licences and notices**. Disclosures reuse the `.licence-notice` row (48px summary, chevron, hairline dividers); their bodies use `.about-notice-body` at label size. The text is compiled into the bundle (`app/about-notices.tsx`), so it opens offline, and must change together with PRIVACY.md and DISCLAIMER.md. About links have a 44px target on every pointer.

## Motion

Colour and background transitions of about 180ms on buttons; loading bar width 400ms. No idle or decorative animation. `prefers-reduced-motion: reduce` disables all transitions and animations globally. Camera motion belongs to the renderer and is outside this file.

## Do's and Don'ts

- Do keep the model the focal point and panels at the edges.
- Do reuse existing tokens, components and lucide icons.
- Do keep 44px touch targets, safe areas and visible focus.
- Don't add remote fonts, icon CDNs or animation libraries.
- Don't cover or hide citations, notices or attribution.
- Don't add gradients, glow, decorative motion or marketing-style layouts.

# Proposed

Entries are not approved unless their status says so. Each entry needs: problem, proposal, screenshots or mock at desktop, phone portrait and short landscape, accessibility and performance impact, and the maintainer's approval (date and PR) before implementation.

| ID | Proposal | Status |
|---|---|---|
| P-1 | Consolidate the layered CSS in `app/globals.css` (original styles, then "modern studio" overrides, then touch overrides) into one token set with documented spacing and type scales | Idea, awaiting redesign milestone |
| P-2 | Verify and fix night-theme token application (see Colors) and check AA contrast in both themes | Approved for Phase 0 by the maintainer 2026-12-05 (night-theme contrast and token PR) |
| P-3 | Decide whether to bundle a local copy of Inter (licence and offline cache impact) or formally adopt the system font stack | Decided 2026-12-05: bundle Inter locally. Source, OFL terms and cache impact verified in [REDESIGN-IMPLEMENTATION.md](REDESIGN-IMPLEMENTATION.md); visual approval of P-6 recorded 2026-12-05, implementation in Phase 1b |
| P-4 | Native interaction pass for Android (system back for sheets, predictive back, haptics) and an iOS plan | Android part scheduled as Clinical Immersion Phase 8 (approved phase plan): predictive Back with sheet preview, theme-matched edge-to-edge bars, cutouts, keyboard space, sheet gesture tuning. Haptics excluded (new dependency, needs separate approval); iOS plan still an idea. Moves to Current only when the Phase 8 PR merges and after the maintainer's device check |
| P-5 | Style the pilot account section (email code, Google, sign-out) to match the local profile manager, including focus, error and busy states | Scheduled as Clinical Immersion Phase 7 (approved phase plan). Implemented with the welcome and profile manager in Phase 7 (#39), merged 2026-12-07 (`1abce9c`) and Current; `app/profiles.css` is the source of truth. Live provider verification (AUTH-PILOT.md) is still outstanding |
| P-6 | Premium redesign: adopt Direction A "Clinical Precision" as the base system, with Direction C's study overview structure and Direction B's anchored structure callout ([DESIGN-CONCEPTS.md](DESIGN-CONCEPTS.md), prototypes in `docs/design/redesign-2026-12/concepts`, rendered frames in the private review gallery) | **Visually approved by Atul (maintainer) 2026-12-05 as "Clinical Immersion"**: the refined consolidated mockups `concepts/final-hybrid.html` (34 frames, review gallery section "Final hybrid"), A structure with B's refined surfaces and spatial labels and C's study structure, P-6a to P-6l. Implementation by Codex in the phases of [REDESIGN-IMPLEMENTATION.md](REDESIGN-IMPLEMENTATION.md); rows move to Current only as their PRs merge. `concepts/hybrid-final.html` is superseded |
| P-6a | Direction A tokens: day `#F6F7F8` background, `#FFFFFF` surface, `#14202B` ink, `#465462` secondary, `#1E5A66` primary; night `#0E1317`, `#161D23`, `#E6EBEF`, `#AEB9C3`, `#7CC6CC`; historical notice amber pair per theme | Approved with P-6 (2026-12-05) |
| P-6b | Type scale of five sizes (12, 13.5, 14, 18 to 22, 24), sentence case labels, 4px spacing grid, radii 4/6/8 to 12 for inline elements (floating panels 16, sheets 20, controls pill-shaped per P-6g) | Approved with P-6 (2026-12-05) |
| P-6c | Navigation: desktop top bar with Explore, Clinical, Materia medica, Study and persistent search; phone app bar plus four-tab bottom bar; short landscape side rail | Approved with P-6 (2026-12-05) |
| P-6d | Explorer: collapsible systems panel and inspector on desktop (floating per P-6g); phone selection sheet with peek, half and full detents and camera refit to the free area | Approved with P-6 (2026-12-05) |
| P-6e | Study overview from existing profile data: continue, session modes, revision bookmarks, exam favourites (progress by system replaced by P-6l) | Approved with P-6 (2026-12-05), as amended by P-6l |
| P-6f | Motion: sheets and inspector fade and slide 12px in 180ms ease-out, instant selection, no springs or idle motion | Approved with P-6 (2026-12-05) |
| P-6g | B surfaces on A structure: desktop systems panel and inspector as opaque floating panels (16px radius, 1px hairline, soft two-layer shadow, no blur), pill-shaped buttons, segmented controls, chips and search; stage with a soft radial wash; single clinical teal in both themes | Approved with P-6 (2026-12-05) |
| P-6h | Model safe frame: the camera fits the model into the stage minus floating panels, toolbar and sheet, and keeps it there when a panel opens, collapses or changes detent by shifting the projection centre (view offset, 240ms ease-out), not by moving or re-targeting the camera; a manual orbit, zoom or pan is never overridden except by an explicit Reset, view preset, selection-to-isolate or search jump; toolbar and inspector never overlap it | Approved with P-6 (2026-12-05) |
| P-6i | Optional "Original colours" isolation presentation: a Selection tint / Original colours switch beside the isolation chip that only sets the existing selection-tint factor to zero; geometry, piece ids, layer mapping and clinical mappings unchanged; choice remembered per profile | Approved with P-6 (2026-12-05) |
| P-6j | Distraction-free full screen: header, panels, rail and sheet hide; selection chip, exit control (Esc, Android back) and the BodyParts3D credit remain; toolbar dims after 3s idle and returns on pointer movement or tap | Approved with P-6 (2026-12-05) |
| P-6k | Compact collapsed phone sheet: one 92px row (name, system, piece count, Isolate, expand) replacing the 176px peek | Approved with P-6 (2026-12-05) |
| P-6l | Study hierarchy: resume saved session, then the four real modes (Study cards, Practice, Examination, Revision), recent results, most-missed structures and saved counts; every figure derived from stored profile data, no streaks, goals or time studied | Approved with P-6 (2026-12-05) |
| P-7 | Phase 0 defect fixes inside Current: night token selector, dynamic `theme-color`, AA text, 44px coarse-pointer targets, hover guards, tap-highlight reset ([UI-UX-AUDIT.md](UI-UX-AUDIT.md)) | Approved by the maintainer 2026-12-05 as four separate narrow PRs: night-theme contrast and tokens, touch targets, theme-color sync, touch hover and accessibility |
| P-9 | Branding "Meridian" (direction A of the 2026-12-08 exploration): simplified figure-in-globe mark on a flat deep teal tile, adaptive and monochrome launcher layers, splash icon on a teal disc over the day and night backgrounds, time-of-day header greeting with the local display name | **Visually approved by Atul (maintainer) 2026-12-08. Merged in PR #45 on 2026-12-09 (`19279f6`) and moved to Current** (Components). The header avatar initial shown in the mockups was not built (the existing Local profiles control stays). Still open before public release: a trademark and look-alike search for the name and mark, and a physical-device check of the launcher, themed and splash icons |
| P-8 | Alternatives not recommended: Direction B "Immersive Anatomy" (night-first floating islands) and Direction C "Modern Medical Workspace" (sidebar workspace) as complete systems | Documented for comparison |

# Decision log

| Date | Decision | Approver | PR |
|---|---|---|---|
| 2026-12-04 | DESIGN.md created; Current recorded from code, no visual changes | Pending maintainer review | #23 |
| 2026-12-05 | UI/UX audit and three redesign directions proposed (P-6 to P-8) | Maintainer reviewed | #24 |
| 2026-12-05 | Planning decision: Direction A as base, with C's study overview and B's anchored callout; keep the 3D viewport primary; avoid unnecessary cards, heavy glass, decorative motion and generic dashboard styling. Final visuals not approved | Atul (maintainer) | #24 |
| 2026-12-05 | Typeface: bundle Inter locally for web, Android and future iOS, subject to source, licence, provenance and cache verification (done, see REDESIGN-IMPLEMENTATION.md) | Atul (maintainer) | #24 |
| 2026-12-05 | Phase 0 accessibility defect fixes approved as separate narrow PRs | Atul (maintainer) | Phase 0 PRs |
| 2026-12-05 | Refined hybrid direction: A structure (collapsible systems, inspector, four-tab phone nav, compact header, floating controls, expandable sheet) with B's refined surfaces, rounded controls and spatial labels, C's study structure in clinical teal, local Inter, equal day and night attention; refinements P-6g to P-6l. Final visuals not approved | Atul (maintainer) | #24 |
| 2026-12-05 | **Visual approval** of the final hybrid "Clinical Immersion" (P-6, P-6a to P-6l; `concepts/final-hybrid.html`). Implementation requirements: labels and controls must not obscure important structures; preserve manual camera control and avoid unnecessary camera jumps; accessible tooltips, focus states and 44px touch targets; keep every feature, citation, medical notice, authentication, offline function and release safeguard; no unnecessary runtime dependencies. Codex implements in the phases of REDESIGN-IMPLEMENTATION.md; nothing is merged or deployed without the maintainer's approval | Atul (maintainer) | #24 |
| 2026-12-06 | Phases 1 to 6 of Clinical Immersion recorded as Current after their PRs merged (#29, #30, #31, #33, #34, #36, #37, #38) | Atul (maintainer, merges) | Phase 7 PR |
| 2026-12-06 | Phase 7 keeps local profile deletion out of scope (no delete control exists; a later approved change may add it) | Atul (maintainer) | Phase 7 PR |
| 2026-12-08 | Branding direction A "Meridian" approved (icon, native splash, header greeting; P-9) from three directions; directions B "Contour" and C "Atlas page" not chosen | Atul (maintainer) | Branding PR |
| 2026-12-07 | Phase 7 of Clinical Immersion (welcome, local profiles, pilot account; P-5) recorded as Current after PR #39 merged (`1abce9c`) | Atul (maintainer, merges) | #40 |
| 2026-12-09 | Branding "Meridian" (P-9) recorded as Current after PR #45 merged (`19279f6`); About gains offline Educational use and Privacy sections inside the Current system (alpha release preparation Step 3) | Atul (maintainer, merges) | Step 3 PR |
| 2026-12-09 | Viewer chrome change requested after the A6 device check: a compact BodyParts3D credit pill on phones and short landscape (28px visual pill in a 44px target; the whole pill opens Source & credits; BodyParts3D and CC BY 4.0 stay visible) and a quick graphics quality button on the viewer (current mode, menu with Auto, Low, Balanced, Ultra; same preference as About). Phone: quality top-left, credit top-right; landscape: both in the bottom-left row so the model keeps its height; desktop and tablet: quality at the start of the hint row. Recorded as Current only when PR #50 merges | Atul (maintainer) | #50 |
