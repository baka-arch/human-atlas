# Release process

How a Human Atlas build goes from a private test APK to a published release. It applies to the planned **v0.1.0-alpha** (Android, `versionName 0.1.0-alpha`, `versionCode 2`, application ID `com.drriya.bhmsatlas`) and later versions.

**Status (2026-12-11): nothing is released.** No public APK, GitHub Release or store listing exists, and no web or app release is authorized. Vercel's automatic Git deployments are off and no deployment was made from `main` after the merge of the integration branch. Two older web copies made before the release gates existed, a Vercel production deployment of `main` at `b76f3c6` (2026-10-17) and the `gh-pages` branch (2026-09-21), are not releases; removing them is the maintainer's step (RELEASE-AUTHORIZATION.md, "Vercel"). `RELEASE-AUTHORIZATION.json` blocks `web`, `android` and `ios`. The maintainer accepted the first private signed Android candidate (versionCode 1) on the iQOO 13. Approval and signed device acceptance for versionCode 2 are pending. [Android signed-candidate evidence](ANDROID-VALIDATION.md#signed-candidates)

This file is the procedure. The rules it relies on are not changed by it:

- [RELEASE-AUTHORIZATION.md](RELEASE-AUTHORIZATION.md): the two independent gates (strict content provenance and the maintainer's per-target authorization), the list of reviews still pending, and Vercel settings.
- [ANDROID-BUILD.md](ANDROID-BUILD.md): toolchain, phone installation, release signing, key generation, key backup and `apksigner` verification.
- [docs/release/WEB-CANDIDATE-DESIGN.md](docs/release/WEB-CANDIDATE-DESIGN.md): design for a private protected web candidate on Vercel (separate ledger, preview only), accepted in principle by the maintainer on 2026-12-13. Steps W1 (authorization gate, [WEB-CANDIDATES.json](WEB-CANDIDATES.json), empty by default) and W2 (local packaging and the unauthenticated access sweep) are implemented (section 2a); the deployment steps W3 and W4 are not, so no web candidate can be deployed. It changes none of the public gates.
- [docs/release/SIGNED-CANDIDATE-PROPOSAL.md](docs/release/SIGNED-CANDIDATE-PROPOSAL.md): the design of the private signed-candidate gate (option B, implemented in PR #51). The only approved commit is the private code-1 baseline recorded in [RELEASE-CANDIDATES.json](RELEASE-CANDIDATES.json).

## Stages

| Stage | Signed with | Who may install it | Gates | Status |
| --- | --- | --- | --- | --- |
| 1. Private debug build | Machine debug key | Maintainer's own devices | None (engineering build); `check-auth-artifact.py` and `validate-apk.py` by convention | In use |
| 2. Private signed candidate | Permanent release key | Maintainer's own devices | Provenance, a candidate approval for that exact commit (RELEASE-CANDIDATES.json), clean source and inputs, signing | Code 1 accepted privately. Code 2 awaits its own approval and acceptance. |
| 2a. Private web candidate | Not signed (static web bundle) | Maintainer only, on a protected Vercel preview | Provenance, a preview approval of at most 14 days for that exact commit (WEB-CANDIDATES.json), clean source and dependencies | Blocked: authorization gate (W1) and local packaging and sweep (W2) only, no deployment path yet (W3, W4) and no candidate approved |
| 3. Public release | Permanent release key, same bytes as the accepted candidate | Anyone | Everything in RELEASE-AUTHORIZATION.md "Still pending" settled, `android` authorized | Not authorized |

## 1. Private debug builds

Build on a trusted machine (today: the maintainer's computer; the cloud container cannot reach Google's Android SDK host, and CI artifacts on this public repository would be public).

```sh
git clone --branch main https://github.com/baka-arch/human-atlas.git
cd human-atlas && git checkout <commit>
env | grep '^ATLAS_' && echo 'unset the ATLAS_* settings first'   # pilot auth must stay off
npm ci && npm run check
npm run android:debug
node scripts/validate-native-assets.mjs
node scripts/validate-licenses.mjs --built --native
python scripts/validate-apk.py android/app/build/outputs/apk/debug/app-debug.apk
python scripts/check-auth-artifact.py dist
sha256sum android/app/build/outputs/apk/debug/app-debug.apk
```

Copy the APK out of the build tree under a name with the commit (for example `app-debug-<short sha>.apk`), record path, commit, size and SHA-256 in HANDOFF.md, and install it with `adb install -r` (ANDROID-BUILD.md, "Phone installation"). Never upload a debug APK to CI artifacts, GitHub Releases, chat or file-sharing services.

Device acceptance on each candidate build (record results in ANDROID-VALIDATION.md, separate from browser and emulator evidence): first launch in airplane mode, launcher, themed and splash icons, header greeting, profile creation and switching, anatomy loading and gestures, Day and Night, portrait and landscape, predictive Back, Clinical and Materia Medica, study cards and timed exams, **About → Privacy, Educational use and Licences and notices offline**, export to a chosen folder, background and resume.

## 2. Private signed candidate

A release-signed APK is technically the same as a public one, so building one is treated as a release step. It is built with `npm run android:candidate`, never with `npm run android:release`, and it never needs or changes the public `android` authorization.

1. The maintainer reuses the permanent key for signed updates and verifies its backups (ANDROID-BUILD.md, "Generating the permanent key" and "Backup"). Record the certificate's SHA-256 fingerprint; it is public.
2. The candidate commit `<X>` is merged into `main` through a reviewed PR as usual.
3. **Approval, in a later commit.** A commit cannot contain its own SHA, so the approval for `<X>` is added afterwards: the maintainer commits an entry to [RELEASE-CANDIDATES.json](RELEASE-CANDIDATES.json) on `main` through a reviewed PR and updates the expected lists in `scripts/test-candidate-gate.mjs` and `scripts/test-release-gates.mjs` in the same commit.

   ```json
   {"commit": "<full 40-character SHA of X>", "target": "android-candidate", "approvedBy": "Atul", "approvedOn": "2027-01-10",
    "scope": "private signed candidate, maintainer devices only", "versionName": "0.1.0-alpha", "versionCode": 2}
   ```

   The gate reads this file only at `origin/<approvalBranch>` (`main` for commits made since the move on 2026-12-11; the frozen `docs/human-atlas-technical-audit` for earlier commits, named by `<X>`'s own copy of the file), never from the commit being built, and only when that branch contains `<X>`. The approval commit must name the same `approvalBranch`. `approvedBy` must be listed under `approvers` both there and in `<X>` itself. Any malformed entry rejects the whole file. Removing the entry in a later commit revokes it.
4. **Build from a fresh clone of the exact commit**, with the signing settings in the environment or the properties file outside Git (ANDROID-BUILD.md), never on the command line, and with no `ATLAS_*` pilot or `VITE_*` settings:

   ```sh
   git clone --branch main https://github.com/baka-arch/human-atlas.git candidate && cd candidate
   git checkout --detach <X>                     # origin/main must already contain the approval
   npm ci
   npm run android:candidate
   ```

   The command stops unless every step passes, in this order:

   - **Source.** Strict provenance; HEAD is a full commit SHA; no tracked change, no untracked file and no ignored file outside the build directories and `tsconfig.tsbuildinfo` (for example no `.env*`); no `ATLAS_*` pilot or `VITE_*` setting; `remote.origin.url` is this repository and no `url.*.insteadOf` rewrite sends it anywhere but GitHub.
   - **Dependencies (`install`).** Every `package-lock.json` entry resolves to `registry.npmjs.org` with a sha512 `integrity`; then `npm ci --ignore-scripts` reinstalls `node_modules` from scratch, so npm checks every tarball against the reviewed lockfile and no package install script runs. The script records the commit, the lockfile hash and a content digest of every file in `node_modules`.
   - **Approval ref (`fetch`).** `git fetch origin <approvalBranch>` and `git ls-remote` must agree: the local `origin/<approvalBranch>` must equal GitHub's tip at that moment. The script records it.
   - **Approval (`verify`).** The install record matches this commit, lockfile and the current `node_modules` contents; the approval ref is the one compared with GitHub, unchanged since, compared less than two hours ago; HEAD is an ancestor of it; and its RELEASE-CANDIDATES.json has a valid approval for exactly HEAD.

   It then builds the web bundle and native assets, records a digest of the generated inputs for that commit (`stamp`), and runs `./gradlew :app:assembleRelease -PatlasReleaseChannel=candidate`. Gradle re-runs every `verify` check (dependency contents, approval ref, approval), rejects generated inputs that changed after the stamp, and requires release signing (`validateReleaseSigning`). Finally the APK is verified with `apksigner` (v2 and v3, one non-debug signer) and moved to `android/app/build/outputs/candidate/human-atlas-<version>-<sha12>-PRIVATE-CANDIDATE-DO-NOT-DISTRIBUTE.apk` with a `.apk.sha256` file and a `.record.json` (commit, approval branch and commit, lockfile and `node_modules` digests, size, SHA-256, signer certificate SHA-256, acceptance pending). No release-signed APK is left under a neutral name. Nothing inside the APK is marked: the label is the file name, the record and the console banner, so that the accepted bytes can be published unchanged later.
5. Verify before installing (also done by the command): `apksigner verify --verbose --print-certs` shows the recorded fingerprint, `aapt2 dump badging` shows `com.drriya.bhmsatlas`, versionCode and versionName, `python scripts/validate-apk.py <apk>`, `sha256sum -c <apk>.sha256`.
6. For an existing release-signed install, capture code-1 graphics and lifecycle measurements before installing code 2. Then update in place with the same signer and verify that local data survives. If starting from a debug install, export progress before removing it, since the signature differs. [Device procedure](docs/release/ANDROID-ALPHA-READINESS.md#baka-and-iqoo-13-procedure)
7. **Acceptance record.** Fill the "Signed candidates" table in ANDROID-VALIDATION.md (commit, SHA-256, bytes, signer fingerprint, device, Android and WebView versions, checks, result, date) and keep the `.record.json` with the APK. If acceptance fails, delete the APK, remove the approval in a later commit, fix and repeat from a new commit.
8. Keep the candidate APK in access-controlled storage. Never upload it to CI, GitHub Releases, stores, chat or file sharing, and never rebuild it for publication.

What does not unlock a candidate: an environment variable, a command-line flag, a file outside Git, a public authorization, a `-x` exclusion of a gate (Gradle refuses release tasks whose gates are missing), or the channel set in `gradle.properties` or `ORG_GRADLE_PROJECT_*` (refused; only `-P` on the command line selects it). What a candidate approval does not unlock: `npm run android:release`, direct Gradle release tasks without `-PatlasReleaseChannel=candidate`, `build:release`, `build:vercel` or the iOS copy hooks.

### Trust boundary

What the gate trusts, and what it does not:

| Input | Trusted because | Not trusted |
| --- | --- | --- |
| Source of `<X>` | Exact commit, clean tree, reviewed on `main` (ancestor of the approval commit) | Uncommitted, untracked or unexpected ignored files |
| Dependencies | The reviewed `package-lock.json` (registry URLs, sha512 integrity), `npm ci` integrity checking, the npm registry | An existing `node_modules`, install scripts, git/file/link dependencies, anything changed after the install (content digest re-checked by Gradle) |
| Approval | RELEASE-CANDIDATES.json at GitHub's tip of the approval branch, fetched over HTTPS or SSH from `github.com/baka-arch/human-atlas` just before the build | A local remote-tracking ref that differs from GitHub, was moved after the comparison or was compared more than two hours earlier; approvals inside `<X>` itself |
| Who approved | GitHub's branch protection on the approval branch (below) and `approvers` in both `<X>` and the approval commit | The `approvedBy` text on its own: Git authorship is not authenticated |
| Signing | The keystore outside the repository and its passwords in the environment or an ignored file | `-P` properties, keystores inside the checkout |

The gate stops accidental, stale and automated builds. It is not a defence against the build machine itself: someone who controls that machine, the signing key and its passwords can edit the local records or sign by hand. Key custody, the build machine and GitHub's protection of the approval branch are the real controls.

### Required GitHub settings for the approval branch (maintainer)

The approval is only as trustworthy as the branch it is read from. As checked on 2026-12-11, the active repository ruleset "Human Atlas Branch Protection" (no bypass actors) covers `main` and `docs/human-atlas-technical-audit`: pull requests required, merge commits only, the six status checks required on an up-to-date branch, force pushes and deletion blocked. It does not restrict who may push or merge (write access is limited to the maintainer by the collaborator list), require signed commits or name code owners. Keep these settings in GitHub → Settings → Rules → Rulesets:

1. Require a pull request before merging; require the six status checks (`validate`, `explorer`, `presentation`, `clinical`, `security`, `android`) and an up-to-date branch.
2. Block force pushes and deletion, so an approved commit can never disappear from the branch's history.
3. Restrict who can push or merge to the maintainer (keep write access to the repository limited to the maintainer).
4. Optionally require signed commits, and add a CODEOWNERS entry for `RELEASE-CANDIDATES.json`, `WEB-CANDIDATES.json`, `RELEASE-AUTHORIZATION.json`, `scripts/release-candidate.mjs`, `scripts/web-candidate.mjs`, `scripts/validate-release-authorization.mjs` and `android/app/*.gradle` once a second reviewer exists (a single maintainer cannot approve their own pull request).

Approval procedure: the maintainer opens a pull request that only adds the approval entry (and the expected lists in `scripts/test-candidate-gate.mjs` and `scripts/test-release-gates.mjs`), waits for the six checks, merges it with a merge commit, and then builds from a fresh clone so the fetch step sees the merged tip. Revoking is the same with the entry removed; a build after the revocation fails at the next fetch.

### Moving the approval branch to main

`approvalBranch` in RELEASE-CANDIDATES.json may only be `docs/human-atlas-technical-audit` or `main` (enforced by the script). Done on 2026-12-11: step 1 by PR #53 (merge commit `a650408`, whose parents are the old `main` and the integration tip `06854b5`), step 2 by the ruleset above, step 3 by the branch `chore/main-workflow-migration`, which set `approvalBranch` to `"main"` with the ledger still empty. The procedure, kept for reference:

1. Bring main up to date with the integration branch **by a merge commit or fast-forward, never squash or rebase**, so every approved commit and every approval commit keeps its SHA and stays reachable from main.
2. Protect `main` as above before step 3.
3. In one reviewed commit on main, change `approvalBranch` to `"main"`. Commits from then on are approved on main; their own copy names main, and the approval commit on main must name main too.
4. Keep `docs/human-atlas-technical-audit` frozen (protected, read-only, not deleted). A commit made before the move names the old branch, so rebuilding or re-verifying it still reads its approval there.
5. Existing `.record.json` files and the ANDROID-VALIDATION.md "Signed candidates" rows stay valid: they identify an APK by commit, SHA-256 and signer fingerprint, and record which branch held the approval. A public release later checks the APK bytes and fingerprint, not the branch name.


## 2a. Private web candidate (authorization, packaging and deployment tooling)

A private web candidate is one exact commit of the web app on a protected Vercel **preview** that only the maintainer can open (design: [docs/release/WEB-CANDIDATE-DESIGN.md](docs/release/WEB-CANDIDATE-DESIGN.md)). Steps W1 (the approval ledger and the `install`, `fetch` and `verify` steps of `scripts/web-candidate.mjs`), W2 (`package`, `check-package`, `shape`, `sweep` and `sweep-sentinel`, step 3 below) and W3 (the maintainer-run deployment tooling, step 4) exist. W4 settings evidence was collected by the maintainer on BAKA and is pinned from the five sanitized responses dated 2026-12-17. The first live anchor and sentinel require the maintainer's go. Content deployment requires a separate reviewed pin of the deployment and file-tree evidence.

1. **Approval, in a later commit.** As for Android, the approval for commit `<X>` is added afterwards: the maintainer commits an entry to [WEB-CANDIDATES.json](WEB-CANDIDATES.json) on `main` through a reviewed PR and updates the expected list in `scripts/test-web-candidate-gate.mjs` in the same commit:

   ```json
   {"commit": "<full 40-character SHA of X>", "target": "web-candidate", "approvedBy": "Atul",
    "approvedOn": "2027-01-10", "expiresOn": "2027-01-24", "environment": "preview",
    "scope": "private protected preview, maintainer only, not a web release"}
   ```

   - `target` must be `web-candidate` and `environment` must be `preview`; `production`, the public `web`, `android` or `ios` targets and Android-shaped entries are refused.
   - **Lifetime:** valid from `approvedOn` 00:00 UTC until `expiresOn` 00:00 UTC. `expiresOn` must be 1 to 14 days after `approvedOn`; `approvedOn` may not lie in the future. An expired approval never authorizes a new deployment, and expiry does not remove a deployment that already exists (design section 11).
   - The file has exactly `policy`, `approvalBranch` (always `"main"`), `approvers` and `approvals`; every entry has exactly the seven keys above. Any malformed entry rejects the whole file. `approvedBy` must be listed under `approvers` both on `main` and in `<X>` itself, so a commit made before W1 (no `WEB-CANDIDATES.json`) can never be a web candidate.
2. **Checks, run from a fresh clone of the exact commit** (the packaging of step 3 follows; no deploy step yet):

   ```sh
   git clone --branch main https://github.com/baka-arch/human-atlas.git web-candidate && cd web-candidate
   git checkout --detach <X>
   node scripts/validate-provenance.mjs --release
   node scripts/web-candidate.mjs install    # npm ci --ignore-scripts from the registry-only, sha512 lockfile
   node scripts/web-candidate.mjs fetch      # origin/main must equal GitHub's tip
   node scripts/web-candidate.mjs verify     # exit 1 unless <X> is approved and the approval is current
   ```

   - **Source:** HEAD is a full SHA; no tracked change, no untracked file, no ignored file except `node_modules`, `dist/`, `.web-candidate/` (the gate's own records), `tsconfig.tsbuildinfo` and `__pycache__/` (so no `.env*`, `.vercel/` or Android build directories); no `ATLAS_*` or `VITE_*` setting at all; if `git ls-files` cannot list ignored files the check fails instead of assuming there are none. `origin` has exactly one configured URL, and both that URL and the **effective fetch URL** (`git remote get-url` and `git ls-remote --get-url`, after every `url.*.insteadOf` rewrite from Git config files or `GIT_CONFIG_*` settings) must be exactly `github.com/baka-arch/human-atlas` (HTTPS or SSH form). A rewrite to another host, another GitHub owner or another repository of the same owner is refused, by `fetch` before it contacts anything and again by `verify`. This is stricter than the Android gate, whose rewrite check only requires a GitHub host; the Android gate is unchanged.
   - **Dependencies (`install`):** the same lockfile and `node_modules` content checks as the Android gate; `verify` refuses if the recorded install is for another commit or lockfile or if any installed file changed since.
   - **Approval ref (`fetch`):** `git fetch` and `git ls-remote` must agree on GitHub's tip of `main`; `verify` refuses a ref that was never compared, moved after the comparison or was compared more than two hours earlier, and a HEAD that `main` does not contain.
   - **Approval (`verify`):** an entry for exactly HEAD, by a listed approver, inside its lifetime.
3. **Packaging (W2), in the same clone, after the checks.** Nothing here deploys or contacts Vercel's API; the output is staged for the later W3 deploy step.

   ```sh
   node scripts/web-candidate.mjs shape           # optional first: sentinel and upload-size rehearsal, no approval needed
   node scripts/web-candidate.mjs package         # verify, strict provenance, fresh vite build, validation, staging, record
   node scripts/web-candidate.mjs check-package   # re-check before any later step
   ```

   - **`package`** refuses unless `verify` passes at its start, again right after the build and a third time immediately before the record is written, each time against the actual current time (so an approval that expires, or a fetch that passes two hours, while the build runs is refused; missing, changed or stale approvals, changed sources, dependencies or settings fail too). A failure at any point removes the staging and the record. It runs `validate-provenance.mjs --release`, deletes `dist/` and runs `vite build` with only `PATH` and `HOME` in its environment. The build must leave HEAD, the tree and `node_modules` unchanged.
   - **Output validation** (fails closed, nothing is staged): only regular files (no symlinks, hidden files or source maps); every tracked `public/` file present and byte-identical, `LICENSE.txt` equal to the upstream `LICENSE`, notices and attribution present; `sw.js` exactly the generated release manifest plus `build/worker.js`, its release id and every listed hash matching the output; `assets/` exactly the chunks `sw.js` lists and every `index.html` reference present; exactly one model directory `models/<hash>/`, named from the public models, whose chunks equal `models/` and whose `atlas.json` is the public catalogue with moved URLs; nothing else (an unexpected file, directory or function fails); no pilot sign-in configuration (Supabase URL or key, unresolved define), private key, token, JSON Web Token or Vercel bypass or OIDC value in any text file. Then `validate-release-models.mjs`, `validate-content-sources.mjs --built` and `validate-licenses.mjs --built` run on the same output.
   - **Staging:** a Build Output API v3 directory in `.web-candidate/package/.vercel/output` (inside the gate's ignored state, never `.vercel/` at the repository root): `static/` is the validated `dist` (one inode per content hash, as in `dist`), `config.json` only adds `X-Robots-Tag: noindex, nofollow, noarchive` and `Referrer-Policy: no-referrer`. `manifest.json` lists every file (path, bytes, SHA-1, SHA-256).
   - **Size accounting:** files, bytes with every path counted and unique bytes (Vercel's client uploads each SHA-1 once), duplicated model paths and their bytes, margins against the 100 MB Hobby upload limit and 15,000 files. More unique bytes than the limit fails; the total with duplicate paths and a margin under 5 MB are reported, because Vercel does not document whether duplicate paths count (design section 14). Measured at `0f4ad8b`: 90 files with `config.json`, 190,129,640 bytes with duplicate paths, 97,626,767 unique, 30 duplicated model paths (92,502,873 bytes), unique margin 2,373,233 bytes (under 5 MB).
   - **Record** `.web-candidate/web-candidate-<sha12>.record.json`: commit, approval commit and entry, lockfile and `node_modules` digests, checks run, Node and Vite versions, manifest and config hashes, accounting, `deleteBy` (the approval's `expiresOn` until acceptance), no deployment, sweeps and acceptance pending. It holds no URL, token or secret. A failed `package` removes the previous staging.
   - **`check-package`** (about 15 seconds: it rebuilds) re-runs `verify` against the actual time, validates the record and manifest against strict schemas (exact keys, sorted unique safe paths, well-formed hashes, `deleteBy` equal to the approval's `expiresOn`, `packagedAt` inside the approval lifetime and not in the future, no deployment or acceptance, the fixed environment and check list) and refuses when the approval on `main` differs from the one packaged (stale), the dependencies differ, the manifest changed, `.vercel/output` holds anything besides `config.json` and `static/`, `config.json` differs from the fixed header-only text, or any staged file was added, removed or changed. It does not take the manifest's word for the content: the staged tree is validated again from the commit (public files, licence, worker hashes, models, closed file list, content scans), the size accounting is recomputed, and a fresh `vite build` of the same commit must reproduce every staged file byte for byte (two clean builds of one commit are identical), so a record, manifest and staged tree edited together still fail.
   - **Local trust boundary.** Everything in `.web-candidate/` (record, manifest, staged files, install and fetch records) is unsigned local data; none of it is trusted because another file agrees with it. The roots are the commit's tracked files, the approval on `main`, the lockfile and `node_modules` digest, the fixed config text and the rebuild. This catches accidents, partial edits and consistent forgeries of the staged output, record and manifest. It does not stop someone who can also rewrite `scripts/`, `node_modules` and its recorded digest, or the Git objects; that person can bypass every local check, as for the Android gate (design section 5, out of scope).
   - **`shape`** (design section 7, steps 3 and 4) builds and validates the same output, keeps only its layout and deletes `dist/`, then writes `.web-candidate/sentinel/.vercel/output`: every path with the same size and duplicate pattern, filled with random bytes that start with a random 32-byte nonce, plus `x.map`, `assets/x.js`, `models/x.bin` and `models/x.bin.gz`. It needs a clean, freshly installed checkout but no approval, because no application content is kept. `package` notes in the record whether the rehearsed layout matches.
   - **`sweep <https origin>...`** and **`sweep-sentinel <https origin>...`** (design section 9) send unauthenticated requests (no cookies, no credentials, no redirects followed, no proxy) to every staged file and to the entry page, worker, manifest, favicons, fonts, licences, both model paths, every offline-shell path, a `.map` for every chunk, `/_src`, `/_logs`, `/_vercel/insights/script.js`, `/_vercel/speed-insights/script.js`, `/robots.txt`, `/api/`, `/api/x`, `/.well-known/`, an unknown path and encoded, trailing-slash, case and dot-segment spellings. Core paths also get `HEAD`, a CORS `OPTIONS` preflight, `POST`, `Range`, conditional, `Service-Worker: script`, invalid bypass header, query and set-cookie values, an empty share link, an invalid OIDC token and plain `http://`. A request passes only as 401, 403 or 410, or as a redirect to Vercel's login (or an https upgrade of exactly the same URL for plain `http://`); `/_src` and `/_logs` must redirect to the login. The login destination is pinned narrowly (`LOGIN_POLICY` in `scripts/web-candidate-sweep.mjs`): `https://vercel.com` exactly (no other `vercel.com` subdomain, `vercel.app`, trailing dot, port, credentials, fragment, relative or protocol-relative Location, whitespace, backslash or non-ASCII character) and path `/login` or `/sso-api`, and any URL carried in its query may name only the swept host. The two paths are assumptions to be confirmed or corrected from the real responses in W4; until then anything else fails. Any other status (2xx, 206, 304, 404, 405, 5xx), a network error, a cookie other than `_vercel_sso_nonce`, an undecodable or oversized body, or a response carrying the nonce, a file's SHA-1 or SHA-256, a file's bytes or the whole file, or (unless the request named it) the model hash directory or a hashed chunk name fails. Results go to `.web-candidate/sweeps/` and the record. Origins must be bare `https://` DNS hosts; the sweep is allowed after expiry or deletion. The cache re-check (each path again after the maintainer's own profile loaded it) is a second `sweep` run. The anonymous API and dashboard inspection checks of design section 9 need the deployment id and belong to W3. The accepted refusal statuses and cookie are pinned from the real responses in W4 (design section 15, item 4).

4. **Deployment tooling (W3), maintainer on BAKA only.** `scripts/web-candidate-deploy.mjs`, run through `scripts/web-candidate.mjs`. The settings schema is pinned. The single-deployment and file-tree schemas still need evidence. After the settings pin merges, use the existing clean web-candidate clone on BAKA with the local ignored target file, Node 24 and Vercel CLI 69.2.0. Run each step only after the preceding one succeeds, with the maintainer's explicit go for each upload.

   ```bash
   git fetch origin main
   git switch --detach origin/main
   git status --short
   test -f .web-candidate/vercel/target.json
   vercel --version
   node scripts/validate-provenance.mjs --release
   node scripts/web-candidate.mjs install
   # In this terminal, read the short-lived team-scoped token without echoing it.
   printf 'Vercel token (hidden): ' >&2
   IFS= read -rs VERCEL_TOKEN && export VERCEL_TOKEN
   printf '\n' >&2
   node scripts/web-candidate.mjs preflight
   node scripts/web-candidate.mjs anchor
   node scripts/web-candidate.mjs shape
   node scripts/web-candidate.mjs sentinel
   # While the sentinel is live, collect the sanitized response evidence below.
   # Open its URL in the dedicated signed-in profile, then complete the positive control.
   node scripts/web-candidate.mjs sentinel-confirm
   unset VERCEL_TOKEN
   ```

   Use the existing ignored `target.json` with the exact team ID, project ID, production hostname and composite `firewallProjectKey`. Stop on a dirty checkout, an unexpected CLI version, a failed check or a mismatch. Type each requested dashboard confirmation after checking that setting. Run `shape` on this checkout to generate a fresh rehearsal. Save sanitized deployment, file-tree and alias evidence while each upload is live, then record the sentinel deletion response and unauthenticated status. Keep raw responses and deployment IDs local to BAKA.

   After a separate reviewed PR pins the deployment and file-tree evidence, follow steps 1–3 for an exact approved content commit. Run `preflight`, `anchor`, `shape`, `sentinel` and `sentinel-confirm` again as needed to get a fresh positive control for that commit. The content command order is `package`, `deploy` within two hours of `sentinel-confirm`, and `postflight` while live. Run `delete` by `deleteBy` and `device-cleanup` on each test device. Run `audit` at least weekly while a candidate exists.

   - **Preflight** (fail closed; any API error, permission error, missing, null, differently typed or undocumented field stops it): Vercel Authentication `ssoProtection.deploymentType` exactly `all`; no Password Protection, Trusted IPs, OPTIONS Allowlist paths, Protection Bypass for Automation or integration bypass (`protectionBypass` empty), WAF bypass IPs or skew-protection domains; Trusted Sources with `enableVercelCiSameRepository` stored and `false` (the API documents it as **on when not stored**) and no trusted projects or OIDC providers; Git disconnected (`link` absent, so no deploy hooks) and Git Fork Protection on; Directory Listing off and Protected Source Maps on; no project environment variables and `hiddenProductionEnvCount` present and exactly `0`; the project's domains exactly the configured production hostnames, each verified, not redirecting and not bound to a branch or custom environment; a team-owned project (`accountId` starting `team_`) only with that `teamId` in `target.json`, and every listed deployment owned by it; the firewall read from `GET /v1/security/firewall/config?projectId=` with a published (`active` not null) configuration, no unpublished `draft`, the firewall enabled, an active, valid custom rule that denies every production hostname by host alone, and no bypass rule or IP bypass. The observed empty configuration `{"active":null,"draft":null,"versions":[]}` fails. A protection field the project response omits (Password Protection, Trusted IPs, OPTIONS Allowlist, Protection Bypass for Automation, `security.firewallBypassIps`, skew-protection domains) is never read as off: each needs a typed, dated dashboard confirmation in that run, as do Shareable Links and Deployment Protection Exceptions, which no project endpoint returns. OIDC token issuance is recorded, not gated (candidates have no build or function to receive a token).
   - **Anchor** (design section 6, step 4): only when the project has no production target and lists no live deployment. A production target that is not `READY` (the failed `ERROR` deployment observed on 2026-12-16) is never adopted as the anchor, even with anchor metadata, and never deleted by the tool; the maintainer deletes it in the dashboard (W4 dashboard settings below) and `audit` flags it until then. It uploads a fixed placeholder (pinned SHA-256, nothing about the app) with `--prod`, checks that it became the current production deployment holding every production hostname, and sweeps it. A mis-targeted preview from the anchor run is cleaned up only after its identity is verified. A failed check or sweep of a production placeholder requires dashboard review and blocks later uploads. Every later step requires the anchor to still be current production.
   - **CLI output** (69.2.0 native): a bare generated URL can appear on stdout. Human-readable progress rows use stderr, including `Production` or `Preview` and the unrelated `Inspect` and `Aliased` rows. The parser accepts the target's deployment row from either stream, including ANSI formatting and repeated identical URLs. Conflicting URLs, malformed deployment rows, a production alias in place of a generated URL or a failed process stop the upload flow. The generated hostname is used only for a team-scoped lookup, followed by project, run metadata, deployment ID, aliases and current production checks.
   - **Recover the first BAKA anchor attempt** (2026-12-17): CLI exit 0 and production progress rows show that an upload occurred. The original parser expected a bare stdout URL and stopped before verifying the anchor. On BAKA, run `node scripts/web-candidate.mjs audit` to confirm the exact unverified placeholder in the configured project. Review that deployment in the Vercel dashboard and delete that placeholder there before retrying. Run `node scripts/web-candidate.mjs delete` afterwards if an open incident is listed. That command verifies removal and closes the incident. The original attempt predates per-upload anchor incidents, so preflight is the check for an empty production target and inventory if there is no incident. Keep the local records for review. After both are empty, rerun `preflight` and `anchor` on the corrected checkout with the maintainer's confirmation. Continue to `shape` and `sentinel` after the new anchor's verification and sweep pass.
   - **Sentinel and upload rehearsal** (design section 7): checks that every staged byte matches the rehearsal generated from the random nonce, then uploads the W2 shape copy as a preview (metadata carries a digest of the nonce, never the nonce), records whether the upload was accepted (the 100 MB counting question) or rejected with the CLI's redacted message, checks identity, aliases and settings, sweeps every hostname of the sentinel, the anchor and production, and checks that the deployment's API record is refused without a token and that the dashboard inspector URL sends a cookie-free client to the login. Any failure deletes it. `sentinel-confirm` asks the maintainer to type the first 16 nonce characters seen in the dedicated, signed-in profile (positive control), then deletes the sentinel and verifies the deletion.
   - **Deploy**: refuses unless the deployment schema and file-tree shape are pinned; runs `check-package` (approval on `main` at the actual time, inputs, re-derived output, byte-for-byte rebuild), a fresh preflight, the anchor check and a completed sentinel less than two hours old, asks for the 12-character SHA, then checks the approval again and re-hashes the staged files immediately before `vercel deploy <.web-candidate/package> --prebuilt --environment preview --project <id> --meta atlasCandidate=<sha12> --meta atlasDeleteBy=<expiresOn> --meta atlasRun=<random> --non-interactive` (fixed arguments, CLI 69.2.0 only, inherited `PATH` and `HOME`, a tool-set `GIT_DIR` that disables Git discovery, token via `--token`, output redacted). `--verify`, `--env`, `--create-if-missing`, `--prod` and the other unsafe options are refused.
   - **Upload guard and incidents**: every upload carries a random per-run `atlasRun` value in its metadata, and an incident record (`.web-candidate/vercel/incidents/<kind>-<atlasRun>.json`) is written **before** the CLI starts. It is closed only on positive evidence: the deployment id was resolved and the local record written, or the run's deployment was deleted and the deletion verified, or its absence was verified. The id comes only from the lookup by the reported hostname, accepted only for the configured project, that hostname and this run's metadata, and never the anchor. If the lookup fails, times out or returns anything else, if the CLI fails or reports no single URL, or if the local record cannot be written, the run's deployment is found in the project's deployment list by its hostname and run metadata and removed if eligible for automatic cleanup; a deployment that serves the hostname without the run's metadata, an earlier run's candidate, an unknown deployment and the anchor are never touched. A crash, an unidentifiable deployment or an unverified deletion (also after a failed postflight, in `sentinel-confirm` or in `delete`) leaves the incident open; while any incident is open, `anchor`, `sentinel` and `deploy` refuse and `audit` flags it. `delete` retries the cleanup of every open incident and closes it only after verifying the removal; a malformed incident record also blocks.
   - **Re-checks after the typed confirmation**, immediately before the upload (the maintainer may have waited at the prompt): no open incident or live record, the approval on `main` at the actual time, a fresh preflight of every protection setting (dashboard confirmations of the same day are reused), the anchor still current production, the sentinel still under two hours old, the staged files and manifest unchanged. The sentinel re-checks incidents, settings, anchor and its staged copy the same way.
   - **Postflight** (also standalone): preview target, no production hostname or user alias, only generated `*.vercel.app` hosts, `READY`, prebuilt, not public (`/_src`), exact metadata, no functions, environment or Git source, no Shareable Link, access grant, invite or protection exception on any alias, the uploaded file list and SHA-1s equal to the manifest, settings and anchor unchanged, then the W2 anonymous sweep of every hostname plus the API and dashboard exposure checks. **Any failure deletes the deployment automatically** and verifies the deletion.
   - **Delete** (design section 11): never the anchor, never a production deployment this tool did not create as a preview. The API must confirm (`DELETED`), the deployment must then be gone (404), hold no alias, not be listed as live, the anchor must still be current, and an anonymous sweep of its URLs must see only refusals or 404. Anything else is reported and logged as **NOT VERIFIED** with the manual dashboard step, and an incident stays open until a later `delete` verifies the removal; a deletion is never recorded as verified without these checks. A deleted deployment stays restorable by the owner for up to 30 days (Security, Recently Deleted Deployments); record that date.
   - **Audit**: lists every live deployment and flags any without this tool's metadata, any production deployment other than the anchor, any candidate past its `atlasDeleteBy` date (expiry is not revocation: an expired approval only stops new deploys), any sentinel live for more than two hours, and a missing, unverified or failed-sweep anchor. Exit 1 on any flag.
   - **Device cleanup** (design section 12): after a verified deletion, records per device that site data, the service worker and storage were cleared in the dedicated profile and the profile deleted or kept for candidates only.
   - **Records** stay in `.web-candidate/vercel/` on BAKA: `preflight.json`, `anchor.json`, `sentinel-deployment.json`, `deployment-<sha12>.json`, `incidents/*.json` and the append-only `audit-log.jsonl`. They hold deployment ids and URLs, never the token (every text is redacted).
   - **Never used**: `vercel curl`, `vercel deploy --verify` (creates a bypass secret), promotion, redeploy, rollback, Shareable Links, the automation bypass secret, the Vercel MCP access tools, any API write except deleting one deployment.

   **Pinning the Vercel API schema (read-only, maintainer on BAKA).** Run in a clone of `main`; only `GET` requests, nothing is changed. The token stays in the shell (curl reads the header from standard input); `scripts/web-candidate-evidence.mjs` prints only the field names, types, booleans and documented enum values, with every identifier, name, host, number and secret map key removed. Share only its output, never the token or raw responses.

   ```sh
   printf 'Vercel token (hidden): ' >&2
   IFS= read -rs VERCEL_TOKEN && export VERCEL_TOKEN
   printf '\n' >&2
   P=<project id>                 # Project Settings > General
   T=<team id>                    # Team Settings > General (team_...); this project's accountId is a team id
   H=<production hostname>        # exactly as in target.json; one --expect host=... per hostname
   K=<firewall projectKey>        # exactly as firewallProjectKey in target.json: "$P#" and six letters (see below)
   get() { local path="$1" label="$2"; shift 2; printf 'Authorization: Bearer %s\n' "$VERCEL_TOKEN" | curl -sS --fail-with-body -H @- "https://api.vercel.com$path" | node scripts/web-candidate-evidence.mjs "$label" "$@"; }
   get "/v9/projects/$P?teamId=$T" project --expect projectId=$P --expect teamId=$T
   get "/v10/projects/$P/env?teamId=$T" env
   get "/v9/projects/$P/domains?teamId=$T" domains --expect projectId=$P --expect host=$H
   get "/v1/security/firewall/config?projectId=$P&teamId=$T" firewall --expect projectId=$P --expect teamId=$T --expect host=$H --expect firewallProjectKey=$K
   get "/v7/deployments?projectId=$P&limit=20&teamId=$T" deployments --expect projectId=$P --expect teamId=$T
   vercel --version
   unset VERCEL_TOKEN
   ```

   Every request is scoped with `teamId=$T`, as every request of the tooling is (the mocked API in `scripts/test-web-candidate-deploy.mjs` asserts it). The `--expect` values never appear in the output: the sanitizer adds `matches`, booleans only, comparing exactly (case-sensitive, no trailing dot) the project id and owning team (`project`), every domain's project and the exact host set (`domains`), the firewall `projectKey` (`projectId`: the exact project id, one `#` and six ASCII letters; `firewallProjectKey`: the whole key equals `$K`), `ownerId` and the exact set of hosts its active Deny rules match (`firewall`), and every listed deployment's project and owner (`deployments`). Redacted values are never assumed to match; preflight compares the live values again on every run. These pin the `settings` group.

   For the deployment pin, set `D` locally to the deployment ID reported by `anchor` or `sentinel`, and set `T` as above. Reuse the same `get` function while the deployment is live. Run the anonymous request separately, without the authorization header.

   ```bash
   get "/v13/deployments/$D?teamId=$T" deployment
   get "/v6/deployments/$D/files?teamId=$T" files
   get "/v2/deployments/$D/aliases?teamId=$T" aliases
   curl -sS -o /dev/null -w '%{http_code}\n' "https://api.vercel.com/v13/deployments/$D"
   ```

   After the sentinel deletion, repeat the team-scoped deployment GET and record its HTTP status. The sanitizer output describes shape only. File-tree prefix and UID-to-SHA-1 equality need separate local verification against the staged rehearsal, with only sanitized facts shared in the later PR.

   **Observed on 2026-12-16 (maintainer's summary, BAKA, CLI 69.2.0) and what it changed.** All five read-only requests succeeded once the firewall request used `/v1/security/firewall/config?projectId=` (`/config/active` returned 404). Project: `ssoProtection.deploymentType` `all`, `gitForkProtection` true, `protectedSourcemaps` true, `env` empty, `directoryListing` false, `accountId` a team id, a GitHub `link` with no deploy hooks, `oidcTokenConfig` enabled with issuer mode `team`, `hasDeployments` true, and one failed (`ERROR`) production deployment in `latestDeployments` and `targets.production` (Hobby, private, `aliasAssigned` null). Env: `envs` empty, `hiddenProductionEnvCount` a number (value not shared). Domains: one verified `*.vercel.app` domain, `redirect`, `gitBranch` and `customEnvironmentId` null, no next page. Firewall: `{"active":null,"draft":null,"versions":[]}`. Deployments: that one `ERROR` production deployment, `uid` and `id` both `dpl_`, `ownerId` and `team.id` both `team_`, `aliasAssigned` null, `isRollbackCandidate` false, no next page. The schema module and `scripts/test-web-candidate-deploy.mjs` were reconciled with these (endpoint, envelope, count, domain, team and failed-production checks; fixtures built from the summary only). With this state preflight fails on Trusted Sources (not reported, documented as on), then the Git link, then the empty firewall, which is correct.

   **Configured on 2026-12-16 (maintainer's second summary, BAKA, CLI 69.2.0) and what it changed.** The maintainer reports the W4 dashboard settings below as done: GitHub disconnected, the failed production deployment deleted, Vercel Authentication on All Deployments, Password Protection and Trusted IPs off, no automation bypass secret, Shareable Link, protection exception or OPTIONS Allowlist path, Protected Source Maps on, a published firewall Deny rule for the production hostname, and `trustedSources.enableVercelCiSameRepository` stored `false` by one manual `PATCH`, confirmed by a later `GET` (the open decision of step 4, taken by the maintainer). Reported results of the five read-only requests: project `hasDeployments` false, `latestDeployments` empty, `targets` `{}`, `link` absent, one top-level field printed as `<key 1>`; env `envs` empty, `hiddenProductionEnvCount` `0`, no `pagination`; domains one verified domain with `redirect`, `gitBranch` and `customEnvironmentId` null and `pagination.next` null; firewall `active` present, `draft` null, `versions` `[]`, `ips` `[]`, `changes` `[]`, `firewallEnabled` true, `updatedAt` a string, one rule `active` and `valid` true with `validationErrors` null, `mitigate.action` `deny` with `actionDuration`, `rateLimit` and `redirect` null, one condition `type` `host`, `op` `eq`, `value` a sanitized `*.vercel.app` host; deployments empty with `pagination.next` and `prev` null. Changes in this reconciliation (`scripts/web-candidate-vercel-schema.mjs`): the firewall `updatedAt` must be text (as the SDK documents and as reported), `version` a whole number, `id` text, `projectKey` exactly the configured `projectId` (missing, empty, non-text or another project fails; maintainer requirement 2026-12-16) and `ownerId` the configured `teamId`; `changes` a list; top-level firewall `conditions` must be absent or empty; an active `allow` or `bypass` entry anywhere (custom rules, `managedRules`, `crs`, `rulesets`) or `bypassSystem` fails; a Deny rule counts only with no `rateLimit`, `redirect` or `actionDuration`; mitigate, condition group, condition and IP entry fields outside the documented sets fail; a valid rule with validation errors fails; domain and deployment list `pagination` fields are checked. Regression fixtures for this configured state ("W4 configured state, 2026-12-16" in `scripts/test-web-candidate-deploy.mjs`) pass preflight, anchor and sentinel and keep the content deploy blocked. Nothing here is marked observed: the complete sanitized output did not reach the repository.

   **The `<key 1>` field.** The sanitizer redacts a field name with more than two digits or consecutive capitals, in case it is a secret or an identifier. The only documented project fields it redacted were `appliedCve55182Migration` and `gitLFS` (and, inside `ssoProtection`, `april2026SecurityIncidentMigrationAppliedFrom` and `cve55182MigrationAppliedFrom`), so the reported `<key 1>` is one of the first two or an undocumented field. The sanitizer now keeps exactly those documented names (`DOCUMENTED_KEYS`); every other such name and every key of a secret map (`protectionBypass`, `projects`, `oidcProviders`, `rulesets`, `customAllow`) is still redacted. The validators are unchanged on this point: `<key 1>` or any undocumented name still fails, so re-running the sanitizer shows which field it is, and an undocumented one needs review in a PR.

   **Firewall projectKey identity (maintainer's live diagnostic, BAKA, 2026-12-16, after PR #63).** All five team-scoped requests succeeded; the only failed identity check was `firewall.active.projectKey`: not equal to the project id (`exactMatch` false), 39 characters against 32, starting with the exact project id and containing it, then a literal `#` and six alphabetic characters (`suffixPattern` `#AAAAAA`). Team (`ownerId`) and hostname matches were `true`; `gitLFS` false (the earlier `<key 1>`), `hiddenProductionEnvCount` `0`, Trusted Sources CI access `false`, deployment list empty. Vercel documents `projectKey` only as a required string (REST API "Read Firewall Configuration" and "Read Project Firewall Configurations for a Team", `@vercel/sdk` 1.28.76), with no description of the composite or its suffix, so the suffix meaning is **not established** and is never inferred. One shared validator, `scripts/web-candidate-identity.mjs`, is used by the firewall checker (preflight, so audit and every upload) and by the sanitizer's `--expect` check: the key must be the exact configured `projectId`, exactly one `#`, and exactly six ASCII letters (`[A-Za-z]{6}`), with no other character, and, because the suffix is undocumented, it must also equal exactly the composite key pinned in the ignored `target.json` as `firewallProjectKey` (no `startsWith`, `includes` or case-folding). `firewallProjectKey` is optional in `target.json` so that `delete` and `device-cleanup` still run; `preflight` and `audit` refuse until it is pinned, refuse a malformed pin and refuse a live key that differs from it. To read the key on BAKA only (it is printed to the local terminal, never shared or committed; the snippet prints nothing unless the key has the validated format for `$P`):

   ```sh
   printf 'Authorization: Bearer %s\n' "$VERCEL_TOKEN" | curl -sS --fail-with-body -H @- "https://api.vercel.com/v1/security/firewall/config?projectId=$P&teamId=$T" |
     P="$P" node --input-type=module -e 'import {firewallProjectKeyProblem} from "./scripts/web-candidate-identity.mjs"; let t = ""; for await (const c of process.stdin) t += c; const k = JSON.parse(t)?.active?.projectKey; const p = firewallProjectKeyProblem(k, process.env.P); if (p) { console.error(p); process.exit(1); } console.log(k);'
   ```

   Copy the printed value into `target.json` as `firewallProjectKey` and pass it as `K` above. If Vercel later documents the suffix (for example as a stable environment or region code), a reviewed PR may replace the pin with that rule; until then a changed suffix stops preflight and needs a new pin from a fresh read. Regressions: "firewall projectKey identity" and "target.json firewallProjectKey" in `scripts/test-web-candidate-deploy.mjs` (wrong project ids, malformed separators, unexpected suffixes, extra characters, missing identifiers; team and hostname checks unchanged). Nothing is pinned by this change.

   **Settings evidence pinned on 2026-12-17 (BAKA, CLI 69.2.0).** The [five sanitized JSON responses](docs/release/vercel-evidence/2026-12-17/) are complete. The project confirms `gitLFS: false` and reports `perimeters: []`. Preflight accepts the new field only as an empty list. The committed-evidence test requires all five schemas to pass and every expected identity match to be present and true. The empty deployment inventory describes only that snapshot. Keep the deployment group and file-tree prefix and digest unpinned until the anchor and sentinel responses are reviewed. Unreported protection settings still require typed dashboard confirmations, including Shareable Links and Deployment Protection Exceptions. The live project reports the `security` object but omits `security.firewallBypassIps`, so the maintainer must still confirm the absence of System Bypass Rules.

   **Second BAKA anchor attempt (2026-12-18, native CLI 69.2.0).** The maintainer reported a private, prebuilt, instant-static production placeholder in `READY` / `PROMOTED`. It was manually removed after validation failed, and the reported audit had zero live deployments. The anonymous deployment lookup returned HTTP 403. The alias list reportedly contained one alias with no protection bypass. These observations do not pin the preview, alias, deletion or anonymous sweep contracts.

   - **Static build record.** SDK 1.28.76 names `lambdas[]` a partial representation of a Build and models function outputs separately. The official Build Output API examples put executable units in `.vercel/output/functions/*.func`. The pinned placeholder only stages `config.json` and `static/`. The validator allows one SDK-shaped root build record only on the instant-static production anchor, with `type: LAMBDAS`, `READY` / `PROMOTED`, explicit null `functions` and `routes`, entrypoint `.`, and empty `output`. Extra records, output, builders, services and undocumented record fields fail. The backend's internal reason for the record is unverified. Preview deployments retain the empty-lambda requirement. [SDK model](https://www.npmjs.com/package/@vercel/sdk/v/1.28.76) · [Vercel Build Output examples](https://github.com/vercel/examples/tree/main/build-output-api)
   - **Environment.** The SDK describes both `env` and `build.env` as string arrays. The CLI obtains its deployment and build variables from config or flags. The runner supplies neither and the settings snapshot reported no project variables. `autoExposeSystemEnvs: true` and the documented system variables make provider injection plausible. The counts of 31 and 140 do not identify the entries or prove their origin. Both scopes must remain empty under the validator. Before reviewing any exact allowlist, establish the complete entry formats and names separately for each scope, correlate them with the same project's scoped empty environment inventory and verify provider documentation or confirmation for every entry. If entries are opaque IDs, obtain a supported name and source mapping from Vercel. [Vercel system environment documentation](https://vercel.com/docs/environment-variables/system-environment-variables)
   - **Git metadata.** The published native CLI calls `git rev-parse --show-toplevel --abbrev-ref HEAD` from the deployment directory and can read the checkout's origin even when the Vercel Git link is absent. The runner gives only this child an explicit `GIT_DIR` pointing at a checked, nonexistent path outside the upload output. The local regression verifies that the same Git command fails inside a real checkout with this setting. The response must still match exactly the metadata the run set and contain no Git repository or source. Confirm this against the next authorized response before treating the behavior as proven on BAKA. [Native CLI 69.2.0 package](https://www.npmjs.com/package/@vercel/vc-native-linux-x64/v/69.2.0)

   **Read-only verification on BAKA.** Use a saved capture, or collect these responses while a separately authorized placeholder or sentinel exists. The removed placeholder may now return 404. Enter the exact ID from the local incident or deployment record. Use the staged directory for that same upload. For a sentinel, set `STAGED=.web-candidate/sentinel/.vercel/output` before the comparison. Run in Bash or zsh from the checkout root. Keep raw responses in the private directory and share only reviewed output.

   ```bash
   set +x
   set -o pipefail
   umask 077
   P=$(jq -er '.projectId' .web-candidate/vercel/target.json)
   T=$(jq -er '.teamId' .web-candidate/vercel/target.json)
   printf 'Local deployment ID: ' >&2
   IFS= read -r D
   STAGED=.web-candidate/vercel/anchor/.vercel/output
   printf 'Vercel token (hidden): ' >&2
   IFS= read -rs VERCEL_TOKEN
   printf '\n' >&2
   SNAPSHOT=$(mktemp -d)
   capture() {
     printf 'Authorization: Bearer %s\n' "$VERCEL_TOKEN" |
       curl -fsS -H @- "https://api.vercel.com$1" -o "$SNAPSHOT/$2.json"
   }
   capture "/v13/deployments/$D?teamId=$T" deployment &&
   capture "/v6/deployments/$D/files?teamId=$T" files &&
   capture "/v2/deployments/$D/aliases?teamId=$T" aliases &&
   capture "/v10/projects/$P/env?teamId=$T" env
   unset VERCEL_TOKEN
   # Stop here if any capture failed.
   curl -sS -o /dev/null -w '%{http_code}\n' "https://api.vercel.com/v13/deployments/$D"

   for label in deployment aliases env; do
     node scripts/web-candidate-evidence.mjs "$label" < "$SNAPSHOT/$label.json"
   done
   jq 'def entries:
         if type == "array" then map(
           if type == "string" and test("^[A-Za-z_][A-Za-z0-9_]*(=|$)") and (startswith("env_") | not)
           then {name: split("=")[0], assignment: contains("=")}
           else {opaqueType: type} end)
         else {shape: type} end;
       {runtime: (.env | entries), build: (.build.env | entries),
        metadataKeys: ((.meta // {}) | keys),
        gitSourcePresent: (.gitSource != null), gitRepoPresent: (.gitRepo != null),
        rootEntrypoint: (.lambdas[0].entrypoint == ".")}' "$SNAPSHOT/deployment.json"
   ```

   Review the name-only output locally, retaining scope, multiplicity and assignment form. Share documented provider names only, plus counts and the shape of opaque entries. Keep unknown names, all values, IDs and raw files private. The generic sanitizer truncates long arrays and cannot prove environment provenance. Compare the entire saved file tree with the original staged `.vercel/output`. The command checks every path, directory and UID, including `config.json` alongside `static/`. It reports a wrapper prefix only when the complete layout matches, and exits nonzero if any UID differs from the corresponding staged SHA-1.

   ```bash
   node scripts/web-candidate-file-evidence.mjs "$SNAPSHOT/files.json" "$STAGED"
   ```

   Preserve only reviewed match facts and sanitized shapes for the evidence PR. A 40-character UID alone is insufficient. Both deployment and file-tree gates remain unpinned. Human Atlas content deployment and public release remain blocked.

   **Production anchor comparison on 2026-12-19.** BAKA reported that all eight staged files, including `config.json` and `static/`, matched the complete remote inventory at `src/.vercel/output` and every UID matched the staged SHA-1. Static lambda validation passed. The response contained only `atlasAnchor` and `atlasRun` metadata and no Git source or repository metadata. The maintainer removed the placeholder and audit reported zero live deployments. The observed wrapper and UID behavior apply to this production placeholder. A complete sentinel or preview comparison against its own staged output is still needed before a separate pin. [Sanitized production anchor observation](docs/release/vercel-evidence/production-anchor-2026-12-19.md)

   **Environment evidence from the production anchor.** The scoped project inventory was empty and `hiddenProductionEnvCount` was zero. The complete runtime and build name lists contain 31 and 140 entries respectively. Public Vercel and tool sources explain many exact names. The values, provider origin and accessibility of the entries in this prebuilt response still need confirmation. The build list contains the documented OIDC token name and several key or encrypted-environment indicators. Both scopes must remain empty under the current gate. Assignments, malformed entries and duplicate names fail separately without printing names or values. [Name-only capture and source review](docs/release/vercel-evidence/production-anchor-2026-12-19-environment-review.md)

   On BAKA, use the private saved deployment response to produce the two complete name lists for local review. This command refuses an unexpected shape or duplicate and prints no assignment values.

   ```bash
   jq -e '
     def bare_names:
       if type == "array"
          and all(.[]; type == "string" and test("^[A-Za-z_][A-Za-z0-9_]*\\z"))
          and length == (unique | length)
       then sort else error("expected unique bare names in each scope") end;
     {runtime: (.env | bare_names), build: (.build.env | bare_names)}
   ' "$SNAPSHOT/deployment.json"
   ```

   For the next review, obtain an explicit Vercel explanation for each proposed name in its own scope and confirmation of whether the fields enumerate placeholders or accessible values. Verify that credential-bearing entries are absent or inert with no accessible values, and keep the scoped project environment inventory empty. Exact allowlists would then need separate approval for each scope and deployment kind. Share only reviewed names and value-free facts. Keep the production file-tree comparison separate from sentinel and preview evidence. Content deployment and public release remain blocked.

   **Bootstrap after `settings` is pinned (reviewed 2026-12-16).** With `settings` observed and `deployment` and the file tree not, `preflight`, `anchor`, `sentinel` and `sentinel-confirm` run, each with the maintainer's go; they need no evidence that can exist only after those uploads. The anchor and the sentinel are checked against the documented deployment shape and their file lists are not compared (`files: {compared: false}`, `deploymentEvidence: documented` in their records). If a real deployment response has an undocumented or missing field, the error names the fields only (never a value): a sentinel is deleted at once and verified; a placeholder anchor is not, because the tool never deletes a production deployment, so it stays (protected, denied by the WAF, placeholder only) behind an open incident that blocks every later step until the maintainer deletes it in the dashboard and `delete` verifies it gone (both tested). A reviewed PR then adds the fields and the step is repeated. The anchor is never deleted by the tool: a failed anchor sweep (for example an anonymous `200` for the deployment API record, which the SDK documents as a reduced public view) blocks every later step until a reviewed PR decides it. The dashboard confirmations typed before an anchor or sentinel upload are reused, the same UTC day, for the settings check right after it, so no confirmation is asked while a new deployment waits. The content `deploy` and `postflight` refuse until the `deployment` group is observed and the file tree prefix is pinned with `uid` confirmed as SHA-1, from the anchor's and the sentinel's responses, in a separate reviewed PR.

   **W4 dashboard settings (maintainer, vercel.com, in this order; the tooling changes no setting).** Each step is a project setting change, so each is the maintainer's to make; menu names are from Vercel's documentation as read on 2026-12-16 and may differ slightly on screen. Stop and report if a screen does not match.
   1. **Git:** Project > Settings > Git > Connected Git Repository > **Disconnect**. Afterwards the project response must have no `link`. Do not delete the GitHub repository's deployments or branches.
   2. **Failed production deployment:** Project > Deployments, open the `ERROR` production deployment, **⋯** > **Delete**, confirm. Do not promote, redeploy or roll back anything. If the dashboard refuses to delete the current production target, stop and report. Check Settings > Security > **Recently Deleted Deployments** shows it and note the date. Preview deployments, if any appear, are deleted the same way: the anchor needs a project with no live deployment.
   3. **Deployment Protection:** Project > Settings > **Deployment Protection**. Vercel Authentication on, scope **All Deployments**. Password Protection off (not offered on Hobby). Trusted IPs off (Enterprise only). **Protection Bypass for Automation**: no secret (delete any). **OPTIONS Allowlist** off, no path. **Deployment Protection Exceptions**: no domain. **Shareable Links**: none (revoke any). **Trusted Sources** > Vercel Projects shows only `(this project)` with the default rules (do not choose Customize), and **External Services** is empty.
   4. **Trusted Sources "Vercel CI same repository" (decided by the maintainer and done 2026-12-16 by one manual `PATCH`, confirmed by a later `GET`):** the API documents `trustedSources.enableVercelCiSameRepository` as on when not stored, and the Trusted Sources documentation describes no dashboard control for it. Look for one under Deployment Protection > Trusted Sources; if it exists, turn it off. If it does not, storing `false` takes a project write through the Vercel API (`PATCH /v9/projects/<id>` with `{"trustedSources": {"enableVercelCiSameRepository": false}}`), which this tooling never makes; whether to make that one write by hand is the maintainer's decision. Until the project response shows it stored and `false`, preflight refuses.
   5. **Firewall (WAF):** Project > **Firewall** > **⋯** > **Configure** > **Add New...** > **Rule**. Name `Deny production hostnames`; one **If** condition per production hostname, parameter **Hostname**, operator **Equals**, value the exact hostname from `target.json` (several hostnames: one condition each, joined with **OR**; no other condition in the rule, no negation); **Then** **Deny**; no persistent action needed. **Save Rule**, then **Review Changes** > **Publish**. Leave no unpublished change (the preflight refuses a pending draft). Add no Bypass rule and no IP rule. Then confirm no System Bypass Rule exists.
   6. **Other settings:** Settings > Environment Variables lists none (production included). Settings > Advanced: Directory Listing off. Protected Source Maps stays on. Domains: only the configured production hostnames, none redirecting or assigned to a branch.
   7. **Token and target:** create a short-lived token scoped to this team only, use it on BAKA only, and write `.web-candidate/vercel/target.json` with the project id, the team id (`team_...`, not `null`), the production hostnames and `firewallProjectKey` (the exact composite firewall `projectKey`, "Firewall projectKey identity" above).
   8. Collect the sanitized settings evidence with `--expect` and review the settings pin before any bootstrap upload.

   The maintainer reported the dashboard settings complete on 2026-12-16 and supplied the five sanitized responses on 2026-12-17. The exact next-stage commands are in step 4 above.

5. Web and Android candidates are independent: separate ledgers, separate state (`.web-candidate/` against `android/app/build/candidate/`), separate scripts. Each gate refuses a checkout holding the other's build state, so build them from separate fresh clones. `scripts/web-candidate.mjs` reuses only four pure helpers from `scripts/release-candidate.mjs` (`checkLockfile`, `modulesDigest`, `ORIGIN`, `FETCH_MAX_AGE`; their behaviour is asserted by the web tests) and never its `install`, `fetchApproval`, `verify` or `parseLedger`, which read `RELEASE-CANDIDATES.json` and write the Android state.

What does not unlock a web candidate: an environment variable (for example `VERCEL_ENV`, `CI` or any `*_BYPASS*` value), a command-line flag (the script accepts exactly one of `install`, `fetch`, `verify`, `package`, `check-package`, `shape` or a W3 command without arguments, or `sweep` and `sweep-sentinel` with bare https origins, and nothing else), a Vercel token (it only lets the W3 commands talk to Vercel after every gate passes), a file outside Git, an Android candidate approval or a public authorization. What a web candidate approval or package does not unlock: `build:release`, `build:vercel`, the public `web`, `android` or `ios` targets, `android:release`, the iOS copy hooks, the Android candidate gate, or any production deployment other than the placeholder anchor. The trust boundary and the branch protection requirements are those of section 2: the approval is only as trustworthy as `main`.

## 2b. Private Azure web candidate proposal

The [Azure App Service design](docs/release/AZURE-WEB-CANDIDATE-DESIGN.md) evaluates a Linux F1, Entra-protected alternative with BAKA-only ZIP publishing. The same-tenant identity denial test and harmless deployment rehearsal are pending. The [A1 local verification procedure](docs/release/AZURE-WEB-CANDIDATE-A1.md) covers the offline packager and loopback server. Azure publishing and content-bearing packages remain gated by later implementation and approval.

## 3. Checksums

Every APK handed to anyone, including the maintainer, is identified by commit and SHA-256.

- Producer: `sha256sum <file>.apk > <file>.apk.sha256` on the build machine, recorded in HANDOFF.md (private builds) or the release notes (public builds).
- Tester: `sha256sum -c <file>.apk.sha256` on Linux, `shasum -a 256 <file>.apk` on macOS, `Get-FileHash <file>.apk -Algorithm SHA256` in PowerShell. Compare all 64 characters.
- Signature: `apksigner verify --print-certs` must show the published certificate fingerprint. A matching checksum proves the file is the one published; the certificate proves who signed it and that updates will install over it.
- Candidates: the `.apk.sha256` and `.record.json` written by `npm run android:candidate` are the producer record. Copy commit, SHA-256, size and signer fingerprint into the ANDROID-VALIDATION.md "Signed candidates" table when acceptance is recorded.

Debug builds from different machines have different checksums (debug keys and archive timestamps differ). Release builds are compared by checksum only against the published file, not rebuilt.

## 4. Eventual GitHub publication

Only after the maintainer authorizes the `android` target for a specific commit, in a reviewed commit to RELEASE-AUTHORIZATION.json, with every pending item in RELEASE-AUTHORIZATION.md settled or explicitly waived in writing for the alpha.

1. Publish the **same bytes** that passed signed-candidate acceptance; do not rebuild. Copy the accepted candidate file to `human-atlas-0.1.0-alpha.apk` (renaming changes no byte), then check that `sha256sum` equals the SHA-256 in its `.record.json` and in the ANDROID-VALIDATION.md acceptance row, that `apksigner verify --print-certs` shows the recorded fingerprint, and that the commit in the record is the one the public `android` authorization names. Write the new `.sha256` file for the public name. The public `android` authorization is a separate maintainer commit to RELEASE-AUTHORIZATION.json; the candidate approval never stands in for it.
2. Tag the accepted commit on `main`: `v0.1.0-alpha` (annotated, by the maintainer).
3. Create a GitHub Release from that tag, marked **pre-release**, by the maintainer. Attach `human-atlas-0.1.0-alpha.apk` and `human-atlas-0.1.0-alpha.apk.sha256`. In the notes, copy the CHANGELOG.md section, the SHA-256 checksum, the signing certificate SHA-256 fingerprint, the minimum Android version (7.0, API 24), the privacy and educational notices (links to PRIVACY.md and DISCLAIMER.md) and the known limitations.
4. Move the CHANGELOG.md section from "Unreleased" to the version and date in the same or a following commit, and update README.md's install section to point at the release.
5. CI never builds, signs or uploads releases, and holds no signing secrets (ANDROID-BUILD.md). Publication is a manual maintainer step.

Withdrawing a release: mark the GitHub Release as withdrawn or delete its asset, and publish a note. Copies already downloaded keep working; a fix ships as a new version with a higher `versionCode`.

## Checks before any release step

Run from a clean checkout of the exact commit:

```sh
npm ci && npm run check && npm run build
node scripts/validate-provenance.mjs --release
node scripts/test-release-gates.mjs
node scripts/validate-release-authorization.mjs android   # fails until authorized, as intended
node scripts/test-release-signing.mjs
node scripts/test-candidate-gate.mjs        # --gradle with the Android toolchain
node scripts/test-web-candidate-gate.mjs
node scripts/validate-licenses.mjs --built
node scripts/test-licence-notices.mjs
```

and confirm all six hosted CI jobs (`validate`, `explorer`, `presentation`, `clinical`, `security`, `android`) are green on that commit.

## What no one other than the maintainer does

Changing RELEASE-AUTHORIZATION.json, RELEASE-CANDIDATES.json or WEB-CANDIDATES.json, generating or handling the permanent key, tagging, creating a GitHub Release, uploading an APK anywhere, deploying the web build, or merging into `main`.
