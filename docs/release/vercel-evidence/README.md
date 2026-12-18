# Sanitized Vercel API evidence

This folder holds the maintainer's sanitized, read-only Vercel API responses that pin the response schemas in
`scripts/web-candidate-vercel-schema.mjs` (`EVIDENCE`). Commands and rules: [RELEASE.md](../../../RELEASE.md)
section 2a, "Pinning the Vercel API schema".

Layout: one folder per observation date, `YYYY-MM-DD/`, holding exactly the output of
`scripts/web-candidate-evidence.mjs` for each label, unedited:

| File | Request (read-only, every one with `teamId`) | Group |
| --- | --- | --- |
| `project.json` | `GET /v9/projects/<project>?teamId=<team>` | settings |
| `env.json` | `GET /v10/projects/<project>/env?teamId=<team>` | settings |
| `domains.json` | `GET /v9/projects/<project>/domains?teamId=<team>` | settings |
| `firewall.json` | `GET /v1/security/firewall/config?projectId=<project>&teamId=<team>` (`--expect` project, team, host, firewallProjectKey) | settings |
| `deployments.json` | `GET /v7/deployments?projectId=<project>&limit=20&teamId=<team>` | settings |

The sanitizer keeps field names, types, booleans, documented enum values, identifier prefixes and whether a host is a
`*.vercel.app` host. It removes every identifier, name, host, number and secret map key, so a file here never shows
that a value matches the configured project, team or hostname; preflight checks those against the live values on
every run. The sanitizer's `--expect` option closes that gap locally: it adds `matches`, booleans only, from an
exact comparison with the expected project id, team id and hostnames, which are never printed.

`scripts/test-web-candidate-deploy.mjs` reads every dated folder: each file must be unedited sanitizer output, and
the `settings` group can be `observed` only when the folder named by `EVIDENCE.settings.observedOn` holds all five
files, no redacted field names or truncated data, each passing its validator after placeholders are filled with
test values, and (all but `env.json`) exactly the expected sanitizer `matches` fields, each `true`. Filling placeholders is a shape test only; it is never evidence that the redacted values match.

The [2026-12-17 settings evidence](2026-12-17/) comes from the maintainer’s BAKA capture with CLI 69.2.0.
The empty deployment inventory documents the settings snapshot. It provides no single-deployment or file-tree evidence.

The [2026-12-19 production anchor observation](production-anchor-2026-12-19.md) records the maintainer’s complete staged file-tree comparison. It applies only to the production placeholder and does not pin the file-tree or deployment gates.

The [anchor environment review](production-anchor-2026-12-19-environment-review.md) classifies the maintainer-provided name-only capture. The JSON is a regression fixture and carries no authorization.
