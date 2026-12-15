# Working on Human Atlas

Use the existing checkout for cloud tasks. Create a separate worktree only when requested. Inspect git status and applicable nested instructions before editing. Keep unrelated user changes. `main` is the canonical development branch: start each task branch from the latest `origin/main` and open the pull request against `main`. Do not merge or push directly to main; the maintainer merges with a merge commit after the six required checks pass. `docs/human-atlas-technical-audit` is the frozen former integration branch, kept as protected history: do not branch from, push to or delete it.

## Run and verify

Use Node.js 22.13 or later, the checked-in npm lockfile and the Vite configuration. From the repository root:

```sh
npm ci
npm run dev -- --strictPort
```

The dev server uses port 3016. For validation run:

```sh
npm run check
node scripts/validate-atlas.mjs
node scripts/validate-interactions.mjs
node scripts/validate-clinical-navigation.mjs
npm run build
```

Serve dist from an origin root for production smoke tests. A service worker runs only in production on a secure context (loopback works locally). Exercise a fresh profile and a controlled offline reload for cache changes. Verify actual behavior and report any omitted checks. Keep physical-device claims separate from software WebGL, emulation and pure helper tests.

## Architecture and behavior

- Start at web/main.tsx, app/page.tsx, app/anatomy.ts and app/scene.tsx. React owns UI and semantic selection. Three.js owns GPU resources, transforms, drawing and picking. Keep the canvas stable during routine UI updates. Preserve Vite's static deployment and the key-free workflow.
- Preserve existing visual identity, themes, responsive controls, keyboard search, mobile touch gestures, clinical modules, local favorites and source attribution. Make incremental changes. For UI work, compare the affected states in desktop, narrow portrait and short landscape.
- Keep mesh ID, concept ID, dataset and display name distinct. A mesh pick selects one piece. A named concept can select many. Use reviewed identities for curricular links and exam answers. Treat absent anatomy and partial dataset coverage explicitly.
- Keep visible, selected, isolated and exploded states consistent across GPU textures, CPU picking, hit targets, labels, counts and camera fit. Preserve intentional skin transparency and tap-versus-drag behavior. Verify deselection/reset and empty-layer behavior as well as positive paths.
- Every allocated renderer resource, observer, listener, fetch and animation loop needs an owner and cleanup path. Test abort, failure and remount when changing lifecycles. Measure with a named device/browser/dataset before claiming performance or memory improvements.
- For accessibility, preserve semantic controls, visible focus, keyboard equivalents, named actions, status announcements and reduced-motion preferences. Verify focus across panels and avoid nested interactive controls.

## Data, releases and learning content

- Keep public/models/atlas.json and its buffers together. Preserve original identifiers, concept membership, axes, units, offsets, normal format, system metadata and notices. Never regenerate models as incidental setup. For intentional data work, stage outputs, compare with source metadata, validate raw and gzip variants and review the manifest and attribution together.
- Keep code licensing and dataset/content licensing explicit. See LICENSE and public/ATTRIBUTION.md. Record version, license, changes, citations, scope and reviewer for added material. Distinguish historical BHMS content from reviewed anatomy and medical evidence. Avoid diagnosis or prescribing features.
- Keep offline caches scoped to this app and version shell/model changes coherently. Treat quota failures and partial downloads as recoverable. Keep optional audio and agent integrations independent of the core learning path.
- WebMCP is optional. Validate inputs and stable returned IDs, expose state changes clearly, clean up registration on teardown and preserve manual UI equivalents. Avoid mandatory credentials or external transfers of study data.
- Check actual imports, peer requirements, build tools, type declarations and optional native consumers before removing dependencies. Validate changes with a frozen install and the relevant production workflows.
- Record measured evidence and open questions separately. AUDIT.md documents a specific checkout. ROADMAP.md lists proposed phases and acceptance criteria. Recheck findings against the current code before acting on them.

## Production regression commands

After building, run `python scripts/test-offline-browser.py` from the checkout. For selection, clinical study and responsive behavior, serve dist locally and run `python scripts/test-clinical-browser.py <origin>`. Both use Python Playwright with Chromium. Run `npm audit` and `npm audit --omit=dev` for lockfile changes. Record the tested commit and distinguish the static build, local browser results and deployment evidence.

Licence notices: keep LICENSE (upstream ashemag MIT) verbatim and public/LICENSE.txt identical to it. After dependency, lockfile, Gradle or notice changes, run `node scripts/generate-third-party-notices.mjs` (the build fails while public/THIRD-PARTY-NOTICES.txt is stale), refresh build/native-licenses.json from the resolved Android runtime classpath when native dependencies change, and run `node scripts/validate-licenses.mjs` (`--built`, `--native` after building or syncing) and `node scripts/test-licence-notices.mjs`. Never replace a licence text with a summary or invent a copyright holder.

Privacy and educational notices: PRIVACY.md, DISCLAIMER.md and the About sections in app/about-notices.tsx describe what the app stores and sends and must change in the same PR as any change to storage keys, network requests, backup settings, export, authentication or content review status. Run `python scripts/test-privacy-browser.py <origin>` (it fails on any request to another origin). Keep `android:allowBackup="false"` and the whole-domain excludes in `res/xml/data_extraction_rules.xml` and `res/xml/backup_rules.xml`; run `node scripts/test-backup-rules.mjs` after touching the manifest, backup rules, storage locations or export (`python scripts/validate-apk-backup.py <apk>` checks the packaged rules). Release procedure: RELEASE.md; release notes: CHANGELOG.md (never describe an unreleased version as published).

Run `node scripts/test-atlas-integrity.mjs` for malformed fixtures and `node scripts/validate-release-models.mjs` after building. Run `python scripts/test-accessibility-browser.py <origin>` alongside the clinical suite. Update CONTENT-PROVENANCE.md when adding or changing a corpus. Run `node scripts/validate-content-sources.mjs` for ambient audio and per-record source fields. Review with `node scripts/validate-provenance.mjs` and require `node scripts/validate-provenance.mjs --release` before public distribution. Public distribution also requires the maintainer's explicit authorization in RELEASE-AUTHORIZATION.json (blocked by default); never change it without that maintainer's instruction, and run `node scripts/test-release-gates.mjs` after touching any release path. See RELEASE-AUTHORIZATION.md. Private web candidates have their own, independent gate: maintainer approvals for an exact commit in WEB-CANDIDATES.json (preview only, at most 14 days), read from `main` by `scripts/web-candidate.mjs` (RELEASE.md section 2a, docs/release/WEB-CANDIDATE-DESIGN.md). W2 (`package`, `check-package`, `shape`, `sweep`) builds, validates and stages the output locally in `.web-candidate/` and sweeps given origins without credentials. W3 (`scripts/web-candidate-deploy.mjs`: `preflight`, `anchor`, `sentinel`, `deploy`, `postflight`, `delete`, `audit`) is run only by the maintainer on BAKA with a short-lived token and refuses until the Vercel response schema in `scripts/web-candidate-vercel-schema.mjs` is pinned from sanitized real responses; agents never run it, never hold a Vercel token, never mark a schema group observed without the maintainer's evidence, and never deploy (W4 is the maintainer's). Never add a web approval, never let a web approval satisfy a public or Android target, and run `node scripts/test-web-candidate-gate.mjs`, `node scripts/test-web-candidate-package.mjs`, `node scripts/test-web-candidate-sweep.mjs` and `node scripts/test-web-candidate-deploy.mjs` after touching any release, candidate or web candidate path.

For renderer changes, run `python scripts/test-rendering-browser.py <production-origin>`. Hold one chunk back during interaction tests. Keep catalogue selection independent of residency and publish a decoded chunk atomically. See RENDERING-PERFORMANCE.md for diagnostics and hardware measurement conditions.

For section-plane, dissection and label changes, run `python scripts/test-dissection-browser.py <production-origin>`. Keep clipped fragments, ray hits, selected labels and displaced coordinates in the same coordinate space. Retain the converter-axis evidence in LABELS-DISSECTION.md.

For anatomical cards or spotter changes, run `node scripts/validate-learning.mjs` and the production Chromium `scripts/test-study-browser.py <origin>` suite. Keep eligibility and scoring keyed to verified catalogue identities. Keep the live viewer and release-scoped offline pack shared across learning modes.

For explorer layout, inspector, sheet detent or camera framing changes, run `python scripts/test-explorer-browser.py <origin>`. It checks the model safe frame (app/safe-frame.ts) against every interface surface, the inspector detents and the unchanged camera pose at the reference viewports in both themes.

For mobile graphics changes, run `node scripts/validate-graphics.mjs` and the production `scripts/test-mobile-browser.py <origin>` suite. Measure actual draws, distinguish idle callbacks from rendered frames and keep adaptive resolution independent of anatomical identity. Recheck manual presets, keyboard space, history restoration and permanent departure. See MOBILE-PERFORMANCE.md and NATIVE-APP-READINESS.md.

## Efficient agent sessions

Use [.agents/skills/human-atlas-efficient/SKILL.md](.agents/skills/human-atlas-efficient/SKILL.md) for focused context, implementation and validation. Verify and update [HANDOFF.md](HANDOFF.md) at meaningful checkpoints so another agent can resume. Preserve all requirements above.

For Android work, read ANDROID-BUILD.md and ANDROID-VALIDATION.md. Use npm run android:sync, node scripts/validate-native-assets.mjs and python scripts/validate-apk.py <apk> to verify the native payload. Exercise scripts/test-native-browser.py against the packaged native assets as bridge contract coverage. Keep physical WebView claims separate. Never upload engineering APKs to public CI artifacts. Release tasks must retain strict provenance validation. Release signing credentials come only from the environment or a gitignored properties file outside Git; never commit keys, add signing secrets to CI or print passwords, and run `node scripts/test-release-signing.mjs` (`--gradle` with an Android toolchain) after touching signing, versioning or release tasks. Private signed candidates use only `npm run android:candidate` and maintainer approvals for an exact commit in RELEASE-CANDIDATES.json, read from `main` (commits made before the move still read the frozen integration branch); never add an approval, never let a candidate approval satisfy a public target, and run `node scripts/test-candidate-gate.mjs` (`--gradle` with an Android toolchain) after touching any release, candidate or Gradle gate path. Keep the application ID stable and original migration records until writes succeed.

## Design and UI work

For any UI, UX, visual, motion or native-feel task, load [.agents/skills/human-atlas-design/SKILL.md](.agents/skills/human-atlas-design/SKILL.md) first, then read [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md). Only DESIGN.md's Current section is binding; major redesigns wait in Proposed for the maintainer's visual approval. Load at most the one vendored design skill the task needs (`impeccable`, `ui-ux-pro-max` or `web-design-guidelines`); optional skills in `.agents/optional-skills/` are read by path only when needed. Do not install, update or run third-party skill launchers, hooks or `npx` installers. Pins, licences and limits are in [.agents/THIRD-PARTY-SKILLS.md](.agents/THIRD-PARTY-SKILLS.md); run `node scripts/validate-agent-skills.mjs` after changing any skill.
