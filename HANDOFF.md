# Human Atlas handoff

Maintain one current checkpoint. Verify it with Git and PR status before resuming. Record the tested revision and exact outcomes; keep verbose logs outside Git. A checkpoint commit identifies its own saved state through `git log -1 -- HANDOFF.md`.

- Current milestone — Reusable, concise agent workflow documentation. Phase 7 Android integration is merged in PR #10.
- Branch and commit — docs/efficient-agent-workflow, based on integration commit 39d66a3ba877e483fc73dcd4cf368391d5687ae5. Resolve the current branch tip with `git rev-parse HEAD` before continuing.
- Completed work — Updated the shared development skill and Claude entry point; replaced the stale Android implementation checkpoint with current project and ownership information.
- Remaining work — Review this documentation PR. Application or provenance implementation requires its own task and scope.
- Relevant files — .agents/skills/human-atlas-efficient/SKILL.md, CLAUDE.md and HANDOFF.md. Start from AGENTS.md for engineering requirements and the skill's task map for further reading.
- Test results — Documentation metadata, local links, checkpoint fields, whitespace and the three-file diff scope checked. Application builds and browser suites are not rerun for this documentation-only change. Prior Phase 7 evidence remains in ANDROID-VALIDATION.md; it does not verify later application changes.
- Known blockers and concurrent work — Claude owns open PR #11 on fix/content-provenance-foundation. Leave that branch and its implementation files to its owner. Check PR #11 status before starting overlapping work. Content clearance and distribution status must come from current provenance records and gates, never from an assumed permission count.
- Next action — Review this branch's three-file diff and PR status. For a new development task, verify the latest integration state and use the shared workflow before implementing.

When updating this file, replace stale entries instead of appending a transcript. Include unfinished edits, failed checks, durable evidence links and the first concrete continuation step. Never record secrets or claim checks that were not run.
