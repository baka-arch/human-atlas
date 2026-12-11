# Human Atlas

Follow [AGENTS.md](AGENTS.md) as the shared engineering authority and use [.agents/skills/human-atlas-efficient/SKILL.md](.agents/skills/human-atlas-efficient/SKILL.md) for focused inspection, implementation and verification. Its task map selects relevant documentation.

Resume through [HANDOFF.md](HANDOFF.md), checking its branch, revision and evidence against Git and current PR status. Preserve concurrent work and update the checkpoint before stopping. Reuse valid test evidence, save verbose logs outside Git and report results concisely. Security, provenance and required regressions follow the existing project instructions.

For UI, UX and design tasks, use the `human-atlas-design` skill first (discovered through `.claude/skills/`); it selects which design skill to load and sets the approval gate. Load other design skills only when that skill's table calls for them.
