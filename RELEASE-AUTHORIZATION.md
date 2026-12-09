# Public release authorization

Content permission clearance does not authorize deployment. The step-by-step procedure (private candidates, signing, checksums, eventual GitHub publication) is in [RELEASE.md](RELEASE.md); this file holds the gates it relies on. A public release needs two independent gates:

1. **Content provenance.** `node scripts/validate-provenance.mjs --release` passes only when no row in [CONTENT-PROVENANCE.md](CONTENT-PROVENANCE.md) is unresolved. Since 2026-12-04 it passes (14 corpora, none unresolved). Those rows cover redistribution rights only.
2. **Maintainer authorization.** `node scripts/validate-release-authorization.mjs <web|android|ios>` passes only when [RELEASE-AUTHORIZATION.json](RELEASE-AUTHORIZATION.json) marks that target `authorized` with `approvedBy`, an ISO `approvedOn` date and a `scope` note. Every target is `blocked` by default. There is no environment-variable or command-line override.

## Where the gates run

| Path | Provenance | Authorization |
| --- | --- | --- |
| `npm run build:release`, `npm run build:vercel` (Vercel build command) | yes | `web` |
| `npm run android:release` and every Gradle task whose name contains "release" | yes | `android` (Gradle task `validateReleaseAuthorization`) |
| iOS Capacitor copy hooks (scripts/native-copy-before.mjs, scripts/package-native.mjs) | yes | `ios` |
| `npm run build`, `npm run android:sync`, `npm run android:debug`, CI engineering builds | no | no |

Gradle release tasks additionally depend on `validateReleaseSigning` (ANDROID-BUILD.md, "Release signing"), which runs after both gates. Configured signing never authorizes a release. Private signed-candidate testing and a proposed gate change for it, awaiting maintainer approval, are in [docs/release/SIGNED-CANDIDATE-PROPOSAL.md](docs/release/SIGNED-CANDIDATE-PROPOSAL.md).

Private engineering builds, debug APKs and all tests keep working without either gate. Engineering APKs must never be uploaded as public artifacts.

`node scripts/test-release-gates.mjs` (run in both CI workflows) checks that strict provenance passes, that an unresolved row still fails release and production Vercel builds, that every target stays blocked and that incomplete authorizations are refused, that each public path runs both gates before building, and that Vercel Git deployments are off. The Android CI job also confirms that `assembleRelease` depends on both Gradle gates (dry run, nothing is built) and that `validateReleaseAuthorization` fails.

## Authorizing a release (maintainer only)

Change a target only in a reviewed commit by the maintainer, after deciding on the pending items below. Example:

```json
"web": {"status": "authorized", "approvedBy": "Atul", "approvedOn": "2027-01-15", "scope": "web release of commit <sha> after medical review"}
```

Updating test-release-gates.mjs's expectation that targets are blocked is part of that same decision.

## Still pending before any public release

Medical and educator review (anatomy texts, clinical mappings, pathology summaries, remedy content, quiz), editorial review, listening review of the generated audio, design review and a trademark clearance search for the Human Atlas mark, physical-device testing (Android launcher and splash icons, WebView behaviour), and release signing review. None of these is claimed by the provenance records.

## Vercel

`vercel.json` sets `"git": {"deploymentEnabled": false}`, which turns off automatic Git deployments for every branch whose commit contains this file. Branches that do not yet contain it (for example `main`, last updated 2026-10-18) still use the old configuration, and the strict build gates block a build only once this commit is on that branch. To make sure nothing deploys, change these in the Vercel dashboard (project → **Settings**):

1. **Build and Deployment → Ignored Build Step:** set the behavior to **Don't build anything**. This cancels every Git-triggered build on every branch, including `main`, regardless of the files in the branch. (Canceled builds still count toward deployment quotas.)
2. **Git → Connected Git Repository:** optionally select **Disconnect** to stop all automatic deployments from GitHub entirely. Reconnect when a release is authorized.
3. **Git → Deploy Hooks:** delete any deploy hooks, since a hook can start a deployment without a push.
4. **Deployments:** review existing preview and production deployments; earlier deployments stay online until you delete them or remove their domains. Consider **Deployment Protection** (Vercel Authentication) for any that must remain.

When a web release is authorized, restore the Ignored Build Step to **Automatic** (or reconnect Git), set `deploymentEnabled` as needed, and authorize the `web` target.

Sources: [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration), [Vercel project settings: Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings), [Vercel Git settings](https://vercel.com/docs/project-configuration/git-settings), checked 2026-12-04.
