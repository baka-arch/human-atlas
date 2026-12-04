---
name: human-atlas-design
description: Use first for any Human Atlas UI, UX, visual, motion, responsive, accessibility or native-feel work, including design reviews and the UI/UX redesign milestone. Sets project design rules, approval gates and which design skills to load.
---

# Human Atlas design rules

Human Atlas is a 3D anatomy explorer and BHMS study companion for web, Android and, later, iOS. These rules sit above every third-party design skill. When a vendored skill disagrees with this file, AGENTS.md, PRODUCT.md or DESIGN.md, the project wins.

## Before any design work

1. Read PRODUCT.md and DESIGN.md. DESIGN.md separates **Current** (what ships) from **Proposed** (awaiting approval). Only Current is binding. Never treat a Proposed item as approved.
2. Follow AGENTS.md and the human-atlas-efficient workflow. Compare affected states in desktop, narrow portrait and short landscape.
3. Pick the smallest skill that fits (table below). Read one reference file at a time, not whole skill folders.

## Approval gate

- **Major redesign needs visual approval first.** A new layout, palette, type scale, component family, navigation model or motion language goes into DESIGN.md under Proposed with screenshots or a static mock, and waits for the maintainer's explicit approval before implementation.
- Small fixes inside the Current system (contrast, focus, spacing bugs, touch target size, reduced-motion gaps) can proceed as normal reviewed PRs.
- Record each approval in DESIGN.md (date, approver, PR) and move the item from Proposed to Current only when it merges.

## Product requirements

- **Aesthetic:** premium, professional medical education. Calm, precise, credible. No marketing hero sections, gradients for decoration, glow, glassmorphism excess, emoji icons or generic AI-generated card grids.
- **Anatomy first:** the 3D model is the primary visual focus. Chrome stays at the edges, translucent or collapsible, and never covers the selected structure by default. Keep the canvas stable during routine UI updates.
- **Consistency:** use the tokens, type scale, radii, icon set (lucide-react) and shadcn/Base UI components already in `components/ui`. Add a token or component only through DESIGN.md.
- **Responsive:** desktop, tablet, phone portrait and short landscape are all first-class. Respect safe-area insets and `100dvh`.
- **Native feel:** Android now, iOS later. Honor system back, safe areas, status/system bars, 44px minimum touch targets (48dp preferred on Android), no hover-only affordances, no tap highlight flashes, no zoom-on-focus inputs. Preserve Capacitor lifecycle handling (pause, resume, back button, storage).
- **Accessibility:** semantic controls, visible focus, full keyboard paths (including search shortcuts), named actions, status announcements, WCAG AA contrast in day and night themes, and `prefers-reduced-motion` honored everywhere. Never nest interactive controls.
- **Performance and offline:** no animation may force WebGL re-renders, layout thrash or main-thread work during camera interaction. Animate only `transform` and `opacity`. No remote fonts, icon CDNs or runtime design dependencies; the app must work offline from its cache.
- **Restraint in motion:** motion explains state (open, close, select, isolate). Short (150 to 250 ms), interruptible, never decorative loops, never on the 3D canvas idle state.
- **Content integrity:** never remove or hide citations, source links, provenance badges, medical and historical-content notices, or BodyParts3D and upstream attribution. Do not rewrite content text as part of a design change. The provenance release gate is never bypassed.

## Choosing a skill

| Need | Load |
|---|---|
| Shape, critique, audit or polish a surface; document tokens | `impeccable` (instructions only; see limits) |
| Look up UX rules, palettes, type pairings, stack guidance | `ui-ux-pro-max` (local search script) |
| Line-by-line UI code review against web interface rules | `web-design-guidelines` |
| Phone feel, safe areas, touch details | `.agents/optional-skills/emil/mobile-native/SKILL.md` |
| Drag, swipe, sheets | `.agents/optional-skills/emil/gestures/SKILL.md` |
| Janky motion, frame budget | `.agents/optional-skills/emil/animation-performance/SKILL.md` |
| Reviewing motion code | `.agents/optional-skills/emil/review-animations/SKILL.md` |
| Micro-interaction ideas only | `.agents/optional-skills/sakuga-vfx/` (read HUMAN-ATLAS-NOTES.md first) |

Optional skills are not auto-discovered. Read them only when the task needs them. Their pins, licences and review notes are in `.agents/THIRD-PARTY-SKILLS.md`.

## Limits on vendored skills

- **Impeccable:** the engine launcher, hooks, live mode, account sign-in and `npx impeccable` are not installed. Do not download or run them. Use its documented "Launcher unavailable" path: read PRODUCT.md and DESIGN.md directly. Do not let it patch CSP, install hooks or replace DESIGN.md wholesale.
- **UI/UX Pro Max:** run `python3 .agents/skills/ui-ux-pro-max/scripts/search.py` read-only. Do not use `--persist`, `--force` or write a `design-system/` folder; PRODUCT.md and DESIGN.md are the source of truth. Ignore Google Fonts and GSAP suggestions unless DESIGN.md approves bundling them locally.
- **Web Design Guidelines:** use the bundled `references/command.md`; do not fetch rules from the network.
- **Sakuga VFX:** reference only. Its runtime code is not vendored and must not be added to the app.

## Verification

Run the checks AGENTS.md names for the touched area, including the accessibility, mobile and rendering browser suites when UI changes. Report desktop, narrow portrait and short landscape results, day and night themes, keyboard and reduced-motion behavior. Keep emulator, software-WebGL and physical-device evidence separate.
