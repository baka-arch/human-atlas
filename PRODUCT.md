# Product

<!-- impeccable:product-schema 1 -->

Shared product record for design work by Claude, Codex and people. Design decisions live in [DESIGN.md](DESIGN.md); engineering rules in [AGENTS.md](AGENTS.md). Change a confirmed fact here only with the maintainer's agreement.

## Platform

adaptive

Web (static Vite site, installable, offline after first load) and Android (Capacitor WebView). iOS is planned, not built.

## Users

- Students of BHMS (Bachelor of Homoeopathic Medicine and Surgery) learning anatomy alongside pathology and materia medica.
- Learners and educators who want an accurate, explorable 3D reference on desktop, tablet or phone, often offline and often at night.

## Product Purpose

An educational study companion that pairs a 3D anatomy explorer with BHMS study tools: clinical pathology summaries, historical remedy texts, a repertory matcher, study cards and spotter exams. Success is a learner finding, isolating and understanding a structure quickly and studying from cited, rights-cleared content. It is not a diagnostic, prescribing or surgical tool.

## Positioning

A real, selectable anatomy model (BodyParts3D 4.0, 2,234 meshes, 3,432 named concepts) linked to a BHMS curriculum, with every content record carrying its source and licence, working offline on a phone.

## Operating Context

- Self-study sessions, exam revision and spotter practice, frequently on mid-range Android phones.
- Short landscape and narrow portrait screens, touch first; desktop with keyboard and mouse.
- Unreliable connectivity: the model and content are cached for offline use.

## Capabilities and Constraints

- Confirmed features: orbit, zoom and select anatomy; system layers and presets; explode and isolate; search; detail sheet with cited explanations; labels and section-plane dissection; clinical tab, disease index, remedy index and compare, repertory matcher; study cards, spotter exams and favorites; local profiles; optional pilot account sign-in (email one-time code, Google), shown only when a pilot is configured, with study records kept on the device; day and night themes; optional generated ambient audio; optional WebMCP tools.
- Stack: React 19, Vite, Three.js, Tailwind CSS 4 with shadcn/Base UI components, lucide-react icons, Capacitor 8 for Android. Preserve this architecture.
- Planned, not built: account import and cloud sync, personalized profiles across devices, premium subscriptions, iOS app. The authentication foundation exists but is unverified with live services (AUTH-PILOT.md). Design for these only through approved proposals.
- Constraints: no runtime design dependencies, remote fonts or CDNs; renderer performance and native lifecycle behavior are protected by regression suites; the content provenance gate and the separate release authorization (RELEASE-AUTHORIZATION.md) are never bypassed.

## Brand Commitments

- Name: Human Atlas. Mark: the original "Meridian" logo from `scripts/build-brand-assets.mjs` (approved 2026-12-08; CONTENT-PROVENANCE.md, Application artwork); do not redraw it without approval. A trademark and look-alike search for the name and mark is still open and is required before public release.
- Name and packaging: Android packaging uses the application ID `com.drriya.bhmsatlas`; keep it stable.
- Voice: calm, precise, educational. Historical homeopathic texts are labeled as historical, separate from modern medical summaries.
- Attribution is part of the product: BodyParts3D (CC BY 4.0), upstream ashemag/human-atlas (MIT), and per-record content sources stay visible.

## Evidence on Hand

- Content records and their rights status: [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md), [public/ATTRIBUTION.md](public/ATTRIBUTION.md).
- Validation evidence: ACCESSIBILITY-VALIDATION.md, MOBILE-PERFORMANCE.md, RENDERING-PERFORMANCE.md, OFFLINE-PERFORMANCE.md, ANDROID-VALIDATION.md.
- No testimonials, usage metrics, medical endorsements or clinical outcomes exist. Do not invent them in UI copy or mockups.

## Product Principles

1. The anatomy is the interface. Everything else supports looking at, selecting and understanding the model.
2. Trust is visible. Sources, licences and content notices are shown, never buried.
3. Works anywhere. Offline, on a modest phone, in either orientation, with touch or keyboard.
4. Calm over clever. Restraint in color, motion and decoration; precision in detail.
5. Change deliberately. Major visual changes are proposed, reviewed and approved before they are built.

## Accessibility & Inclusion

Required now (AGENTS.md, ACCESSIBILITY-VALIDATION.md): semantic controls, visible focus, keyboard equivalents, named actions, status announcements, 44px minimum touch targets and `prefers-reduced-motion` support, in both themes. Formal WCAG 2.2 AA conformance is a proposed target and has not been audited.
