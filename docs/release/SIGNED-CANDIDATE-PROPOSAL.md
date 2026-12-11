# Private signed-candidate testing vs public release

Status: **option B accepted by the maintainer (2026-12-08) and implemented on `feat/private-signed-candidate`** (`npm run android:candidate`, `scripts/release-candidate.mjs`, RELEASE-CANDIDATES.json, Gradle task `validateCandidateAuthorization`, `scripts/test-candidate-gate.mjs`). No candidate is approved and the permanent key does not exist yet. The procedure is RELEASE.md, section 2; the sections below keep the original analysis, and "As implemented" records where the implementation differs from it.

## The distinction

| | Private signed candidate | Public release |
| --- | --- | --- |
| Purpose | Prove that the release-signed APK installs, launches offline, upgrades and matches the debug build on the maintainer's own devices | Make the app available to people outside the maintainer's control |
| Signed with | The permanent release key (otherwise it does not test the update path users will get) | The permanent release key |
| Audience | Maintainer's devices only; APK kept in access-controlled storage, never in CI artifacts, GitHub Releases, stores or chat | Anyone (GitHub Release, store) |
| Needs | Content provenance, release signing configured, maintainer's written go for that commit | Everything in RELEASE-AUTHORIZATION.md "Still pending" settled, plus `android` authorized |
| Can be revoked | Delete the APK; nothing else exists | Not really: published APKs keep circulating |

A release-signed APK is technically indistinguishable from a public one. Once it exists, only process keeps it private. That is why the current rules treat any release build as a release.

## Before this change

Every Gradle task whose name contains "release" depends on `validateReleaseAuthorization android`, which fails while the `android` target is `blocked`. So no signed candidate can be built without authorizing the public Android target. The read-only release audit suggested authorizing `android` with a scope limited to the candidate commit and reverting if acceptance fails (option A). That workaround is no longer part of the procedure. That works with no code change, but it records a public authorization for something that is not a public release, and it leaves a window where `npm run android:release` is unblocked for any commit.

## Options

**A. No gate change (status quo).** The maintainer authorizes `android` in a reviewed commit with a scope such as "private signed candidate of <sha>, maintainer devices only", builds and tests, then reverts to `blocked` in the next commit. Cheapest; relies on discipline; the authorization record overstates what was approved.

**B. Separate `android-candidate` authorization (recommended).** Add a fourth record to RELEASE-AUTHORIZATION.json, blocked by default, with the same fields plus a required `commit` (full SHA). A new Gradle task `validateCandidateAuthorization` would pass only when that record is authorized and `git rev-parse HEAD` equals `commit` with a clean working tree. Release tasks would require provenance, signing and *either* `android` or a matching `android-candidate`. `npm run android:release`, Vercel and iOS stay on the public authorization only; a candidate would be built with a separate script (for example `npm run android:candidate`) that prints "PRIVATE CANDIDATE, DO NOT DISTRIBUTE". test-release-gates.mjs would gain cases: candidate blocked by default, wrong commit refused, dirty tree refused, candidate never satisfies `web`, `ios` or `npm run android:release`. If the candidate passes device acceptance, the public release later publishes those same tested bytes after `android` is authorized, so nothing untested ships.

**C. Candidate key.** Sign candidates with a second, disposable key. No gate change needed beyond allowing release tasks with that key, but it does not test the real signature or the update path, and candidate installs would have to be uninstalled before the real release.

## Recommendation

Option B: it keeps public authorization meaning exactly one thing, pins the exception to one reviewed commit, and tests the real key and update path. It needs the maintainer's approval as a separate PR (it changes the release-gate scripts, their tests and RELEASE-AUTHORIZATION.md), and it is only useful once the permanent key exists.

Whichever option is chosen, a signed candidate stays out of CI, GitHub Releases, stores and shared links, and the maintainer records its SHA-256, the signer fingerprint and the devices it was installed on.

## As implemented (option B, refined)

- **Self-reference.** The proposal put a `commit` field in RELEASE-AUTHORIZATION.json, but a commit cannot record its own SHA. Approvals instead live in a separate file, [RELEASE-CANDIDATES.json](../../RELEASE-CANDIDATES.json), and the gate reads it only from `origin/<approvalBranch>` (the reviewed integration branch at first, `main` since 2026-12-11), which must contain the commit being built. The maintainer approves commit X in a later commit; X's own copy only supplies the `approvers` list, which the approval commit cannot extend for itself. RELEASE-AUTHORIZATION.json keeps exactly `web`, `android` and `ios`, and `android-candidate` is not a public target.
- **No "either" on public paths.** Release tasks never accept "android or candidate". Gradle selects one channel: public (default, `validateReleaseAuthorization`) or candidate (`-PatlasReleaseChannel=candidate` on the command line only; `gradle.properties` and `ORG_GRADLE_PROJECT_*` are refused) with `validateCandidateAuthorization`. Both keep provenance and signing. A task-graph check refuses release tasks when any gate is excluded with `-x`, which also closes that gap for the public path.
- **Inputs, not just the tree.** Besides a clean tree at the exact commit, the gate rejects ignored files outside the build directories (for example `.env*`, which Vite would read), `node_modules` that differ from `package-lock.json`, pilot sign-in and `VITE_*` settings, and generated native assets that changed after the build stamped them for that commit.
- **Labelling without changing bytes.** The APK content is identical to what a public build of the same commit and key would contain, so the accepted bytes can later be published. "PRIVATE CANDIDATE — DO NOT DISTRIBUTE" is carried by the file name, the console banner and the `.record.json`, not by the app.
- **Tests.** `scripts/test-candidate-gate.mjs` covers blocked-by-default, missing, wrong-commit, malformed and unauthorized approvals, dirty trees, unexpected inputs, public separation (web, android, ios, Vercel path and iOS hooks) and, with `--gradle`, the real Gradle entry points including invalid signing, excluded gates and channel smuggling. Throwaway keys and fixture approvals only.
- **Security review (2026-12-09).** Dependencies: a fresh `npm ci --ignore-scripts` inside the command, a registry-only sha512 lockfile, and a content digest of `node_modules` re-checked at Gradle time (metadata alone was not enough). Approval ref: fetched and compared with GitHub's tip by the command, then trusted only while unchanged and for two hours; `url.*.insteadOf` redirects of origin are refused. Branch protection and the approval procedure are documented, and the branch is not protected yet. Migration: `approvalBranch` in the reviewed ledger (integration branch or `main` only), with the move procedure in RELEASE.md.
- **Known limit.** The gate stops accidental and automated builds, not a person with the key, the machine and Git write access, who could forge local refs. Key custody and the reviewed approval commit on GitHub remain the real controls.
