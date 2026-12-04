# Third-party agent skills

Development tooling only. None of these files ship in the web build or the Android payload, and none add npm or runtime dependencies. Tailwind source detection excludes `.agents` and `.claude` (see `app/globals.css`) so skill text cannot leak utility classes into the production CSS.

## Scope exception: Tailwind source exclusion

This tooling change touches one application file. Tailwind CSS 4 scans every repository file for class names, so the vendored skill text alone added about 8.6 KB of utility classes to the production CSS. Two `@source not` lines in `app/globals.css` (`../.agents`, `../.claude`) remove that leak. Approved by the maintainer on 2026-12-04 (PR #23) as a narrow exception to the tooling-only scope. Evidence: built from integration `da44ce9` and from this branch at `fc06521` with identical paths and dependencies, all 83 files in `dist/` are byte-identical (CSS SHA-256 `e4f811638b9ec063880ca6f29fc4bf1112918c696b467c93e407de2867ddfed3`). Rechecked after reconciling with integration `eff2fa0` (PR #17 merge): all 85 `dist/` files are byte-identical (CSS SHA-256 `6ec9680b8c36b6f1685b6a83684b61e610de653ee68abdbd1e9a0f648a082eb5`). No UI styles or runtime behavior change. Keep both lines while skills live in the repository; `scripts/validate-agent-skills.mjs` checks them.

Every vendored file is pinned below and hashed in `.agents/skills-lock.json`. Run `node scripts/validate-agent-skills.mjs` after any change. Reviewed 2026-12-04.

## Layout

- `.agents/skills/<name>/` holds core skills. Codex discovers them there; Claude Code discovers them through the symlinks in `.claude/skills/`.
- `.agents/optional-skills/` holds on-demand skills. Nothing discovers them; agents read them by path when a task needs them.
- Each folder keeps the upstream licence (and NOTICE where required). Upstream files are unmodified; Human Atlas notes live in separate files.

## Core skills

### ui-ux-pro-max

- Upstream: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill at `6bebbb93e759b849b259e86804f1b281aacd3ddc` (v2.15.0), path `.claude/skills/ui-ux-pro-max/`
- Licence: MIT, Copyright (c) 2024 Next Level Builder. `LICENSE` kept. Commercial use permitted.
- Included: `SKILL.md`, `references/`, `data/` (CSV and JSON metadata; font and icon entries are names and licence metadata, no font or icon files), `scripts/*.py`.
- Excluded: `scripts/tests/`, the npm CLI (`ui-ux-pro-max-cli`), the other upstream skills (banner, brand, slides, ui-styling and so on).
- Review: Python standard library only. No network calls, subprocesses or eval. Search is read-only; files are written only with `--persist`, `--output-dir` or `--preview`. `preview.py` HTML links Google Fonts when opened in a browser.
- Limits: do not use `--persist`, `--force` or a `design-system/` folder (PRODUCT.md and DESIGN.md are the source of truth). Google Fonts and GSAP recommendations are not approved for the app. Requires `python3` (present in cloud environments).

### impeccable

- Upstream: https://github.com/pbakaus/impeccable at `160d91b474822861cdc0613f3d5d65738c2d97ac` (skill v4.13.1), path `.agents/skills/impeccable/`
- Licence: Apache-2.0. `LICENSE` and `NOTICE.md` kept (NOTICE credits ehmo/platform-design-skills, MIT, for `reference/ios.md` and `reference/android.md`). Commercial use permitted with notice.
- Included: `SKILL.md`, `reference/`.
- Excluded: `scripts/` (shell launcher that downloads and runs a prebuilt native engine binary on first use, a 567 KB minified live-browser bundle, a screenshot library), `agents/` (sub-agent configs), hooks, the npm package and browser extension.
- Review: the launcher verifies downloads against checksums, but the engine is a compiled binary fetched from GitHub releases that cannot be reviewed here. Engine features also include account sign-in, editor hooks that run on every edit, a live server that asks to patch the dev CSP, and dependency and DNS checks against external services. These are remote-execution and data-transfer paths, so they are not adopted.
- Limits: commands that call `scripts/impeccable` fail. The skill's documented "Launcher unavailable" path applies: read PRODUCT.md and DESIGN.md directly and continue. Planning, critique, audit and polish guidance work without the engine. Live mode, generate, pin, hooks, doctor and automated screenshots do not.

### web-design-guidelines

- Upstream skill: https://github.com/vercel-labs/agent-skills at `5a37a6329fbad3666c3207392a6a7c0110e92efb`, path `skills/web-design-guidelines/`
- Rules: `references/command.md` from https://github.com/vercel-labs/web-interface-guidelines at `434b7f91364665f2f733b310ec54809bf8f37937`, SHA-256 `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234` (verified against that commit).
- Licence: the rules are MIT, Copyright (c) 2025 Vercel Labs; that `LICENSE` is kept. The agent-skills repository declares MIT in its README but has no LICENSE file at the pinned commit, so the short `SKILL.md` wrapper's notice cannot be copied verbatim. Recorded as a limitation; it is attributed here and in the folder.
- Review: instructions only; it says not to fetch rules from the network. Its "Updating the Guidelines" section uses `curl`; update only through the process below.

## Optional skills

### emil (4 of the upstream skills)

- Upstream: https://github.com/emilkowalski/skills at `f2a50de0df80919bea4a498af1c7d2b38bce5ebf`, paths `skills/{mobile-native,gestures,animation-performance,review-animations}/`
- Licence: MIT, Copyright (c) 2026 Emil Kowalski. `LICENSE` kept.
- Review: Markdown only. No scripts or installs. Links point to documentation sites.
- Limits: sibling references (`../choreograph`, `../pick-ui-library`) are not vendored. `gestures` recommends Base UI Drawer, which the app already depends on (`@base-ui/react`); do not add Vaul or Motion. `review-animations` sets `disable-model-invocation` and runs only on explicit request.

### sakuga-vfx

- Upstream: https://github.com/finktheartist/sakuga-vfx at `58e1fae697fde98957d4bdad21e9ae8184bed7bf`, path `skills/sakuga-vfx/SKILL.md`
- Licence: MIT, Copyright (c) 2026 Justin Finkelman. `LICENSE` kept.
- Included: `SKILL.md` only, plus `HUMAN-ATLAS-NOTES.md`.
- Excluded: `core.js` (runtime web components), `starter.html`, `look.mjs` (launches a local Chrome with remote debugging and evaluates page scripts).
- Limits: creative reference for restrained micro-interactions only. Its anime effects, lettering and palette do not fit the product and must not replace existing components.

## Updating a pin

1. Clone the upstream repository into an empty scratch directory outside this checkout. Do not run its installers, `npx` commands or scripts.
2. Diff the new revision against the pinned one for the included paths. Review any new scripts, network access, dependencies and licence changes.
3. Copy only the included paths, update the commit and notes here, regenerate the lock with `node scripts/validate-agent-skills.mjs --write-lock`, and rebuild to confirm the production CSS hash is unchanged.
4. Submit as a reviewed PR. Never let an agent self-update a skill.
