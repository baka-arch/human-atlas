# Public release authorization

Content permission clearance does not authorize deployment. The step-by-step procedure (private candidates, signing, checksums, eventual GitHub publication) is in [RELEASE.md](RELEASE.md); this file holds the gates it relies on. A public release needs two independent gates:

1. **Content provenance.** `node scripts/validate-provenance.mjs --release` passes only when no row in [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md) is unresolved. Since 2026-12-04 it passes (14 corpora, none unresolved). Those rows cover redistribution rights only.
2. **Maintainer authorization.** `node scripts/validate-release-authorization.mjs <web|android|ios>` passes only when [RELEASE-AUTHORIZATION.json](RELEASE-AUTHORIZATION.json) marks that target `authorized` with `approvedBy`, an ISO `approvedOn` date and a `scope` note. Every target is `blocked` by default. There is no environment-variable or command-line override.

## Where the gates run

| Path | Provenance | Authorization |
| --- | --- | --- |
| `npm run build:release`, `npm run build:vercel` (Vercel build command) | yes | `web` |
| `npm run android:release` and every Gradle task whose name contains "release" | yes | `android` (Gradle task `validateReleaseAuthorization`) |
| `npm run android:candidate` (Gradle release tasks with `-PatlasReleaseChannel=candidate` on the command line) | yes | private candidate only: an approval for the exact commit in RELEASE-CANDIDATES.json on `main` (Gradle task `validateCandidateAuthorization`); never `android`, `web` or `ios` |
| `node scripts/web-candidate.mjs install`, `fetch`, `verify` (W1), `package`, `check-package` (W2) and `deploy` (W3; refuses until the Vercel API schema is pinned from real responses) | `package` runs it again before building | private web candidate only: a preview approval of at most 14 days for the exact commit in WEB-CANDIDATES.json on `main`; never `web`, `android`, `ios`, production or an Android candidate |
| iOS Capacitor copy hooks (scripts/native-copy-before.mjs, scripts/package-native.mjs) | yes | `ios` |
| `npm run build`, `npm run android:sync`, `npm run android:debug`, CI engineering builds | no | no |

Gradle release tasks additionally depend on `validateReleaseSigning` (ANDROID-BUILD.md, "Release signing"), which runs after both gates. Configured signing never authorizes a release. Gradle also refuses to run any release task when one of its gates was excluded (`-x`).

## Private signed candidates

A private candidate is a release-signed APK for the maintainer's own devices (RELEASE.md, section 2; design in [docs/release/SIGNED-CANDIDATE-PROPOSAL.md](docs/release/SIGNED-CANDIDATE-PROPOSAL.md)). It has its own gate and never uses or changes the public targets above:

- Approvals are entries in [RELEASE-CANDIDATES.json](RELEASE-CANDIDATES.json), empty by default (blocked). Each names one full commit SHA, `target: "android-candidate"`, `approvedBy` (an `approvers` name), `approvedOn`, `scope`, `versionName` and `versionCode`. Any malformed entry rejects the file.
- Because a commit cannot contain its own SHA, `scripts/release-candidate.mjs` reads the approval from that file at `origin/<approvalBranch>` (`main` since 2026-12-11; the frozen `docs/human-atlas-technical-audit` is accepted only for commits made before the move, whose own copy names it), which must contain the commit being built, never from the commit itself. The local ref is used only after the build fetched it and found it equal to GitHub's tip, unchanged and less than two hours old. There is no environment, command-line or out-of-Git override.
- The build also needs strict provenance, exactly that commit checked out with no tracked, untracked or unexpected ignored file, a fresh `npm ci --ignore-scripts` from a registry-only, integrity-pinned lockfile whose installed contents are re-checked by Gradle, no pilot or Vite build settings, generated native inputs stamped for that commit, and valid release signing.
- Trust boundary, the GitHub branch protection the approval branch needs (a ruleset covering `main` and the frozen branch, active since 2026-12-11) and the move to `main`: RELEASE.md, section 2.
- `validate-release-authorization.mjs` does not know the `android-candidate` target and refuses it; a candidate approval leaves `android:release`, `build:release`, Vercel and iOS blocked.

`node scripts/test-candidate-gate.mjs` (validate workflow) checks these rules on fixture approvals in a temporary clone; with `--gradle` (Android workflow) it runs them through the real Gradle entry points with throwaway keys, without packaging an APK.

## Private web candidates

A private web candidate is one exact commit on a protected, maintainer-only Vercel preview (RELEASE.md, section 2a; design in [docs/release/WEB-CANDIDATE-DESIGN.md](docs/release/WEB-CANDIDATE-DESIGN.md)). The authorization step (W1), local packaging with an unauthenticated access sweep (W2) and the maintainer-run deployment tooling (W3) exist. W3 refuses to run until the Vercel API response schema is pinned from sanitized, read-only responses of the real project, and nothing has been deployed. It has its own gate, independent of the Android candidate gate and of the public targets:

- Approvals are entries in [WEB-CANDIDATES.json](WEB-CANDIDATES.json), empty by default (blocked). Each names one full commit SHA, `target: "web-candidate"`, `environment: "preview"` (production is refused), `approvedBy` (an `approvers` name, listed both on `main` and in the commit itself), `approvedOn`, `expiresOn` (1 to 14 days later; valid until `expiresOn` 00:00 UTC) and `scope`. Any malformed entry rejects the file.
- `scripts/web-candidate.mjs` reads the approval only from that file at `origin/main`, after `fetch` found it equal to GitHub's tip less than two hours earlier and unchanged since, and only when `main` contains the commit; never from the commit itself. There is no environment, command-line or out-of-Git override, and the script accepts no flags.
- The check also needs exactly that commit checked out with no tracked, untracked or unexpected ignored file (Android build directories included; a failed `git ls-files` fails the check), an effective fetch URL for `origin` (after `insteadOf` rewrites) that is exactly this GitHub repository, a fresh `npm ci --ignore-scripts` from the registry-only, integrity-pinned lockfile with unchanged installed contents, and no `ATLAS_*` or `VITE_*` settings.
- `validate-release-authorization.mjs` refuses the `web-candidate` target; a web candidate approval leaves `build:release`, `build:vercel`, `android:release`, iOS and the Android candidate gate blocked, and an Android candidate approval never satisfies the web candidate gate.

- `package` builds only after `verify` passes (and checks it again after the build), validates the output (licences, provenance, no pilot sign-in configuration, no secrets, no unexpected file, `sw.js` hashes) and stages a header-only Build Output directory with a manifest, size accounting and a candidate record inside `.web-candidate/`; `check-package` refuses changed files, configuration, inputs or approvals. `shape` writes a random-byte copy of the layout without approval and without application content. `sweep` and `sweep-sentinel` only send unauthenticated requests to the https origins given (RELEASE.md, section 2a, step 3).
- W3 (`preflight`, `anchor`, `sentinel`, `sentinel-confirm`, `deploy`, `postflight`, `delete`, `audit`, `device-cleanup`; RELEASE.md, section 2a, step 4) runs only on BAKA with a short-lived `VERCEL_TOKEN`. `deploy` re-runs `check-package` and the approval check immediately before the upload, deploys only `--environment preview`, and deletes the deployment automatically when any postflight or anonymous check fails. Only the placeholder anchor uses `--prod`; nothing promotes, changes a project setting or creates a bypass.

`node scripts/test-web-candidate-gate.mjs`, `node scripts/test-web-candidate-package.mjs`, `node scripts/test-web-candidate-sweep.mjs` and `node scripts/test-web-candidate-deploy.mjs` (validate workflow) check these rules on fixture approvals in a temporary clone, against local mock servers and against a mocked Vercel API and CLI, without contacting Vercel or GitHub.

Private engineering builds, debug APKs and all tests keep working without either gate. Engineering APKs must never be uploaded as public artifacts.

`node scripts/test-release-gates.mjs` (run in both CI workflows) checks that strict provenance passes, that an unresolved row still fails release and production Vercel builds, that every target stays blocked, that neither candidate ledger holds an approval, that no web candidate deployment command or Vercel API call exists yet and that incomplete authorizations are refused, that each public path runs both gates before building, and that Vercel Git deployments are off. The Android CI job also confirms that `assembleRelease` depends on both Gradle gates (dry run, nothing is built) and that `validateReleaseAuthorization` fails.

## Authorizing a release (maintainer only)

A candidate approval is not a public authorization. Change a target only in a reviewed commit by the maintainer, after deciding on the pending items below. Example:

```json
"web": {"status": "authorized", "approvedBy": "Atul", "approvedOn": "2027-01-15", "scope": "web release of commit <sha> after medical review"}
```

Updating test-release-gates.mjs's expectation that targets are blocked is part of that same decision.

## Still pending before any public release

Medical and educator review (anatomy texts, clinical mappings, pathology summaries, remedy content, quiz), editorial review, listening review of the generated audio, design review and a trademark clearance search for the Human Atlas mark, physical-device testing (Android launcher and splash icons, WebView behaviour), and release signing review. None of these is claimed by the provenance records.

## Vercel

`vercel.json` sets `"git": {"deploymentEnabled": false}`, which turns off automatic Git deployments for every branch whose commit contains this file. `main` contains it since the merge of PR #53 (`a650408`, 2026-12-11), and no Vercel build or deployment status was reported for that commit. Branches that do not contain it (for example `gh-pages` and branches cut from the old `main`) still use the old configuration, and the strict build gates block a build only on branches that contain them. A Vercel production deployment of the old `main` (`b76f3c6`, 2026-10-17) and the GitHub Pages copy on `gh-pages` (2026-09-21) predate the gates and may still be online; they are not releases. To make sure nothing deploys, change these in the Vercel dashboard (project → **Settings**):

1. **Build and Deployment → Ignored Build Step:** set the behavior to **Don't build anything**. This cancels every Git-triggered build on every branch, including `main`, regardless of the files in the branch. (Canceled builds still count toward deployment quotas.)
2. **Git → Connected Git Repository:** optionally select **Disconnect** to stop all automatic deployments from GitHub entirely. Reconnect when a release is authorized.
3. **Git → Deploy Hooks:** delete any deploy hooks, since a hook can start a deployment without a push.
4. **Deployments:** review existing preview and production deployments; earlier deployments stay online until you delete them or remove their domains. Consider **Deployment Protection** (Vercel Authentication) for any that must remain.

When a web release is authorized, restore the Ignored Build Step to **Automatic** (or reconnect Git), set `deploymentEnabled` as needed, and authorize the `web` target.

Sources: [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration), [Vercel project settings: Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings), [Vercel Git settings](https://vercel.com/docs/project-configuration/git-settings), checked 2026-12-04.
