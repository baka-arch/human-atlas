# Private web candidate: design and security review

Status: **design accepted in principle by the maintainer on 2026-12-13; steps W1 (authorization gate), W2 (packaging and access sweep) and W3 (deployment tooling, refusing until its Vercel API schema is pinned from real responses) implemented; W4 not started.** Nothing here is deployed, approved or authorized. `WEB-CANDIDATES.json` is empty, `RELEASE-AUTHORIZATION.json` keeps `web`, `android` and `ios` blocked, `RELEASE-CANDIDATES.json` and the Android candidate gate are unchanged, and no live Vercel setting was read or changed. Reviewed against `main` at `fc4c0e2`. Step W4 (section 16) waits for the maintainer's go; implementation status is in section 16.

Goal: let the maintainer open one exact, approved commit of the web app on a Vercel URL that only the maintainer can reach, to test it on real browsers and phones, without creating a public web release.

## 1. Maintainer decisions (2026-12-13)

1. Preview-only candidate deployments, plus a WAF custom rule that denies every request to the production hostnames.
2. Disconnect the GitHub repository from the Vercel project before any candidate deployment.
3. The old Vercel project has been deleted, its storage reclaimed, and GitHub Pages unpublished (maintainer's report). Remaining exposure is verified separately (section 10). Branches, including `gh-pages`, are never deleted automatically.
4. Maintainer-only access: no invited viewers, access grants, Shareable Links or bypass secrets.
5. Approvals live at most 14 days. Candidates are deleted after acceptance or expiry, whichever comes first.
6. No Pro plan for now. Vercel use must stay within the Hobby terms ("personal or non-commercial use"); commercial testing needs an appropriate plan.
7. Requirement 9 in full: unauthenticated access tests covering HTML, JavaScript, anatomy models, clinical datasets, service workers **and offline assets**. The wider asset and hostname coverage in section 9 is accepted.
8. Vercel credentials are short-lived, stored securely on BAKA only, and never in Git, CI or agent sessions.

## 2. Starting point (verified in the repository)

- `vercel.json`: framework `vite`, `installCommand: npm ci`, `buildCommand: npm run build:release`, `outputDirectory: dist`, `git.deploymentEnabled: false`; `scripts/test-release-gates.mjs` asserts the build command and the disabled Git deployments.
- `build:release` runs strict provenance and then `validate-release-authorization.mjs web`, which fails while `web` is blocked. The maintainer's first deployment failed there after provenance passed for all 14 corpora. This stays.
- The Android gate (`scripts/release-candidate.mjs`, `RELEASE-CANDIDATES.json`, `npm run android:candidate`) reads approvals only from GitHub's tip of `main`, never from the commit itself, and needs a clean exact-commit checkout and a fresh `npm ci --ignore-scripts`. Its ledger schema rejects unknown targets, so it cannot hold a web entry.
- The output is static: `index.html`; hashed JS and CSS under `/assets/` (the clinical, remedy, pathology and quiz datasets are bundled into these chunks); `/models/atlas.json`, `/models/body-*.bin` and `.bin.gz`, hard-linked again under `/models/<hash>/`; `/sw.js` (registered only in production on a secure origin; it caches the shell and the models for offline use); `manifest.webmanifest`, favicons, `/fonts/`, `LICENSE.txt`, `THIRD-PARTY-NOTICES.txt`, `ATTRIBUTION.md`, `ICON-LICENSE.txt`. No API routes or functions. Vite writes no source maps (`build.sourcemap` unset; none in the measured build).

## 3. Vercel behaviour the design relies on (official docs, checked 2026-12-12 and 2026-12-13)

| Topic | Documented behaviour |
| --- | --- |
| Protection scope | **All Deployments** with Vercel Authentication is available on every plan (since 2026-09-09) and protects production domains and generated URLs. Standard Protection leaves production domains public. API: `ssoProtection.deploymentType = "all"`. |
| Ways in besides the owner's login | Access grants (Hobby: one external user), Shareable Links (Hobby: one per account), Protection Bypass for Automation secrets, Trusted Sources, Deployment Protection Exceptions, OPTIONS Allowlist. `vercel curl` adds a bypass token; the Vercel MCP tool `get_access_to_vercel_url` creates a temporary Shareable Link. |
| Trusted Sources default | The project itself is always listed: production may call production, preview may call preview, and `development` may call preview "so the Vercel CLI works". Callers prove this with a Vercel-signed OIDC token. No other project or external service is trusted until added. |
| Changing protection | Applies to existing and future deployments. Disabling it makes every existing deployment public at once. |
| WAF | Custom rules run after Deployment Protection admits a request; Deny returns 403. Hobby: 3 custom rules, applied without a redeploy. |
| Logs and source | `/_src` and `/_logs` on any deployment URL or domain redirect to the Vercel dashboard and need a team login. Always on; cannot be disabled. |
| First deployment | The first deployment of a project is always production, even with `--target=preview`. A failed first deployment counts. **Deleted deployments do not count: if every deployment is deleted, the next one is "first" again.** |
| Promotion | "Promote to Production" on a preview rebuilds it with production variables and assigns the production domains. |
| CLI upload | Hobby: 100 MB of source files per CLI deployment, 15,000 files. |
| Deployments | Hobby: 100 per day, 1 concurrent. `vercel deploy --prebuilt` uploads `.vercel/output` without a remote build. |
| Storage | Hobby: 10 GB; above it deploys can be blocked and non-excepted deployments are deleted at once. |
| Retention | Hobby default 30 days for every state. Always kept: last 3 deployments, last 3 Ready production deployments, anything holding a production or custom alias. A deleted deployment returns 410 and stays **restorable for up to 30 days**. |
| Indexing | Vercel adds `X-Robots-Tag: noindex` to previews and to production deployments opened through their unique URL. |
| Terms | "You shall only use the Services under a Hobby plan for your personal or non-commercial use." |

Sources: [Deployment Protection](https://vercel.com/docs/deployment-protection), [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), [Bypass methods](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection), [Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources), [Shareable Links](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links), [Security settings](https://vercel.com/docs/project-configuration/security-settings), [Build features: special paths](https://vercel.com/docs/builds/build-features), [Environments](https://vercel.com/docs/deployments/environments), [changelog: All Deployments on every plan](https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan), [Limits](https://vercel.com/docs/limits), [Hobby plan](https://vercel.com/docs/plans/hobby), [vercel deploy](https://vercel.com/docs/cli/deploy), [Deployment Retention](https://vercel.com/docs/deployment-retention), [Deployment Storage](https://vercel.com/docs/deployment-storage), [Terms](https://vercel.com/legal/terms).

## 4. What "private" can and cannot mean here

The repository is **public**. Every source file, the clinical, remedy and pathology datasets in `app/`, the anatomy models in `public/models/`, the provenance records and `WEB-CANDIDATES.json` itself (approved SHAs, dates, project id) can already be read and built by anyone. A protected candidate therefore does not keep content secret. What it prevents is a **hosted, runnable copy** that the public could use, link to or mistake for a reviewed release while the medical, educator and editorial reviews are pending. Two consequences:

- Nothing secret may enter the repository or the build: no tokens, no Vercel OIDC tokens (`vercel env pull` writes them to `.env.local`, which is gitignored and rejected by the clean-checkout check), no deployment bypass values. Deployment URLs and the Vercel project id are not secrets, but they are kept out of Git anyway so the repository does not advertise targets; records in Git name the deployment id and hashes only.
- Threats below are about hosting and release, not about reading the source.

## 5. Threat model

Assets: the "nothing is released" status; the maintainer's Vercel account and token; test devices holding candidate data.

| # | Threat | Main controls |
| --- | --- | --- |
| T1 | The public, crawlers or anyone who learns a URL uses the candidate | All Deployments, verified with a sentinel before any content upload (section 7), and a full unauthenticated sweep after upload (section 9) |
| T2 | Protection is later lowered or disabled | Preview target (still protected under Standard); WAF Deny on production hostnames; 14-day lifetime; deletion procedure (section 11) |
| T3 | A bypass exists: Shareable Link, access grant, bypass secret, exception, OPTIONS allowlist, non-default Trusted Source | Fail-closed settings preflight before and after upload (section 8); agents and helpers that create bypasses are forbidden |
| T4 | An unapproved deployment: push, fork pull request, deploy hook, dashboard redeploy or promote, agent | Git disconnected; Git Fork Protection kept on as a second layer; no hooks; `build:release` still blocks `web` on any remote build; deploys only from BAKA |
| T5 | Wrong bytes: other commit, dirty tree, tampered `node_modules`, `ATLAS_*` or `VITE_*` settings | Same source, install and fetch checks as the Android gate; package only the `dist` of that run; compare Vercel's file list with the local manifest |
| T6 | The candidate becomes production (first-deployment rule, `--prod`, Promote) | Production anchor established before any content (section 6); wrapper refuses production; postflight checks target and aliases and deletes on mismatch; WAF Deny |
| T7 | A candidate approval is taken for a public authorization, or the two candidate gates mix | Separate ledger and target; `validate-release-authorization.mjs web-candidate` exits 2; each gate ignores the other's ledger; tests |
| T8 | Content outlives the approval: deployment still online, 30-day restorable copy, cached copies on devices | Expiry is not revocation (section 11); deletion and verification procedure; dedicated test profiles with mandatory cleanup (section 12) |
| T9 | Stolen Vercel token | Short-lived token on BAKA only; never in Git, CI or agent sessions |

Out of scope, as for Android: whoever controls BAKA or the Vercel account can bypass local checks.

## 6. Recommended mechanism

**Local, exact-commit, prebuilt deployment to a protected preview, approved in a separate ledger.**

1. **Ledger `WEB-CANDIDATES.json`**, empty by default, with the Android ledger's rules: read only from GitHub's tip of `main` (fetched and compared less than two hours before the deploy), never from the commit being deployed; the tip must contain the commit; any malformed entry rejects the file; only the maintainer edits it, together with the expected list in `scripts/test-web-candidate-gate.mjs`.

   ```json
   {"commit": "<full 40-character SHA>", "target": "web-candidate", "approvedBy": "Atul",
    "approvedOn": "2027-01-10", "expiresOn": "2027-01-24", "environment": "preview",
    "scope": "private protected preview, maintainer only, not a web release"}
   ```

   `expiresOn` must be at most 14 days after `approvedOn`; `environment` may only be `"preview"`. The Vercel project id lives in the local, untracked deploy configuration on BAKA, not in Git.
2. **No changes to the Android gate.** `scripts/release-candidate.mjs`, `RELEASE-CANDIDATES.json`, `scripts/test-candidate-gate.mjs` and the Gradle gates are not edited and keep their 67 test cases. The new `scripts/web-candidate.mjs` may import helpers that `release-candidate.mjs` already exports and that do not read the Android ledger (`checkLockfile`, `modulesDigest`, `install`, `ORIGIN`, `FETCH_MAX_AGE`); everything ledger-specific (parse, fetch of the approval branch, verify) is written separately in the web script. No shared-module refactor.
3. **Command** `npm run web:candidate`, run from a fresh clone of `<X>` on BAKA:
   provenance `--release` → `install` → web `fetch` → web `verify` (also refuses an expired approval) → `vite build` → `package` → `preflight` → `deploy` → `postflight` → `sweep`.
   - `package` writes `.vercel/output` (Build Output API v3): `static/` is `dist` unchanged; `config.json` adds only headers (`X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer`). It records a manifest of every file (path, bytes, SHA-1, SHA-256). Vercel never runs `build:release`, so the public gate is neither used nor weakened.
   - `deploy` runs `vercel deploy --prebuilt --target=preview --meta atlasCandidate=<sha12>` with the short-lived token, after the maintainer types the 12-character SHA. It accepts no extra arguments and never `--prod`.
   - `postflight` reads the deployment through the API and deletes it immediately if its target is not preview, if it has any alias other than its generated URLs, or if the file list or hashes differ from the manifest.
   - The record `web-candidate-<sha12>.record.json` stays on BAKA: commit, approval commit, lockfile and `node_modules` digests, manifest hash, deployment id and URLs, settings snapshot, sweep result, `deleteBy` (the earlier of `expiresOn` and acceptance), acceptance pending.
4. **Production anchor (first-deployment risk).** Before any application content is uploaded, `web-candidate anchor` makes sure the project can never treat a candidate as its first deployment:
   - Preflight reads the project's deployments. If the project has **no** deployment (none ever, or all deleted), the content `deploy` refuses to run.
   - `anchor` is the only command allowed to create a production deployment, and it uploads only a fixed placeholder (one page that says nothing about the app, plus the sentinel paths of section 7) whose hash is pinned in the script. It deploys with `--prod`, and postflight checks that it holds the production alias.
   - Vercel never deletes the deployment that holds the production alias, so the anchor stays and later deployments without `--prod` are previews. The deletion procedure never deletes the anchor. Behind the WAF rule the production hostnames return 403 anyway.
   - Each content deploy re-checks that the anchor is still the current production deployment; otherwise it stops.
5. **No environment-variable bypass.** No variable, flag or file outside Git unlocks the gate. The Vercel token is a credential and grants nothing by itself. `VERCEL_AUTOMATION_BYPASS_SECRET`, `vercel curl`, the Vercel MCP `get_access_to_vercel_url` and `web_fetch_vercel_url` tools, Shareable Links and agent-browser sign-ins are never used. Authenticated checks are the maintainer's own browser and the read-only API.

Rejected: a remote Vercel build (sees the commit only through platform variables, needs Git connected, and a commit can rewrite its own `vercel.json`); a web target in `RELEASE-CANDIDATES.json` (changes the Android parser); `web: authorized` with a narrow scope (that is the public gate); Password Protection or Trusted IPs (not on Hobby).

## 7. Verifying protection before any content upload

1. **Settings preflight** (section 8) passes.
2. **Production anchor** exists (section 6, step 4); on a fresh project it is created now, from the placeholder only.
3. **Sentinel preview.** `web-candidate sentinel` deploys, by the same `deploy` path, an output with a random 32-byte nonce in `index.html`, `sw.js`, `manifest.webmanifest`, `assets/x.js`, `models/x.bin`, `models/x.bin.gz` and `x.map`, and no application content.
4. **Upload-size rehearsal** in the same step: the sentinel also carries a shape copy of the real output (section 14), random bytes with the same file sizes, paths and duplicate pattern, so the 100 MB limit is tested without uploading content.
5. **Unauthenticated probe** (section 9 rules) of every hostname the API lists for the sentinel and the anchor, and of the production hostnames: the nonce never appears.
6. **Positive control.** The maintainer opens the sentinel in a logged-in dedicated profile and sees the nonce, proving the probe would catch a leak.
7. **Freshness.** Content may be uploaded only if steps 1 to 6 passed less than two hours earlier; preflight runs again immediately before `deploy` and again in `postflight`. The sentinel is then deleted (section 11).

The probe runs on BAKA from a client with no Vercel cookies (Node `fetch`, `redirect: "manual"`, no cookie jar), and as a manual second check from a phone on mobile data in a private tab. The cloud container cannot do it: its proxy refuses `*.vercel.app`.

## 8. Settings preflight (fail closed)

The preflight uses a read-only token and pins the exact API response shape for this project. Field names are confirmed during W3 by recording the real response (read-only) for the maintainer to review; until then the check is unimplemented and the gate cannot run.

- **Required present and equal:** `ssoProtection.deploymentType == "all"`; production domains list; WAF rule present and active (Deny on production hostnames); Git repository disconnected; Git Fork Protection on.
- **Required present and empty:** automation bypass secrets, Deployment Protection Exceptions, OPTIONS Allowlist, Shareable Links, granted external access, deploy hooks, project environment variables, password protection, trusted IPs.
- **Trusted Sources:** accepted only when it equals the documented platform default exactly: the project itself with production → production, preview → preview, development → preview, no other project, no external service, no custom self rules. That default is a platform rule, not an added bypass: a caller still needs a Vercel-signed OIDC token for this project, which only the account owner can obtain (for example through `vercel env pull`), and the project has no functions that could forward one. It is recorded in every snapshot. Anything else (another project, an external service, a changed self rule) is an effective bypass and fails. Optionally the maintainer can remove the development → preview row; the preflight then expects that exact shape instead.
- **Missing, null, unknown or differently typed fields fail.** A missing field is never read as "protected" or as "no bypass". Any API error, permission error or unexpected response stops the run. If a setting cannot be read from the API at all (for example Shareable Links or access grants), the run stops and asks the maintainer to confirm it in the dashboard and record the confirmation with a date in the local record; the confirmation is valid for that run only.
- Behavioural tests (sections 7 and 9) prove anonymous denial; the settings check proves the absence of credentialed bypasses. Both are required; neither stands in for the other.

## 9. Unauthenticated access test plan

`web-candidate sweep <url>...` against every hostname of the deployment, the anchor and the production hostnames:

- **Paths:** every file in the local manifest (all model chunks and `.gz` variants under both `/models/` and `/models/<hash>/`, every hashed asset, therefore every clinical dataset chunk), plus `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`, `/favicon.svg`, `/favicon-180.png`, `/favicon-512.png`, `/fonts/InterVariable-latin.woff2`, `/fonts/Inter-LICENSE.txt`, `/LICENSE.txt`, `/THIRD-PARTY-NOTICES.txt`, `/ATTRIBUTION.md`, `/ICON-LICENSE.txt`, `/models/atlas.json`, every offline-shell path listed in `sw.js`, `/assets/<chunk>.js.map` for each chunk, `/_src`, `/_logs`, `/_vercel/insights/script.js`, `/_vercel/speed-insights/script.js`, `/robots.txt`, `/api/`, `/api/x`, `/.well-known/`, an unknown path, encoded and trailing-slash variants.
- **Methods and headers:** `GET`, `HEAD`, `OPTIONS` with CORS preflight headers, `POST`; `Range: bytes=0-15`; `Accept: text/html` and `*/*`; `Service-Worker: script` (as a browser sends for `sw.js`); an invalid `x-vercel-protection-bypass` header and query value; `x-vercel-set-bypass-cookie`; an empty `_vercel_share` query; an invalid `x-vercel-trusted-oidc-idp-token`; plain `http://` (may only redirect to `https://`).
- **Cache check:** each path again after the maintainer's authenticated profile fetched it, so the CDN is shown never to serve cached content anonymously.
- **Pass:** every response is 401, 403, 410 or a redirect whose `Location` is on `vercel.com`; no body contains the nonce, any manifest file's bytes or hash, the model hash directory name or a hashed asset name; no `Set-Cookie` grants access. `/_src` and `/_logs` must redirect to the Vercel login.
- **Fail:** any 2xx, 206 or 304, any other redirect target, or any match. A failure deletes the deployment through the API at once and stops.
- **Inspection endpoints:** with the token, confirm that the deployment's API record and file list are only reachable authenticated (an anonymous `api.vercel.com/v13/deployments/<id>` request must be refused), and that the dashboard inspector URL redirects to login in a cookie-free client.
- **Positive and integrity checks** (dedicated profile only): the app loads, the service worker installs, an offline reload works, and the API file list equals the manifest.
- **Checker tests** (CI, no Vercel): a local mock server imitates a protected deployment and several leaking ones (200 page, 206 range, 304, open `OPTIONS`, open `.map`, open `sw.js`, foreign redirect), and the sweep must fail on each leak.

## 10. Remaining exposure from older copies (separate check)

Reported by the maintainer: old Vercel project deleted, storage reclaimed, GitHub Pages unpublished. Not verified here: the container's proxy blocks `*.vercel.app`, `baka-arch.github.io` and the GitHub Pages API. The `gh-pages` branch still exists in the repository and a GitHub deployment record for `github-pages` (2026-09-21) remains in history; neither is deleted by this work. Check, from a cookie-free client on BAKA, that the former Vercel hostnames (including `human-atlas-seven.vercel.app`) and the GitHub Pages URL no longer serve the app, and record the date and results. Because the old Vercel project was deleted, the current project may be new: its first deployment rules apply (section 6, step 4).

## 11. Approval expiry is not revocation

- **Expiry** (`expiresOn`) is checked only by `verify`: after it, the gate refuses new deployments of that commit. It does nothing to a deployment that already exists.
- **Revocation** is deleting the deployment. Removing the ledger entry in a later commit stops future deployments; it does not remove the current one either.
- Deadline: delete by `deleteBy` in the record (the earlier of acceptance and `expiresOn`). `web-candidate audit` lists every deployment with `atlasCandidate` metadata and flags any past its deadline; the maintainer runs it at least weekly while candidates exist.

Deletion and verification procedure (maintainer, on BAKA):

1. `web-candidate delete <deployment id>`: deletes through the API (`vercel remove <id> --yes` is equivalent). It refuses to delete the anchor.
2. Verify through the API that the deployment is deleted and holds no alias, and that the anchor is still current production.
3. Run `sweep` against the deleted URLs: every path must return 401, 403, 404 or 410 with no content.
4. Check **Security → Recently Deleted Deployments**: the entry is listed and **restorable for up to 30 days** (only the owner can restore it). Record that date; there is no documented way to end the recovery period early on Hobby.
5. Clean every test device (section 12).
6. Mark the record deleted with date and results, and fill the acceptance row in the web validation table.

## 12. Downloaded content and the offline cache

Content that a browser has already downloaded **cannot be revoked remotely**. Deleting the deployment does not remove the service worker, Cache Storage, IndexedDB, local storage or HTTP cache on a device. A service worker whose update check gets 401 or 410 keeps its existing cached copy and keeps serving it offline from that origin. Each deployment URL is immutable, so no later "kill switch" deployment can reach it.

Options evaluated:

| Option | Effect | Verdict |
| --- | --- | --- |
| Candidate build without the service worker | No persistent offline copy; but the bytes differ from the release build and offline behaviour, a release requirement (requirement 9 and AGENTS.md), goes untested | Rejected as the default |
| `Clear-Site-Data` sent before deletion | Clears only devices that visit again in time | Not sufficient on its own |
| **Dedicated test profiles with mandatory cleanup** | Keeps the release bytes and tests offline; candidate data stays in a known, disposable place | **Recommended** |

Procedure: use a dedicated browser profile on BAKA (for example a separate Chrome profile named "Atlas candidate") and, on phones, a separate browser or profile used only for candidates; never the everyday profile. Before deletion: open DevTools → Application → **Clear site data** (includes the service worker and Cache Storage), or on Android site settings → **Clear & reset**; confirm in `chrome://serviceworker-internals` and the Application panel that no registration or storage remains for the candidate origin; then delete the profile when testing ends. Record per device in the acceptance row. Downloads or screenshots made during testing are the maintainer's to delete.

## 13. Protected preview versus protected production

| | Protected preview (chosen) | Protected production |
| --- | --- | --- |
| URLs | Generated deployment URL only | Also the production hostnames and any future custom domain |
| If protection drops to Standard | Still protected | Public at once |
| Promotion | Possible by hand (rebuilds with production settings); the wrapper never does it; the WAF rule blocks production hostnames | It already is production |
| Retention | 30 days unless among the last 3; deleted by hand earlier | Kept while it holds the production alias |
| Service worker | Scoped to a throwaway origin | Would register on the origin future public users share |

## 14. Limits and retention, measured

Measured on 2026-12-13 from a clean `vite build` of `dd0a067` (same application tree as `main` `fc4c0e2`), Node 22.23.5:

| Measure | Bytes | MB | MiB | Files |
| --- | --- | --- | --- | --- |
| All files, duplicates counted (apparent) | 190,129,378 | 190.1 | 181.3 | 89 |
| Unique files (by inode and by SHA-1, identical) | 97,626,505 | 97.6 | 93.1 | 59 |
| Source maps | 0 | | | 0 |

- The 30 duplicates are the model files under `/models/<hash>/` (hard links in `dist`). Vercel's CLI client (`@vercel/client` 19.1.0, `utils/hashes.js`) groups files by SHA-1 and uploads each unique file once, listing all its paths, so about **97.6 MB is transferred**. Whether Vercel's 100 MB Hobby limit counts unique bytes (2.4 MB margin) or every path (190 MB, over the limit) is **not documented**; hard-link deduplication is not assumed. The sentinel step (section 7) uploads a shape copy with random bytes to find out before any content goes up. `--archive=tgz` packs with `tar-fs` and is measured the same way if needed.
- If the shape copy fails or the margin is under 5 MB, the options are a separately reviewed change to the output layout (for example serving models from one path only), or a paid plan. Files must not be dropped only for the candidate, because the tested bundle must equal the release bundle.
- Files: 89, far under 15,000. Build minutes: none (prebuilt). Deployments: about three per session (sentinel, candidate, occasionally anchor), far under 100 per day.
- Storage: about 0.1 GB per candidate (0.2 GB if Vercel stores every path) against 10 GB; deleted deployments stop counting at deletion.
- Retention: previews are deleted after 30 days unless among the last 3 deployments; the anchor is kept while it holds the production alias; deletion leaves a 30-day restorable copy.
- Bandwidth: about 98 MB per cold load against 100 GB per month.

## 15. Remaining uncertainties

1. How Vercel counts the 100 MB limit for duplicated paths (measured in the sentinel step).
2. Exact Vercel API field names and whether every protection setting (Shareable Links, access grants, Trusted Sources, exceptions, WAF rules) is readable with a token; unreadable ones need a dated dashboard confirmation per run.
3. Whether the current Vercel project already has a deployment (the failed initial one) and whether it is new after the old project's deletion; this decides whether the anchor must be created first.
4. Exact anonymous responses (401 page versus redirect) for static paths, `OPTIONS` and deleted deployments; the sweep accepts only the closed set in section 9.
5. Live state of the former Vercel hostnames and GitHub Pages (section 10).
6. Whether the Hobby terms cover the maintainer's private testing is the maintainer's judgment (decision 6).

## 16. Implementation steps (each needs the maintainer's go)

| Step | Scope | Contacts Vercel? |
| --- | --- | --- |
| W1 | `WEB-CANDIDATES.json` (empty), `web-candidate.mjs` ledger parse, fetch and verify (with expiry), `test-web-candidate-gate.mjs`, cross-gate refusals, `test-release-gates.mjs` additions, docs. No edit to the Android gate files. | No |
| W2 | `package` (Build Output API, headers, manifest), `sweep`, mock-server tests, shape-copy generator | No |
| W3 | `preflight` (pinned response shape, fail closed), `anchor`, `sentinel`, `deploy`, `postflight`, `delete`, `audit`, with mocked API tests; one read-only API response recorded by the maintainer to pin field names | Read-only, by the maintainer |
| W4 | Maintainer on BAKA: Git disconnect and WAF rule, exposure check (section 10), anchor if needed, sentinel and shape copy, probe; then an approval PR for one exact SHA, candidate deploy, acceptance, deletion and device cleanup | Yes, maintainer only |

### Implementation status

| Step | Status |
| --- | --- |
| W1 | **Implemented** (branch `feat/web-candidate-authorization`, maintainer go 2026-12-13). `WEB-CANDIDATES.json` (empty, approvers `["Atul"]`, `approvalBranch` fixed to `"main"`); `scripts/web-candidate.mjs install`, `fetch` and `verify` only (no other command or flag); `scripts/test-web-candidate-gate.mjs` in the validate workflow; `scripts/test-release-gates.mjs` additions; RELEASE.md section 2a, RELEASE-AUTHORIZATION.md, AGENTS.md, HANDOFF.md. No Android gate file changed, no npm script added, nothing contacts Vercel. |
| W2 | **Implemented** (maintainer go 2026-12-14). `scripts/web-candidate-package.mjs` (`package`, `check-package`, `shape`) and `scripts/web-candidate-sweep.mjs` (`sweep`, `sweep-sentinel`), run through `scripts/web-candidate.mjs`; tests `scripts/test-web-candidate-package.mjs` (temporary clone, real build, fixture approvals) and `scripts/test-web-candidate-sweep.mjs` (local mock deployments) in the validate workflow. No Vercel API or CLI call, no token, no deploy, no approval, no npm script; Android gate, signing, Gradle and application files unchanged. Procedure: RELEASE.md section 2a, step 3. |
| W3 | **Implemented** (maintainer go 2026-12-15). `scripts/web-candidate-deploy.mjs` (`preflight`, `anchor`, `sentinel`, `sentinel-confirm`, `deploy`, `postflight`, `delete`, `audit`, `device-cleanup`), `scripts/web-candidate-vercel-schema.mjs` (pinned shapes, fail-closed checkers), `scripts/web-candidate-evidence.mjs` (sanitizer for the maintainer's read-only evidence), tests `scripts/test-web-candidate-deploy.mjs` (mocked API and CLI) in the validate workflow. **No live call was made**: every shape comes from Vercel's documented API and every command refuses until the maintainer's sanitized read-only responses pin it (RELEASE.md section 2a, step 4). No deployment, Vercel setting change, approval or authorization. |
| W4 | Not started; needs the maintainer's go. |

W1 decisions made while implementing, within section 6:

- **Lifetime.** An approval is valid from `approvedOn` 00:00 UTC until `expiresOn` 00:00 UTC; `expiresOn` must be 1 to 14 days after `approvedOn`, so the window is never longer than 14 days. `approvedOn` more than 36 hours ahead is malformed (as in the Android ledger), and `verify` refuses an approval before its `approvedOn`.
- **Ledger shape.** The file mirrors the Android ledger (`policy`, `approvalBranch`, `approvers`, `approvals`), but `approvalBranch` may only be `"main"` (no frozen-branch history to honour). The candidate commit must contain its own `WEB-CANDIDATES.json` listing the approver, so commits made before W1 can never be web candidates.
- **Reused helpers, checked before importing.** `checkLockfile`, `modulesDigest`, `ORIGIN` and `FETCH_MAX_AGE` are pure and are imported; the web tests assert the behaviour relied on (two-hour window, origin pattern, lockfile refusals, digest determinism and sensitivity). `install` from `release-candidate.mjs` was **not** imported, contrary to the list in section 6 step 2: it runs the Android source check, which parses `RELEASE-CANDIDATES.json`, allows the Android signing variables and Android build directories, and writes its record to `android/app/build/candidate/`. The web script has its own `install`, source check (all `ATLAS_*` and `VITE_*` refused; only `node_modules`, `dist/`, `.web-candidate/`, `tsconfig.tsbuildinfo` and `__pycache__/` ignored files allowed) and state directory `.web-candidate/` (gitignored).
- **Origin (maintainer review of PR #56, 2026-12-13).** The web gate checks the effective fetch URL after `url.*.insteadOf` rewrites (`git remote get-url`, cross-checked with `git ls-remote --get-url`) against the exact repository `baka-arch/human-atlas`, not only the GitHub host, and requires exactly one configured origin URL. Ignored-file enumeration fails closed when `git ls-files` fails. The Android gate's host-only rewrite check is left unchanged, as decided for W1.
- **Isolation.** Each gate refuses a checkout holding the other's state, so web and Android candidates are built from separate fresh clones; this is tested in both directions.

W2 decisions made while implementing, within sections 6, 7, 9 and 14:

- **Where the output lives.** The Build Output API v3 directory is `.web-candidate/package/.vercel/output` (sentinel: `.web-candidate/sentinel/.vercel/output`), inside the gate's ignored state, so the W1 rule that refuses `.vercel/` at the repository root (it may hold `project.json` or pulled OIDC tokens) stays unchanged. W3's deploy step points the CLI at that directory.
- **What "dist of that run" means.** `package` deletes `dist/`, runs `vite build` itself with only `PATH` and `HOME` (no `NODE_OPTIONS`, proxy, `ATLAS_*`, `VITE_*` or Vercel value), and runs `verify` before and after; HEAD, the tree and the recorded `node_modules` digest must be unchanged by the build. A failed `package` leaves no staging behind.
- **Validation is closed-world.** The allowed file set is derived from the commit itself: tracked `public/` files (byte-identical), `index.html`, `sw.js` (whose embedded hashes must match every listed file and whose release id must recompute), the chunks `sw.js` lists, and one model directory named from the public models. Anything else fails. Content scans refuse the pilot sign-in configuration, private keys, tokens, JSON Web Tokens and Vercel bypass or OIDC strings; the existing `validate-release-models`, `validate-content-sources --built` and `validate-licenses --built` run on the same output.
- **`config.json`** is fixed text: one route adding the two headers with `continue: true`, then `{"handle": "filesystem"}`. `check-package` refuses any other configuration and any `functions/` or other entry next to `static/`. Whether Vercel serves this exactly as intended is confirmed by the W4 positive control.
- **Size.** Measured at `0f4ad8b` (application unchanged since `dd0a067`): 90 files with `config.json`, 190,129,640 bytes with duplicate paths, 97,626,767 unique, 30 duplicated model paths (92,502,873 bytes). The unique margin is 2,373,233 bytes, **under the 5 MB threshold of section 14**, so `package` flags it; deciding between a reviewed layout change and another plan stays with the maintainer after the W4 shape rehearsal. Unique bytes over 100 MB or more than 15,000 files fail.
- **Shape copy without approval.** It keeps only paths, sizes and the duplicate pattern (checked equal) and verifies that no shaped file equals a real one; the nonce starts every file long enough to hold it. It still requires a clean, freshly installed checkout.
- **Sweep closed set.** Pass: 401, 403, 410, or a redirect to exactly `https://vercel.com/login` or `/sso-api` (no subdomain or other host; plain `http://` may also upgrade to exactly the same URL over https); `/_src` and `/_logs` must redirect there; deleted mode (for section 11, step 3) also accepts 404. Only `_vercel_sso_nonce` may be set as a cookie. Content markers (nonce, file hashes, whole-file bodies, 48-byte middle slices, also in headers such as `ETag`) always fail; name markers (model hash directory, hashed chunk names) fail unless the request named them, so a login redirect that echoes the requested URL is not a leak. Bodies are decoded before inspection. Every manifest file gets `GET`, `HEAD` and `Range`; the entry page, worker, manifest, catalogues, one chunk of each model kind on both paths, one script, one stylesheet, one map, `/_src`, `/_logs` and the unknown path get all fourteen variants. The real Vercel responses (status for static paths, `OPTIONS`, deleted deployments, cookie names) are pinned in W4; until then any difference fails closed.
- **Left to W3:** the anonymous `api.vercel.com/v13/deployments/<id>` and dashboard-inspector checks (they need the deployment id), deleting a deployment whose sweep fails, the authenticated API file-list comparison, and deploy freshness.

W2 hardening after the maintainer's review of PR #60 (2026-12-15):

- **Login destination.** The first version accepted any `*.vercel.com` host, which is not evidence of authentication protection (Vercel hosts other pages on subdomains). `LOGIN_POLICY` now allows only `https://vercel.com` with path `/login` or `/sso-api`, validates the raw header before and after parsing, and requires any URL inside the query to name the swept host. `/login` and `/sso-api` are assumptions from the documented behaviour; W4 records the real redirects for each path, method and variant and pins or corrects them. 26 negative cases cover subdomains, `vercel.app`, trailing dot, look-alikes, userinfo, ports, http, relative and protocol-relative targets, fragments, backslashes, non-ASCII, dot segments and foreign continuation URLs.
- **Time.** `package` and `check-package` take an injectable `clock` and judge approval lifetime and fetch freshness (two hours) against it at each decision point: before the build, right after it and immediately before the record is written (`check-package`: at the start and after its rebuild). Tests use a simulated clock and a fetch recorded at simulated times, so they are deterministic whatever the real time is.
- **Package integrity.** See RELEASE.md section 2a, step 3 for what `check-package` re-derives and the local trust boundary: a record, manifest and staged tree edited consistently are caught by independent validation from the commit and by the byte-for-byte rebuild. Not detectable: an attacker who can also change the scripts, `node_modules` with its digest record, or the Git objects.

W3 decisions and findings while implementing, within sections 6 to 12 (2026-12-15):

- **Source of the schema.** The container cannot reach vercel.com. The shapes were read from Vercel's own generated SDK, `@vercel/sdk` 1.28.76 on npm (`src/models/*`, generated from Vercel's OpenAPI description), and the help text of the CLI, `vercel` 69.2.0 on npm. That is documentation, not observation. `EVIDENCE` in `scripts/web-candidate-vercel-schema.mjs` has two groups, `settings` (project, environment variables, domains, firewall, deployment list) and `deployment` (one deployment, file tree, aliases, deletion), both `documented`; every W3 command refuses until `settings` is `observed`, and `deploy` until `deployment` and the file-tree shape (`prefix`, `uidIsSha1`) are too. The anchor and sentinel, which carry no application content, may run with the documented `deployment` shape (any mismatch deletes them) so that their real responses pin that group before any content is uploaded. A group becomes `observed` only in a reviewed PR with the maintainer's sanitized evidence.
- **Unknown fields fail.** Top-level project and deployment fields outside the documented lists, and any extra field in the security objects, stop the run: an undocumented field may be a new access path. Vercel adding fields will therefore stop the tool until the list is reviewed; that is intended.
- **Trusted Sources differ from the design's assumption.** The documented shape is `{enableVercelCiSameRepository, oidcProviders, projects}`, and `enableVercelCiSameRepository` ("allow same-team Vercel CI access to preview and production deployments built from the CI run's repository") is documented as **enabled when not stored**. The preflight therefore requires it stored and `false`, and no projects or OIDC providers. How the "self" default of section 8 appears is not documented, so any project entry fails until a real response shows it. W4 likely needs this setting turned off explicitly (maintainer's decision; nothing was changed).
- **Where bypasses appear.** Project level: `protectionBypass` (automation, integration and app bypass secrets, whose map keys are the secrets themselves; never printed), `passwordProtection`, `trustedIps`, `optionsAllowlist`, `security.firewallBypassIps`. Per alias (`GET /v2/deployments/<id>/aliases`): `protectionBypass` entries with scope `shareable-link`, `user` (access grant), `email_invite` and `alias-protection-override` (Deployment Protection Exception). All must be empty.
- **Anonymous API view.** The SDK documents a reduced public view of `GET /v13/deployments/<id>` for anonymous callers. Section 9 expects a refusal, so an anonymous 200 fails (and deletes the deployment) until the maintainer reviews the real behaviour; the accepted statuses (`EVIDENCE.anonymousApiStatuses`, now 401, 403, 404) are pinned in W4.
- **CLI flags.** CLI 69.2.0 documents `--environment <ENV>` and `--prod`, not `--target`, so previews use `--environment preview`; `--project <id>` deploys without linking (no `.vercel/project.json`), `--non-interactive` prevents prompts, the token goes through the documented `--token` option (visible to the local process list while the CLI runs; BAKA is single-user), and the CLI version is pinned. `--verify` is refused because the CLI documents that it creates the automation bypass secret when protection answers 401 or 403. Whether `--prebuilt` accepts the staged directory without `builds.json` or a link is only known after the W4 sentinel.
- **Current production.** `readySubstate: PROMOTED` stays after a newer deployment takes production, so the current production deployment is read from the project's `targets.production.id`; the anchor check compares that id and the anchor's metadata.
- **Deletion scope.** The tool deletes only through `DELETE /v13/deployments/<id>`, never the anchor and never a production deployment it did not create as a preview. A candidate or sentinel that somehow became production is deleted at once (its content must come off), and the anchor check then fails until the maintainer reviews the project.
- **Records.** W3 keeps its own records in `.web-candidate/vercel/` and leaves the W2 record unchanged (its schema still says "not deployed"), so `check-package` keeps working before every deploy.
- **Cleanup gap and incidents (hardening before merge, 2026-12-15).** Between a successful CLI upload and the local record there was a window in which a failed or malformed id lookup left a deployment unrecorded and uncleaned, and a sentinel whose CLI call failed was recorded as deleted without verification. Now an incident record is written before every sentinel or candidate upload and closed only on a resolved and recorded deployment or a verified removal; each upload carries a random `atlasRun` metadata value so that recovery (deployment list, exact project, reported hostname and run metadata) can never match the anchor, an earlier run or a foreign deployment; a lookup that fails is not trusted for content, so the run's deployment is deleted rather than adopted; any unverified cleanup keeps the incident open, which blocks anchor, sentinel and deploy until `delete` verifies the removal. Recovery relies on the deployment list's `url` being the bare hostname and on `meta` being listed, both documented only; they belong to the `settings` evidence group.
- **Re-checks after confirmation.** The typed confirmation can wait indefinitely, so incidents, approval (at the actual time), every protection setting, the anchor, sentinel freshness and the staged bytes are checked again after it, immediately before the upload.
- **Limits.** The automatic deletion can itself fail (network, API error); that is reported as NOT VERIFIED and logged, never assumed. Deleted deployments stay restorable by the owner for 30 days; content already on a device is only removed by the device cleanup procedure. The local trust boundary of W2 applies: someone who controls BAKA, its scripts or the Vercel account can bypass every local check.
- **Reconciliation with observed evidence (2026-12-16).** The maintainer's summary of five read-only responses showed the firewall endpoint was wrong (`/config/active` returned 404; `/v1/security/firewall/config` returned `{"active":null,"draft":null,"versions":[]}`), a team-owned project, a GitHub link, and a failed (`ERROR`) production deployment. The preflight now reads the config envelope and fails on no published configuration or a pending draft, requires `hiddenProductionEnvCount` 0, verified non-redirecting domains and the configured team, and asks for a dated dashboard confirmation for each protection field the response omits, plus Shareable Links and Deployment Protection Exceptions. A non-`READY` production target is never the anchor, and the anchor needs a project with no live deployment. `settings` stays unpinned until the complete sanitized output after the W4 dashboard steps; see RELEASE.md section 2a.

