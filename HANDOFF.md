# Human Atlas handoff

Verify this checkpoint against Git and current PR status before resuming. Keep verbose logs outside Git and record tested revisions explicitly.

- Current milestone — Update documentation PR #12 after merged provenance PR #11 and investigate the native camera-resume regression separately.
- Branch and commit — docs/efficient-agent-workflow integrates e08c04f15eabaef480b1170aff38cd9534e5a2f1. Resolve the current tip with git rev-parse HEAD.
- Completed work — Shared skill and Claude entry point are updated. PR #10 Android and PR #11 provenance foundation are merged. PR #11 supplies generated ambient audio, optional content source fields and badges, content-source validation, and pointer-safe labels during gestures.
- Remaining work — Diagnose native camera-resume CI failure 47332205358 using focused snapshots. Keep PR #12 limited to the skill, CLAUDE.md and this handoff. Any executable correction belongs on a separate branch/PR.
- Relevant files — scripts/test-native-browser.py, app/scene.tsx and app/native-events.ts for diagnosis. Existing AGENTS.md and ANDROID-VALIDATION.md govern engineering requirements. CONTENT-PROVENANCE.md governs clearance; do not infer rights from a stale count.
- Test results — Prior documentation checks passed. The unchanged integration branch reproduces the camera assertion failure according to Claude. New diagnostic evidence is pending; previous Android results do not establish that this assertion is reliable.
- Known blockers — Android WebView and physical-device verification remain separate from browser bridge tests. Provenance follow-up belongs to its own task and owner; do not alter fix/content-provenance-foundation.
- Next action — Capture camera position, target and rendered-frame counters around isolate, detail closure, suspend and resume on unchanged integration code. Resolve test readiness versus lifecycle behavior before changing assertions.

Update this file in place at meaningful checkpoints. Preserve security, licensing, integrity and regression requirements through AGENTS.md. Record failures, limitations and the first unfinished action instead of appending conversation history.
