# Human Atlas handoff

Verify this checkpoint against Git and current PR status before resuming. Keep verbose logs outside Git and record tested revisions explicitly. Resolve the current tip with git rev-parse HEAD.

- Current milestone — Clinical mapping and anatomy explanation clearance on claude/project-thread-n6j4yr, branched from integration at 6eb6587 (PR #20 merged). In review; not merged.
- Completed work — Verified BodyParts3D CC BY 4.0 (provider page updated 2025-02-27) and Uberon CC BY 3.0 at pinned commit af7f6b2 (LICENSE + dcterms-license header; all 23 cited FMA xrefs confirmed). All 25 anatomy texts in app/anatomy.ts (identical to ashemag 264faee, plus b76f3c6 sentence) replaced with original wording from SEER Training (NCI), NEI, NIDCD and NINDS pages; per-text citations (SYSTEMS[].sources, EXPLANATION_SOURCES, explanationRecord) shown with ANATOMY_NOTICE in the detail sheet. validate-content-sources.mjs section 10 enforces. CONTENT-PROVENANCE.md: Clinical mappings and Anatomy explanations rows documented for redistribution rights only, with records; CLINICAL-MAPPINGS.md and public/ATTRIBUTION.md gained Uberon and federal-source credits. IDs, geometry, navigation unchanged.
- Remaining work — Medical and educator review of anatomy texts and clinical mappings (mappings: original AI tool unconfirmed; audited and corrected with OpenAI Codex in f0e1552, recorded). Both rows documented with Atul's authorization, 2026-12-04. Unresolved rows: Application artwork, Repository screenshot (strict release gate still fails by design).
- Concurrent work — Codex owns feat/native-android-app and the profiles/auth work; this branch touches only app/anatomy.ts, the anatomy tab in app/page.tsx, one CSS rule, the content validator and docs.
- Test results — Recorded in the PR for the tested head. Cloud browser suites need CHROMIUM_PATH=/opt/pw-browsers/chromium when the pip Playwright version differs from the installed browser.
- Next action — Maintainer review of the PR.

Replace stale entries at meaningful checkpoints instead of appending conversation history. Preserve security, licensing, integrity and regression requirements through AGENTS.md. Record failures, limitations and the first unfinished action.

## Parallel checkpoint: UI/UX design tooling

Kept separate so concurrent content and release checkpoints above are not overwritten.

- Branch chore/ui-ux-design-skills from integration da44ce9. Development tooling and documentation only, plus two Tailwind `@source not` lines in app/globals.css that keep skill text out of the production CSS (approved by the maintainer 2026-12-04 as a narrow scope exception; all 83 dist files byte-identical to integration when built at the same path).
- Added: human-atlas-design skill; vendored ui-ux-pro-max, impeccable (instructions only, no engine) and web-design-guidelines in .agents/skills with .claude/skills symlinks; optional Emil (4 skills) and Sakuga VFX reference in .agents/optional-skills; PRODUCT.md; DESIGN.md (Current vs Proposed); .agents/THIRD-PARTY-SKILLS.md; .agents/skills-lock.json; scripts/validate-agent-skills.mjs.
- Next action — Maintainer review of the PR and of DESIGN.md Proposed items before the redesign milestone starts.
