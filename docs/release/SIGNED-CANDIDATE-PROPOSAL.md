# Private signed-candidate testing vs public release (proposal)

Status: **proposal for maintainer approval. Nothing here is implemented.** RELEASE-AUTHORIZATION.json, scripts/validate-release-authorization.mjs, scripts/test-release-gates.mjs and the Gradle gates are unchanged by the branch that added this document (feat/android-release-signing).

## The distinction

| | Private signed candidate | Public release |
| --- | --- | --- |
| Purpose | Prove that the release-signed APK installs, launches offline, upgrades and matches the debug build on the maintainer's own devices | Make the app available to people outside the maintainer's control |
| Signed with | The permanent release key (otherwise it does not test the update path users will get) | The permanent release key |
| Audience | Maintainer's devices only; APK kept in access-controlled storage, never in CI artifacts, GitHub Releases, stores or chat | Anyone (GitHub Release, store) |
| Needs | Content provenance, release signing configured, maintainer's written go for that commit | Everything in RELEASE-AUTHORIZATION.md "Still pending" settled, plus `android` authorized |
| Can be revoked | Delete the APK; nothing else exists | Not really: published APKs keep circulating |

A release-signed APK is technically indistinguishable from a public one. Once it exists, only process keeps it private. That is why the current rules treat any release build as a release.

## Today

Every Gradle task whose name contains "release" depends on `validateReleaseAuthorization android`, which fails while the `android` target is `blocked`. So no signed candidate can be built without authorizing the public Android target. The read-only release audit suggested authorizing `android` with a scope limited to the candidate commit and reverting if acceptance fails. That works with no code change, but it records a public authorization for something that is not a public release, and it leaves a window where `npm run android:release` is unblocked for any commit.

## Options

**A. No gate change (status quo).** The maintainer authorizes `android` in a reviewed commit with a scope such as "private signed candidate of <sha>, maintainer devices only", builds and tests, then reverts to `blocked` in the next commit. Cheapest; relies on discipline; the authorization record overstates what was approved.

**B. Separate `android-candidate` authorization (recommended).** Add a fourth record to RELEASE-AUTHORIZATION.json, blocked by default, with the same fields plus a required `commit` (full SHA). A new Gradle task `validateCandidateAuthorization` would pass only when that record is authorized and `git rev-parse HEAD` equals `commit` with a clean working tree. Release tasks would require provenance, signing and *either* `android` or a matching `android-candidate`. `npm run android:release`, Vercel and iOS stay on the public authorization only; a candidate would be built with a separate script (for example `npm run android:candidate`) that prints "PRIVATE CANDIDATE, DO NOT DISTRIBUTE". test-release-gates.mjs would gain cases: candidate blocked by default, wrong commit refused, dirty tree refused, candidate never satisfies `web`, `ios` or `npm run android:release`. If the candidate passes device acceptance, the public release later publishes those same tested bytes after `android` is authorized, so nothing untested ships.

**C. Candidate key.** Sign candidates with a second, disposable key. No gate change needed beyond allowing release tasks with that key, but it does not test the real signature or the update path, and candidate installs would have to be uninstalled before the real release.

## Recommendation

Option B: it keeps public authorization meaning exactly one thing, pins the exception to one reviewed commit, and tests the real key and update path. It needs the maintainer's approval as a separate PR (it changes the release-gate scripts, their tests and RELEASE-AUTHORIZATION.md), and it is only useful once the permanent key exists.

Whichever option is chosen, a signed candidate stays out of CI, GitHub Releases, stores and shared links, and the maintainer records its SHA-256, the signer fingerprint and the devices it was installed on.
