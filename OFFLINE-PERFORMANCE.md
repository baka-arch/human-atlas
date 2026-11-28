# Offline atlas and initial loading

The baseline is audit-branch merge 4fee24c, including clinical identity and CI changes. The prior production worker installed after page load and cached HTML without guaranteeing its entry JavaScript, stylesheet or catalogue. Its fixed cache also treated mutable model names as immutable and its activation removed unrelated origin caches.

## What a learner can save

Open the production atlas online. “Download for offline” appears in the desktop toolbar and the mobile study menu. It reports the number of saved files and checks the entire pack before announcing readiness. An interrupted download leaves verified files available for retry. Storage exhaustion and connection failures have separate messages. Device eviction can require another download. The optional external ambient streams still require a connection.

## Release and update behavior

- Vite emits a worker manifest after generating the final assets. It includes the HTML, entry JS, CSS, icons, PWA manifest, credits, catalogue, dynamic imports and both geometry variants. The worker installs the shell before activation. Explicit download adds all study resources and the geometry encoding supported by the browser.
- Each release cache depends on file hashes and the worker implementation. SHA-256 is checked before saving responses, including already HTTP-decoded gzip. Fetch serves navigation HTML from the active release and matches other requests by asset path. Geometry loading keeps its existing concurrency, decode and picking paths. A bounded first-install wait lets the worker handle initial requests while allowing online startup if registration fails.
- The build creates a content-derived model directory and rewrites chunk URLs in its **output** catalogue. Stable legacy URLs still ship for existing clients. Local build binaries use hard links. Static hosts that store both path sets independently can incur roughly 92.5 MB of additional storage per deployment. Clients request one encoding and namespace. Model identifiers, binary content and source files are preserved.
- An update waits while the old worker controls open pages. A previously downloaded pack is staged in the new cache before activation. Insufficient space or failed validation keeps the old release active. Legacy v2 installations with a cached catalogue and complete geometry are recognized for migration. Cleanup targets atlas release caches and the exact legacy cache name. Favorites and theme preferences stay in local storage.

## Production artifact measurements

Built both versions with the same Vite 8.4.0 toolchain. Raw sizes are file lengths. Gzip sizes below use Python gzip level 6 consistently on each emitted file. These are byte counts, independent of CDN compression, connection speed and device rendering time.

| Resource | Before raw | After raw | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| Initial JavaScript | 1,871,397 | 949,940 | 548,034 | 271,090 |
| Initial CSS | 219,816 | 219,816 | 35,013 | 35,013 |
| Deferred Allen corpus | included in entry | 831,048 | included in entry | 250,979 |
| Deferred pathology table | included in entry | 66,255 | included in entry | 20,781 |
| Clinical panel, repertory and remedy index combined | included in entry | 28,498 | included in entry | 9,841 |

Initial JavaScript gzip decreased by 276,944 bytes (50.5%). React and Three.js remain on the first anatomy route because the viewer uses them immediately. Clinical data loads when disease, favorite or clinical detail navigation needs it. Deferred panels display loading feedback and a failed study chunk can be reported inside its panel. The explicit offline download includes those chunks even if the user has never opened the panels. Vite continues to warn about large chunks.

## Verification

Run the repository validators and production build from AGENTS.md. The existing clinical Chromium regression exercises the real canvas, search, a saved pathology favorite, compound selection, isolation/reset, desktop day mode and portrait/landscape night mode. WebMCP uses a simulated host. Its canvas test waits for animation frames after React commits isolation so the renderer can consume the new state before the pick.

Run `python scripts/test-offline-browser.py` after building. The test serves dist from a disposable origin, records cold requests, fails a deferred asset, injects a quota exception, retries, closes and reopens the tab offline, exercises deferred study content, reconnects and installs a second release with different HTML. The offline phase disables browser networking and makes the test server reject requests. The update test preserves an unrelated origin cache. CI runs both browser tests. Physical-device storage pressure and the production CDN require separate field testing.
