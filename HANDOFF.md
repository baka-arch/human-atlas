# Human Atlas handoff

- Current milestone — Phase 9A private authentication foundation on `feat/auth-foundation`, based on integration `3ed5de5`. Use `git rev-parse HEAD` for the current revision.
- Completed — Optional existing-user OTP and Google PKCE, session switching, encrypted Android credential storage, correlated HTTPS callbacks, ownership migration and negative tests. Guest learning and local profile identities remain independent. No import, sync or paid service.
- Relevant files — [Pilot setup and acceptance](AUTH-PILOT.md), [architecture](PHASE-9-ARCHITECTURE.md), app/auth, AtlasAuthPlugin.java, supabase/migrations and supabase/tests.
- Validation checkpoint — Clean install, TypeScript, engineering build/native sync, dataset/learning/profile/provenance validators, 17 malformed fixtures and both audits passed. Actual isolated PostgreSQL owner policies and GoTrue OTP verification/refresh/revocation passed. Synthetic Chromium tested Google S256 exchange, email, sign-out, stale identity response, replay and native bridge persistence. Local logs in /tmp/ha9; hosted workflows repeat contracts.
- Remaining — Review PR and perform the dashboard setup and real-provider/device acceptance in AUTH-PILOT.md before private enrollment. Confirm free SMTP, available region (Mumbai preferred), signing fingerprint, retention and backup recovery. No configured hosted provider, physical-device or SMTP delivery evidence yet.
- Next action — Review foundation only. Keep the provenance gate and independent content work intact.
