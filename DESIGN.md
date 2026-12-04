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

## Overview

A light, clinical studio. The 3D model fills the viewport; translucent "glass" panels sit at the edges: identity top left, actions top right, layers left, camera controls right, explode/reset dock bottom centre, detail sheet on the right. A night-study theme (`html.night`) swaps to dark slate surfaces with a mint primary. The look is restrained: neutral grey-blue palette, one teal accent for clinical content, thin borders, soft large-radius shadows.

## Colors

- Day: background `#f3f4f4`, ink `#20242b`, primary slate `#263b48` (hover `#3b5261`), secondary and muted `#e9ecef`, muted text `#4a5562`, borders as translucent slate (`#18253618`).
- Clinical accent: teal `#458a85` for status dots, remedy cards, loading progress and clinical icons.
- Focus ring: `#538d9a`, 2px outline, 4px offset.
- System dots: each anatomical system has its own color, set in code.
- Night: background `#151a21`, cards `#1d242e`, text `#dfe4ea`, primary `#8fd3cd`. Implemented as about 80 `html.night` overrides. Observation to verify: the shadcn variable block is written as `html.night :root`, a selector that cannot match, so night values may come only from the per-class overrides.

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
- Brand mark: slate rounded-square icon with a globe-like line figure (`public/favicon.svg`). It is used for the favicon, the PWA and Android launcher icons, and the splash screen.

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

Nothing here is approved. Each entry needs: problem, proposal, screenshots or mock at desktop, phone portrait and short landscape, accessibility and performance impact, and the maintainer's approval (date and PR) before implementation.

| ID | Proposal | Status |
|---|---|---|
| P-1 | Consolidate the layered CSS in `app/globals.css` (original styles, then "modern studio" overrides, then touch overrides) into one token set with documented spacing and type scales | Idea, awaiting redesign milestone |
| P-2 | Verify and fix night-theme token application (see Colors) and check AA contrast in both themes | Idea, needs browser verification |
| P-3 | Decide whether to bundle a local copy of Inter (licence and offline cache impact) or formally adopt the system font stack | Idea |
| P-4 | Native interaction pass for Android (system back for sheets, predictive back, haptics) and an iOS plan | Idea, depends on Android validation |
| P-5 | Style the pilot account section (email code, Google, sign-out) to match the local profile manager, including focus, error and busy states | Idea, after pilot verification |

# Decision log

| Date | Decision | Approver | PR |
|---|---|---|---|
| 2026-12-04 | DESIGN.md created; Current recorded from code, no visual changes | Pending maintainer review | This PR |
