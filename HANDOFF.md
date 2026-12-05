# Human Atlas handoff

Verify the current revision and PR status before resuming. Keep verbose test logs outside Git.

- Current milestone — Phase 9A authentication foundation in [PR #17](https://github.com/baka-arch/human-atlas/pull/17), branch `feat/auth-foundation`, reconciled with PR #22 at integration `b94e1ab`.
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
