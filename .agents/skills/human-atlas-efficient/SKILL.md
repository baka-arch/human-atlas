---
name: human-atlas-efficient
description: Use for Human Atlas implementation, debugging, review and resumption with focused context, targeted verification and a shared handoff.
---

# Human Atlas development workflow

1. Read AGENTS.md, applicable nested instructions and HANDOFF.md. Verify the checkpoint with `git status --short --branch`, `git log -5 --oneline` and a scoped diff. Confirm the requested base and branch before editing. Preserve existing changes and respect concurrent agents' branch/file ownership.
2. Use the task map below to select documentation. Read relevant sections once, then follow references only as needed. Treat audits as historical evidence; repeat them only when requested or changed inputs invalidate their findings.
3. Start with `rg --files <likely-directory>` and `rg -n <symbol> <scoped-path>`, then bounded excerpts. Reuse findings. Expand searches when evidence requires it. Keep large catalogues, full datasets, binary geometry, generated assets, full lockfiles and node_modules out of context unless necessary. Prefer small scripted summaries and existing validators.
4. Make minimal changes using existing components, utilities and architecture. Handle routine work directly; avoid unnecessary delegation, parallel investigations and lengthy reports. Follow the user's authorized scope and applicable agent instructions.
5. Run targeted checks during implementation. Record the command, revision or working-tree inputs, result and log path. Reuse passing evidence while relevant inputs and the environment remain unchanged. Diagnose failures before changing assertions or timeouts.
6. At final integration, use AGENTS.md and the task's requirements to select the required full regression suite. Consult current package scripts and CI only for exact commands. Preserve every required security check, provenance gate, dataset validator, regression and repetition count. Run browser suites sequentially. For documentation-only changes, validate links, metadata and diff scope; application checks remain governed by AGENTS.md and explicit task requirements.
7. Save verbose output outside Git, for example in `mktemp -d /tmp/human-atlas-checks.XXXXXX`. Inspect exit codes, summaries and relevant failures. Preserve pipeline failures when logging. Keep secrets and large logs out of handoffs.
8. Update HANDOFF.md after meaningful work, before long checks and before stopping. Record exact evidence and the next unfinished action. On resume, reconcile stale entries against Git, PR status and available logs before continuing. Temporary logs may disappear after environment replacement; retain concise outcomes and durable CI links.
9. Finish with the result, changed files, actual checks, limitations and commit/PR when applicable. Distinguish browser contracts, emulator execution and physical-device evidence. AGENTS.md remains the shared engineering authority.

## Task map

| Task | Relevant documents |
|---|---|
| Priorities or existing findings | ROADMAP.md; affected AUDIT.md section |
| Anatomical identity and clinical navigation | CLINICAL-MAPPINGS.md |
| Rendering and mobile graphics | RENDERING-PERFORMANCE.md; MOBILE-PERFORMANCE.md |
| Labels and dissection | LABELS-DISSECTION.md |
| Learning and progress | STUDY-SPOTTER.md |
| Accessibility | ACCESSIBILITY-VALIDATION.md |
| Offline loading | OFFLINE-PERFORMANCE.md |
| Dependencies | SECURITY-AUDIT.md |
| Android | ANDROID-BUILD.md; ANDROID-VALIDATION.md; NATIVE-APP-READINESS.md |
| Content and distribution | CONTENT-PROVENANCE.md; relevant attribution and license |

A missing document is pending work, not verification. Use current project scripts and instructions instead of copying validation commands into this skill.
