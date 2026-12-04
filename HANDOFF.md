# Human Atlas handoff

Verify this checkpoint against Git and current PR status before resuming. Keep verbose logs outside Git and record tested revisions explicitly.

- Current milestone — Update documentation PR #12 after merged provenance PR #11 and investigate the native camera-resume regression separately.
- Branch and commit — docs/efficient-agent-workflow integrates e08c04f15eabaef480b1170aff38cd9534e5a2f1. Resolve the current tip with git rev-parse HEAD.
- Completed work — Shared skill and Claude entry point are updated. PR #10 Android and PR #11 provenance foundation are merged. PR #11 supplies generated ambient audio, optional content source fields and badges, content-source validation, and pointer-safe labels during gestures.
- Remaining work — Review test-only PR #13, then merge it through the integration branch before expecting PR #12 to inherit the corrected regression. PR #12 stays limited to the skill, CLAUDE.md and this handoff. No application correction was required.
- Relevant files — scripts/test-native-browser.py, app/scene.tsx and app/native-events.ts for diagnosis. Existing AGENTS.md and ANDROID-VALIDATION.md govern engineering requirements. CONTENT-PROVENANCE.md governs clearance; do not infer rights from a stale count.
- Test results — On unchanged integration e08c04f, the original camera assertion failed in 3/3 diagnostic runs. The complete corrected native browser suite passed 3/3 runs on fix/native-resume-camera-readiness (bc1db57). Production native packaging and asset validation passed. Logs are /tmp/camera-resume-diagnostic-*.log and /tmp/camera-resume-fixed-*.log; temporary logs may expire. Documentation metadata, links, whitespace and exact scope are checked separately.
- Known blockers — Android WebView and physical-device verification remain separate from browser bridge tests. Provenance follow-up belongs to its own task and owner; do not alter fix/content-provenance-foundation.
- Next action — Review PR #13 and its hosted checks. After its merge, refresh PR #12 from integration and verify the three-file scope again. Keep native-device verification separate from browser bridge evidence.

- Root cause — The test captured an unsettled isolation camera before closing the inspector. Panel closure changes inspectorOpen in the isolation layout key and schedules a camera refit. That refit can finish before suspension or on the first resumed frame. Traces showed no hidden camera movement. PR #13 captures the settled closed-inspector baseline, retains exact position equality, adds target equality and checks an actual resumed callback. No timeout was increased.

Update this file in place at meaningful checkpoints. Preserve security, licensing, integrity and regression requirements through AGENTS.md. Record failures, limitations and the first unfinished action instead of appending conversation history.
