# Private web candidate: design and security review

Status: **proposal only (2026-12-12)**. Nothing here is implemented, deployed, approved or authorized. `RELEASE-AUTHORIZATION.json` keeps `web`, `android` and `ios` blocked, `RELEASE-CANDIDATES.json` (Android) is unchanged, and no Vercel setting was read or changed for this review. Reviewed against `main` at `fc4c0e2`.

Goal: let the maintainer put one exact, approved commit of the web app on a Vercel URL that only the maintainer can open, to test it on real browsers and phones, without creating a public web release.

> **Requirement 9 was cut off** in the maintainer's request after "service workers and". This design assumes it also covers the web manifest, icons, fonts, licence/attribution files, source maps, API or function routes, unknown paths and every Vercel hostname of the deployment. The maintainer should add anything missing (section 8).

## 1. Starting point (verified in the repository)

- `vercel.json`: framework `vite`, `installCommand: npm ci`, `buildCommand: npm run build:release`, `outputDirectory: dist`, `git.deploymentEnabled: false`. `scripts/test-release-gates.mjs` asserts the build command and the disabled Git deployments.
- `build:release` runs strict provenance and then `validate-release-authorization.mjs web`, which fails while `web` is blocked. That is why the maintainer's first Vercel deployment failed after provenance passed for all 14 corpora. This is correct and must stay that way.
- The Android candidate gate (`scripts/release-candidate.mjs`, `RELEASE-CANDIDATES.json`, `npm run android:candidate`) reads approvals only from the tip of `origin/main` (compared with GitHub less than two hours before the build), never from the commit itself. It requires a clean exact-commit checkout and a fresh `npm ci --ignore-scripts` from an integrity-pinned lockfile. Its schema rejects the whole file on any unknown key or target, so it cannot hold a web entry without changing Android code.
- The build output is static: `index.html`, hashed JS and CSS under `/assets/` (the clinical, remedy, pathology and quiz datasets are bundled into these chunks), `/models/atlas.json`, `/models/body-*.bin` and `.bin.gz` (also hard-linked under `/models/<hash>/`), `/sw.js` (registered only in production on a secure origin), `manifest.webmanifest`, favicons, `/fonts/`, `LICENSE.txt`, `THIRD-PARTY-NOTICES.txt`, `ATTRIBUTION.md` and `ICON-LICENSE.txt`. There are no API routes or functions, and Vite emits no source maps by default (`build.sourcemap` is unset).
- Sizes measured earlier: tracked source 100.2 MiB, `dist` about 91.8 MiB of unique content (181 MiB apparent because of hard links), `public/models` 89.5 MiB.

## 2. Vercel facts that drive the design (official docs, checked 2026-12-12)

| Topic | Current documented behaviour |
| --- | --- |
| Protection scope | **All Deployments** with Vercel Authentication is available on every plan, including Hobby (changelog 2026-09-09). It protects production domains and generated URLs. **Standard Protection** leaves production domains public. API value: `ssoProtection.deploymentType = "all"`. |
| Who gets in | Logged-in users with project access, users granted through an access request (Hobby: one external user per account), holders of a **Shareable Link** (Hobby: one per account), requests with a **Protection Bypass for Automation** secret, callers listed in **Trusted Sources**, domains in **Deployment Protection Exceptions** (free on all plans since 2026-09), and `OPTIONS` requests to paths in the **OPTIONS Allowlist**. Every one of these must stay empty. |
| Unauthenticated request | Redirect to Vercel login; the auth cookie is valid for one URL only. |
| Changing protection | Applies to existing and future deployments. Disabling it makes **all existing deployments public** at once; re-enabling keeps earlier visitors' cookies valid. |
| WAF | Custom rules run **after** Deployment Protection admits a request; a Deny rule returns 403. Hobby: up to 3 custom rules, applied without a redeploy. |
| CLI upload | Hobby: 100 MB of source files per CLI deployment, 15,000 files (`--archive=tgz` for more files). |
| Deployments | Hobby: 100 per day, 1 concurrent, 45 min build. The first deployment of a new project is always production. `vercel deploy --prebuilt` uploads `.vercel/output` without a remote build; `vercel redeploy` reuses prebuilt output. |
| Storage | Hobby: 10 GB Deployment Storage; above it deploys can be blocked and unprotected-by-exception deployments are deleted immediately. |
| Retention | Hobby default 30 days for canceled, errored, preview and production. Always kept on Hobby: last 3 deployments, last 3 Ready production deployments, anything with a production alias or custom alias. Deleted deployments return 410 and stay **restorable for up to 30 days**. |
| Terms | "You shall only use the Services under a Hobby plan for your personal or non-commercial use." (Terms, section 4). |

Sources: [Deployment Protection](https://vercel.com/docs/deployment-protection), [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), [Bypass methods](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection), [Shareable Links](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links), [changelog: All Deployments on every plan](https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan), [Limits](https://vercel.com/docs/limits), [Hobby plan](https://vercel.com/docs/plans/hobby), [vercel deploy](https://vercel.com/docs/cli/deploy), [Deployment Retention](https://vercel.com/docs/deployment-retention), [Deployment Storage](https://vercel.com/docs/deployment-storage), [changelog: Hobby retains fewer deployments](https://vercel.com/changelog/hobby-projects-now-retain-fewer-deployments-to-free-up-storage), [Terms](https://vercel.com/legal/terms).

## 3. Threat model

Assets: unreleased content whose medical, educator and editorial reviews are still pending; the integrity of the "nothing is released" status; the maintainer's Vercel account and token.

| # | Threat | Main control in this design |
| --- | --- | --- |
| T1 | The public, crawlers or anyone who learns or guesses a URL reads the candidate | All Deployments protection, verified with a sentinel before content is uploaded (section 5), plus an unauthenticated sweep of every file after upload (section 7) |
| T2 | Protection is lowered later (Standard, disabled) and the candidate becomes public | Preview target only, so Standard still protects it; WAF Deny rule for production hostnames; short approval expiry; delete after acceptance |
| T3 | A bypass path exists: shareable link, automation secret, exception, trusted source, OPTIONS allowlist, access grant | Read-only API preflight refuses any of them, before and after upload |
| T4 | Something deploys without approval: a push, a fork pull request on this **public** repository whose commit edits `vercel.json`, a deploy hook, a dashboard redeploy, an agent | Disconnect the Git repository from the Vercel project (only a project setting can stop a commit's own `vercel.json` from re-enabling builds); `build:release` still fails on `web`; no hooks; deploy only from the maintainer's machine |
| T5 | The wrong bytes are deployed (another commit, dirty tree, tampered `node_modules`, pilot `ATLAS_*` or `VITE_*` settings) | Reuse the Android candidate's source, install and fetch checks; package only `dist` built in that run; compare the uploaded file list and hashes with the local manifest |
| T6 | The candidate is promoted or becomes production (CLI `--prod`, dashboard "Promote", first-deployment rule) | Wrapper only ever passes the preview environment, refuses `--prod`, checks the created deployment's target and aliases through the API and deletes it on any mismatch; WAF Deny on production hostnames |
| T7 | A candidate approval is mistaken for a public authorization, or the Android and web gates leak into each other | Separate ledger and target; `validate-release-authorization.mjs` refuses `web-candidate`; each gate refuses the other's ledger; tests for all three |
| T8 | Leftover copies: deleted deployments restorable for 30 days, the older public copies (`b76f3c6` production on Vercel, `gh-pages`) | Deletion recorded with date; only the maintainer can restore; the sweep also probes the existing production domain; `gh-pages` removal stays the maintainer's separate step |
| T9 | Stolen Vercel token on the build machine | Personal token with a short expiry, kept outside Git, never in CI; same trust boundary as the Android signing key |

Out of scope, as for Android: someone who controls the maintainer's computer or Vercel account can bypass every local check.

## 4. Recommended mechanism

**A local, exact-commit, prebuilt deployment to a protected preview, approved in a separate ledger.**

1. **Ledger `WEB-CANDIDATES.json`** (new, empty by default), same rules as the Android ledger: read only from the tip of `origin/main` after `fetch` matched GitHub, never from the commit being deployed; that tip must contain the commit; any malformed entry rejects the file; only the maintainer edits it, with the expected list in a new `scripts/test-web-candidate-gate.mjs` in the same commit. Proposed entry:

   ```json
   {"commit": "<full 40-character SHA>", "target": "web-candidate", "approvedBy": "Atul", "approvedOn": "2027-01-10",
    "expiresOn": "2027-01-24", "environment": "preview", "vercelProject": "<prj_ id>",
    "scope": "private protected preview, maintainer only, not a web release"}
   ```

   `expiresOn` (at most 14 days after `approvedOn`) and `vercelProject` are new compared with Android; `environment` may only be `"preview"`.
2. **Gate code.** Move the shared ledger and source checks of `scripts/release-candidate.mjs` into a module parameterised by ledger file and target, with the Android command, its outputs and its 67 test cases unchanged. Add `scripts/web-candidate.mjs` with `verify`, `package`, `preflight`, `deploy`, `postflight`, `sweep` and `sentinel`.
3. **Command** `npm run web:candidate`, run only from a fresh clone of `<X>` on the maintainer's computer:
   provenance `--release` → `install` → `fetch` → `verify` (web ledger) → `vite build` → `package` → `preflight` → `deploy` → `postflight` → `sweep`.
   - `package` writes `.vercel/output` in Build Output API v3 form: `static/` holds `dist` unchanged, and `config.json` adds only headers (`X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer`). It records a manifest of every file (path, bytes, SHA-1 and SHA-256). Vercel never runs `build:release`, so the public `web` gate is neither used nor weakened.
   - `deploy` runs `vercel deploy --prebuilt --environment=preview --meta atlasCandidate=<X>` with the token from the environment or a gitignored file. It never accepts `--prod`, `--target=production`, aliases or extra arguments. It asks the maintainer to type the 12-character SHA before uploading.
   - `postflight` reads the new deployment through the API and deletes it at once if its target is not preview, if it has any alias other than its generated URLs, or if its file list or hashes differ from the manifest.
   - It writes `web-candidate-<sha12>.record.json` (commit, approval commit, lockfile and `node_modules` digests, manifest hash, deployment id and URLs, settings snapshot, sweep result, acceptance pending).
4. **No environment-variable bypass.** No variable, flag or file outside Git unlocks the gate. `VERCEL_TOKEN` is a credential, like the signing passwords, and grants nothing on its own. `VERCEL_AUTOMATION_BYPASS_SECRET`, `vercel curl` and similar helpers that create or use bypass secrets are never used. Authenticated checks go through the maintainer's browser and the read-only Vercel API.

Rejected alternatives: a remote Vercel build of the commit (the build sees the commit only through Vercel-provided variables, the Git connection must stay on, and a commit can rewrite its own `vercel.json`); a web target in `RELEASE-CANDIDATES.json` (changes the Android parser and couples the ledgers); `web: authorized` with a narrow scope (that is the public gate); a password or IP allowlist (not on Hobby).

## 5. Verifying protection before any content upload

1. **Settings preflight (read-only API).** Requires `ssoProtection.deploymentType == "all"` and refuses any automation bypass secret, Shareable Link, Deployment Protection Exception, Trusted Source, OPTIONS allowlist entry, granted external access, deploy hook, connected Git repository (recommended) or project environment variable. It records the production domains and existing deployments. The exact API field names must be confirmed against the REST reference during implementation; unknown or missing fields fail closed.
2. **Sentinel deployment.** `web-candidate sentinel` deploys, by the same `deploy` path, a prebuilt output with one random 32-byte nonce in `index.html`, `sw.js`, `manifest.webmanifest`, `assets/x.js`, `models/x.bin` and `x.map`, and no application content. No approval is needed because it holds nothing to protect.
3. **Unauthenticated probe** of every hostname the API lists for the sentinel (generated URL, project alias, any branch alias) and of every production domain: section 7's checks; the nonce must never appear.
4. **Positive control.** The maintainer opens the sentinel URL in a logged-in browser and confirms the nonce. This proves the probe would have seen a leak.
5. **Freshness.** Content may be uploaded only if 1 to 4 passed less than two hours earlier and `preflight` passes again immediately before `deploy`, then once more in `postflight`. The sentinel is then deleted.

Independence: the probe runs from a client with no Vercel cookies (Node `fetch` with `redirect: "manual"`, no cookie jar) on the maintainer's computer, and, as a manual second check, from a phone on mobile data in a private tab. The cloud container cannot be used: its proxy refuses `*.vercel.app`.

## 6. Protected preview versus protected production

| | Protected preview (recommended) | Protected production |
| --- | --- | --- |
| URLs | Generated deployment URL only (no Git branch alias from a detached CLI deploy) | Also takes the production domain (`human-atlas-seven.vercel.app`) and any future custom domain |
| If protection drops to Standard | Still protected | **Public immediately**: the release the gates exist to prevent |
| Effect on older copies | None; the old `b76f3c6` production stays as it is (protected by All Deployments) | Replaces the old production deployment, but at the most-shared URL |
| Promotion risk | Can be promoted by hand; the wrapper never does it and the WAF rule blocks production hosts | It already is production |
| Retention | Deleted after 30 days unless among the last 3 deployments; delete by hand after acceptance | Never deleted while current production; last 3 Ready production kept |
| Service worker | Scoped to a throwaway origin | Registers on the production origin, which later public users will share |

Recommendation: **preview only**, plus one WAF custom rule that denies every request to the production hostnames (optional for the maintainer, it also takes the old pre-gate production copy offline).

## 7. Controls against automatic deployment, promotion and accidental release

- Keep `git.deploymentEnabled: false` and `build:release` in `vercel.json` (tests already assert both).
- **Disconnect** the GitHub repository in Vercel project settings. With Git connected, a fork pull request can carry its own `vercel.json`; dashboard-only settings such as Ignored Build Step may be overridden by a commit's `vercel.json` (to be confirmed). The prebuilt CLI path does not need Git.
- No deploy hooks, Shareable Links, exceptions, trusted sources, bypass secrets or OPTIONS allowlist; preflight enforces this.
- WAF Deny rule on production hostnames (recommended).
- Never deploy from CI; CI holds no Vercel token. Agents may implement and test the gate with mocks, never deploy.
- `test-release-gates.mjs` additionally asserts `WEB-CANDIDATES.json` approvals `[]` by default, that `web` stays blocked, and that `validate-release-authorization.mjs web-candidate` exits 2.
- After acceptance or expiry, delete the deployment; record the deletion date. Revoking an approval is a later commit that removes the entry.

## 8. Unauthenticated access test plan

`scripts/web-candidate.mjs sweep <url>...`, run against every hostname of the deployment and every production domain:

- **Paths:** every file in the local manifest (so every model chunk, `.gz` variant, hashed asset and both model directories), plus `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`, `/favicon.svg`, `/favicon-180.png`, `/favicon-512.png`, `/fonts/InterVariable-latin.woff2`, `/LICENSE.txt`, `/THIRD-PARTY-NOTICES.txt`, `/ATTRIBUTION.md`, `/ICON-LICENSE.txt`, `/models/atlas.json`, `/assets/<each chunk>.js.map`, `/robots.txt`, `/api/`, `/api/x`, `/_vercel/insights/script.js`, `/.well-known/`, an unknown path, encoded and trailing-slash variants.
- **Methods and headers:** `GET`, `HEAD`, `OPTIONS` (with CORS preflight headers), `POST`; `Range: bytes=0-15`; `Accept: text/html` and `*/*`; an invalid `x-vercel-protection-bypass` header and query value; `x-vercel-set-bypass-cookie`; an empty `_vercel_share` query; `http://` (must only redirect to `https://`).
- **Cache check:** repeat each path after the maintainer's authenticated browser has fetched it, to show the CDN never serves cached content to an unauthenticated client.
- **Pass:** every response is 401, 403 or a redirect whose `Location` is on `vercel.com`; no body contains the nonce (sentinel) or any manifest file's bytes or SHA-256, the model hash directory name or a hashed asset name; no `Set-Cookie` grants access.
- **Fail:** any 2xx, 206 or 304, any other redirect target, or any match. A failure triggers an immediate API delete and stops the run.
- **Positive and integrity checks:** in the maintainer's browser, the app loads, the service worker installs and an offline reload works; the API file list equals the manifest. Afterwards clear that origin's site data on test devices.
- Unit tests for the sweep use a local mock server that imitates a protected deployment and several leaking ones (200 page, 206 range, 304, open `OPTIONS`, open `.map`, redirect to another host), so CI can prove the checker fails on every leak without contacting Vercel.

## 9. Limits and retention

- **Upload size is the tightest limit.** About 91.8 MiB of unique output is about 96.3 MB, under Vercel's 100 MB Hobby CLI limit by roughly 4 MB if the CLI counts each unique file once. Whether it uploads hard-linked duplicates (`/models/` and `/models/<hash>/`) once, and whether `--archive=tgz` changes what is counted, must be measured with the sentinel step or a dry run. Content growth of a few MB would break it. Options then: Pro (1 GB), or a separately reviewed change to the output layout. Do not drop files from `dist` in the candidate only, since then the tested bundle is not the release bundle.
- Files: about 50, far under 15,000. Build time: none on Vercel (prebuilt). Deploys: two per session (sentinel and candidate), far under 100 per day.
- Storage: about 0.1 GB per candidate against 10 GB; keep total low by deleting sentinels and accepted candidates, because above 10 GB Hobby can block deploys.
- Retention: preview deployments are deleted after 30 days unless they are among the last 3; the current production (`b76f3c6` copy) is never deleted while it holds the production alias. Deleted deployments stay restorable by the owner for up to 30 days.
- Bandwidth: about 92 MB per cold load against 100 GB per month; not a concern for one maintainer.
- Terms: Hobby is for personal or non-commercial use. Private testing by the maintainer is a judgment call for the maintainer; any commercial or public web release should plan for Pro.

## 10. Open questions for the maintainer

1. Confirm preview-only, and whether to add the WAF Deny rule for production hostnames.
2. Disconnect the GitHub repository from the Vercel project (recommended), or keep it connected with Ignored Build Step "Don't build anything"?
3. Remove the pre-gate production deployment `b76f3c6` and `gh-pages` before the first candidate?
4. Viewers: maintainer only, or one invited Vercel user (Hobby allows one)? Shareable Links stay off.
5. Approval lifetime: 14 days proposed. Project retention for previews: keep 30 days or shorten?
6. Is Hobby acceptable under its non-commercial terms for private testing, or move to Pro first (also removes the upload-size risk)?
7. What did requirement 9 list after "service workers and"?
8. Vercel token: personal token with expiry, stored on BAKA only. Acceptable?

## 11. Proposed implementation (each step needs the maintainer's go)

| Step | Scope | Contacts Vercel? |
| --- | --- | --- |
| W1 | `WEB-CANDIDATES.json` (empty), shared ledger module, `web-candidate.mjs verify`, `test-web-candidate-gate.mjs` fixtures, cross-gate refusals, `test-release-gates.mjs` additions, docs (RELEASE.md, RELEASE-AUTHORIZATION.md, AGENTS.md). Android tests unchanged and green. | No |
| W2 | `package` (Build Output API, headers, manifest), `sweep` with the mock-server tests | No |
| W3 | `preflight`, `deploy`, `postflight`, `sentinel` with mocked API tests; refusal of production flags | No (mocked) |
| W4 | Maintainer on BAKA: settings changes from section 10, sentinel run and probe, then an approval PR for one exact SHA, candidate deploy, acceptance record, deletion | Yes, by the maintainer only |
