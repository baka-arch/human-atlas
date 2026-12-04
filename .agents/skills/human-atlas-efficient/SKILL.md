---
name: human-atlas-efficient
description: Resume, implement and validate focused Human Atlas changes with bounded context and concise handoffs. Use for Human Atlas development, debugging and review.
---

# Efficient Human Atlas development

1. Read root AGENTS.md and applicable nested instructions. Read HANDOFF.md for continuity, then verify it against git and available test logs. Read only documentation needed for the task. Explicit task requirements still apply.
2. Before edits run `git status --short --branch`, `git log -5 --oneline` and a targeted diff. Preserve existing changes and identify their ownership. Confirm the requested base and branch before switching.
3. Search with `rg --files` restricted to likely directories, then `rg -n` for specific symbols and bounded file excerpts. Reuse discoveries within the session. Expand the search when evidence requires it.
4. Keep generated files, binary geometry, large anatomy catalogues, full lockfiles and node_modules out of model context unless the task explicitly requires their contents. Inspect package declarations, selected lockfile entries, validator output or small scripted metadata summaries first. Never regenerate assets as incidental setup.
5. Treat prior audits as historical evidence. Recheck affected findings against current code. Repeat an audit only when requested or when changed inputs invalidate it.
6. Make minimal changes using existing components, utilities, representations and architecture. Avoid unrelated cleanup and dependency additions.
7. Choose targeted tests for the affected behavior during implementation. Record each command, tested revision or working-tree state, outcome and log location. Reuse a successful result while its relevant inputs and environment are unchanged. Investigate failures before changing assertions or timeouts.
8. At final integration run the complete required regression suite from AGENTS.md, the current CI workflow and the user's task. Include the engineering build, validators, malformed fixtures, browser suites and audits where required. Run browser suites sequentially. Preserve requested repetition counts and release checks. Report blocked or omitted checks.
9. Redirect verbose output to a unique log directory outside version control, such as `mktemp -d /tmp/human-atlas-checks.XXXXXX`. Inspect exit status, summaries and targeted failure excerpts. Retain full logs for diagnosis. Never discard an exit code through a logging pipeline.
10. Handle routine tasks directly. Use subagents, parallel investigations and broad explorations only when explicitly requested or required by applicable instructions. Keep explanations proportional to the decision.
11. Preserve security remediations, licensing, anatomical identifiers, dataset integrity, regression coverage and the strict public content-provenance gate. Use AGENTS.md as the engineering authority. Report engineering, emulator and physical-device evidence accurately.
12. Update HANDOFF.md after meaningful edits, before long-running checks and before stopping. Keep a single current checkpoint with exact branches, commits, uncommitted files, test evidence, blockers and the next concrete action. Include enough task constraints for another agent to resume. Keep secrets and verbose logs out.
13. Finish with a concise report of behavior changed, verification, limitations and review location or commit when applicable. Verify deliverables before claiming completion.

## Documentation lookup

| Task | Start with |
|---|---|
| Scope and priorities | ROADMAP.md, relevant AUDIT.md finding |
| Identity or clinical navigation | CLINICAL-MAPPINGS.md |
| Rendering, loading or graphics | RENDERING-PERFORMANCE.md, MOBILE-PERFORMANCE.md |
| Labels, clipping or dissection | LABELS-DISSECTION.md |
| Cards, examinations or progress | STUDY-SPOTTER.md |
| Accessibility | ACCESSIBILITY-VALIDATION.md |
| Offline or service worker | OFFLINE-PERFORMANCE.md |
| Dependencies or security | SECURITY-AUDIT.md |
| Native integration | NATIVE-APP-READINESS.md, ANDROID-BUILD.md and ANDROID-VALIDATION.md when present |
| Content, attribution or distribution | CONTENT-PROVENANCE.md, LICENSE, relevant attribution |

Follow references only when they affect the current task. A missing planned document is pending work, not evidence that its instructions were followed.

## Resuming

Read HANDOFF.md, AGENTS.md and this skill. Verify status, branch and recent commits. Inspect the listed files and relevant failures. Continue the first unfinished action without repeating verified work. Reconcile stale checkpoint entries before proceeding.
