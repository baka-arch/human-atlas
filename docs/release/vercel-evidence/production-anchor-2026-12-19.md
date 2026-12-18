# Production anchor observation, 2026-12-19

The maintainer reported these sanitized results from BAKA for the production placeholder using CLI 69.2.0.

| Check | Reported result |
| --- | --- |
| Complete staged and remote output | 8 of 8 files matched, including `config.json` and `static/` |
| UID-to-SHA-1 comparison | Passed for all eight files |
| Common wrapper prefix | `src/.vercel/output` |
| Static lambda validation | Passed |
| Deployment metadata keys | Only `atlasAnchor` and `atlasRun` |
| Git source and repository metadata | Absent |
| Project environment | Empty inventory and `hiddenProductionEnvCount: 0` |
| Deployment runtime environment | 31 bare names |
| Deployment build environment | 140 bare names |
| Cleanup | Placeholder manually deleted and audit reported zero live deployments |

The [runtime and build name lists](production-anchor-2026-12-19-environment.json) were supplied separately and have a [source and provenance review](production-anchor-2026-12-19-environment-review.md). The file-tree match applies to this production placeholder. The deployment response and the sentinel or preview file-tree contracts remain unpinned. This is a maintainer-reported comparison summary. It contains no raw responses, file digests, deployment identifiers, or credential values.
