# Current project handoff

Update this checkpoint in place after meaningful work, before long checks and before stopping. Verify every entry against the checkout on resume. Use command outcomes and log paths instead of copying logs.

- Current milestone — Content replacement phases 1 and 2 (generated ambient audio, optional record source fields) in PR #11, updated on top of the merged Android work (PR #10, 39d66a3). Phase 3 (Allen 1899 rebuild) must not start until PR #11 merges.
- Branch and commit — fix/content-provenance-foundation, merged with docs/human-atlas-technical-audit at 39d66a3. Resolve the latest checkpoint with git rev-parse HEAD.
- Completed work — app/ambient-synth.ts generates rain, drone and Lofi on device (no streams or recordings); ambient-audio.tsx keeps one AudioContext per selection and stops on Android backgrounding. Optional source/kind/reviewedBy/reviewedOn fields and badges (app/content-provenance.ts, app/provenance-badge.tsx); no data records changed. Floating labels ignore pointers while a canvas gesture is pending (PointerTap.pending), cleared on up, cancel, lost capture and cancelAll (background, orientation, blur). validate-content-sources.mjs runs before and, with --built, after the build.
- Provenance — Ambient audio is documented (Atul, 2026-12-04; AI-assisted, Anthropic Consumer Terms, MIT, no exclusive-copyright claim). Listening review pending until physical-device testing. Nine rows remain unresolved; the strict release gate is unchanged.
- Remaining work — Hosted CI on the merge commit, Atul's review and merge. Then Phase 3 per the replacement plan.
- Known blockers — No Android SDK or device in the cloud session; Android builds are verified by the hosted android-development workflow. Physical-device acceptance per ANDROID-VALIDATION.md is still outstanding.

## Phase 7 constraints to retain

Bundle validated existing compressed assets for offline first launch without duplicate geometry. Preserve all identifiers, existing browser behavior and local learning formats. Keep development APKs private. Gate public web, Android and future iOS distribution with provenance validation. Never commit SDKs, APKs, secrets or machine configuration. Report actual build limitations and preserve temporary-background camera/dissection state.
