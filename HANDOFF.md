# Current project handoff

Update this checkpoint in place after meaningful work, before long checks and before stopping. Verify every entry against the checkout on resume. Use command outcomes and log paths instead of copying logs.

- Current milestone — Content replacement Phase 3: Allen dictionary rebuilt from the public-domain 1899 second edition. PR against docs/human-atlas-technical-audit from feat/allen-public-domain-rebuild (base e08c04f, PR #11 merge). Do not touch Codex's PRs #12 and #13.
- Completed work — scripts/build-allen-1899.mjs regenerates app/allen-remedies.ts from sources/allen-1899/keynotescharacte00alle_djvu.txt (Internet Archive OCR, committed unchanged; hash-pinned). 187 remedies, 3,167 lines, each with kind and its 1899 page; aliases keep allenRemedy() name matching (pathology names matched 44 → 67 of 86). scripts/verify-allen-1899-pages.py <pdf> confirms pages against the scan PDF, which stays out of git (.gitignore). validate-content-sources.mjs now runs the build --check and Allen edition/page/alias assertions, and rejects modern-edition strings in the bundle. Clinical panel and compare view show per-line page marks.
- Provenance — Allen row is documented (rights only, evidence in CONTENT-PROVENANCE.md). OCR proofreading, editorial and medical review pending. Eight rows remain unresolved; the strict release gate still fails by design.
- Verification — on the working tree before commit: all CI validators, build, built-output checks, cap sync, native assets, npm audits, and the offline, clinical, accessibility, rendering, dissection, study and mobile browser suites passed (cloud Chromium 1243 via CHROMIUM_PATH). test-native-browser.py fails at line 81 (camera position), a known cloud-only failure that also occurs on the base branch.
- Remaining work — Atul's review and merge. Then Phase 4 (pathology remedy lines from Allen 1899 and Boericke 1927 scans). OCR proofreading of the Allen corpus is open.
- Known blockers — archive.org is blocked from the cloud proxy; the maintainer supplies scans in /home/senku/Documents/HumanAtlas/sources/ on BAKA. No Android SDK or device in the cloud session; physical-device acceptance per ANDROID-VALIDATION.md is still outstanding.

## Phase 7 constraints to retain

Bundle validated existing compressed assets for offline first launch without duplicate geometry. Preserve all identifiers, existing browser behavior and local learning formats. Keep development APKs private. Gate public web, Android and future iOS distribution with provenance validation. Never commit SDKs, APKs, secrets or machine configuration. Report actual build limitations and preserve temporary-background camera/dissection state.
