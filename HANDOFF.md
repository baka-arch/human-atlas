# Human Atlas handoff

Verify the current revision and PR status before resuming. Keep verbose test logs outside Git.

- Current milestone — Phase 9A account foundation in [PR #17](https://github.com/baka-arch/human-atlas/pull/17), branch `feat/auth-foundation`, synchronized with integration `da44ce9`.
- Completed — Optional existing-user email OTP and Google PKCE, session switching, Android Keystore credential storage, validated callbacks and a versioned PostgreSQL ownership migration. Guest learning and device profiles remain independent.
- Content clearance — Integration includes Boericke replacements and the pathology, repertory, clinical quiz, clinical mapping and anatomy explanation revisions from PRs #18–21. Citations, attribution and clearance records are in [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md), [CLINICAL-MAPPINGS.md](CLINICAL-MAPPINGS.md) and [ATTRIBUTION.md](public/ATTRIBUTION.md). Clinical mappings and anatomy explanations are documented for redistribution rights. Medical and educator review is pending. Application artwork and repository screenshot are the two unresolved rights entries.
- Relevant files — [Pilot setup](AUTH-PILOT.md), [architecture](PHASE-9-ARCHITECTURE.md), app/auth, AtlasAuthPlugin.java, supabase/migrations and supabase/tests.
- Prior evidence — Hosted validate, Android and audits passed for `78f7fc0`. Isolated PostgreSQL and GoTrue verified ownership policies and OTP, refresh and revocation. Chromium used synthetic provider responses and an Android bridge stub. Local logs for integration are in /tmp/ha9-integration.
- Remaining — Review PR #17 and complete hosted and physical-device acceptance described in AUTH-PILOT.md before private enrollment. Live Google consent, SMTP delivery, Android App Links and on-device Keystore behavior still require verification.
