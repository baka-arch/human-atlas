# Progressive rendering

The BodyParts3D catalogue remains the source of selection identity. Three concurrent workers load release-scoped chunks. Each chunk publishes its pickers and merged batches together after decoding and assembly. Failure leaves other workers running. Retry targets a failed index and teardown aborts outstanding fetches. Search and WebMCP retain the entire compound selection, including nonresident members. The sheet reports resident members and unavailable members until complete. The layers count includes only resident, effectively visible pieces. Explosion layout and isolation framing use catalogue bounds so arriving meshes occupy the same coordinate system.

Each merged chunk/system mesh records its member indices. On a visibility change the renderer skips the whole draw if no member is visible. Part textures still control displacement, visibility and selection tint inside mixed batches. Pickers and exploded hover targets require resident geometry. Translucent skin retains its lower picking priority when a visible solid is resident.

## Ownership and diagnostics

One scene effect owns the renderer, controls, environment target, textures, observers, pointer handlers, picker and merged geometry, and abort controller. Pickers share one double-sided material. GPU batches continue to share per-system shading. Context loss pauses drawing and picking. Restoration rebuilds the scene from the same release catalogue and latest UI selection. This can re-request chunks. Normal failed-download retries request only the failed chunk. The existing dirty flag already avoids drawing a stationary scene. RAF still polls controls and React state for damping and animation.

Profile switches remount Home and the scene by profile ID. Resources that depend only on the immutable release catalogue (the WebGL renderer and its programs, the environment map, the per-system materials with their part and selection state textures, the stage (ground, platform and rings) and marker materials, and each resident chunk's picking and merged geometry) are parked by the unmounting scene and claimed by the next scene for the same catalogue object within 10 seconds. Unclaimed, lost or mismatched resources are released exactly as before, including `forceContextLoss`, and a permanent page departure (non-persisted `pagehide`) releases parked resources right after the React root unmounts. Context loss marks the resources as not reusable, so restoration still rebuilds from scratch. The claiming scene zeroes both state textures and creates its own scene graph, camera, controls, pickers, batches, observers and listeners. Home keeps the verified catalogue for the document, so a profile remount neither refetches it nor reloads chunks. Keeping the stage and marker materials matters: a disposed material releases its program, and on a reused renderer a recompiled program's first use (Three.js 0.159 `WebGLProgram` `onFirstUse`, `getShaderInfoLog`/`getProgramParameter` while `debug.checkShaderErrors` is on) waits for the anatomy draws already queued in that frame. A claimed renderer therefore compiles nothing during a switch. The claiming scene applies the current theme colours and clears clipping planes before its first draw.

`python scripts/measure-profile-switch.py <origin>...` measures repeated switches from the click: profile ID change, first anatomy frame submitted, first visible frame (the next frame, after that commit), ready (complete, all resident, no loading status), longest task and total blocking time; `--throttle 4` applies CPU throttling and `--profile` reports the heaviest self-time functions, including shader status queries. Paired results for baseline `1abce9c`, the original PR and the correction, Chromium 158 SwiftShader at 1440×900 DPR 1, 10 switches each (median, ms):

| | Baseline | Original PR | Corrected |
| --- | ---: | ---: | ---: |
| 1× first visible / ready | 1,331 / 5,372 | 627 / 627 | 554 / 555 |
| 1× total blocking time | 4,142 | 967 | 936 |
| 4× first visible / ready | 2,235 / 8,944 | 881 / 884 | 915 / 917 |
| 4× total blocking time | 5,589 | 1,228 | 1,262 |
| Shader status self-time per switch, 1× | 112.9 | 51.3 | 0 |

Raw timings are in measurements/profile-switch-software.csv and conditions in HANDOFF.md. These are software-rendering results, not GPU or device measurements.

Open a production URL with `?atlasDiagnostics` and call `window.atlasRendering()` in DevTools. Values are local and disappear on teardown. First visible and first selectable use the first submitted frame containing a visible batch, measured from scene effect startup. Both events now occur in the same frame. Complete measures geometry assembly, independently of paint. Frame median and p95 are milliseconds between the latest 240 RAF callbacks. FPS measures callback cadence, including idle callbacks. Calls and triangles describe the latest render. Resource counts are Three.js allocations, and heap bytes depend on browser support. Neither measures VRAM or establishes a leak.

## Reproduction

Build each revision and serve its dist on a separate origin. Run `python scripts/measure-rendering.py <baseline-origin> <candidate-origin>` with Python Playwright. Set CHROMIUM_PATH for a system browser. The probe records indexed triangle draw calls through WebGL2, including the stage. First sampled frame above 10,000 triangles and the time of observing loading-status dismissal are coarse navigation-relative probes. Worker downloads and offline release behavior have their own browser suite.

For an RTX 4050 laptop, select the discrete GPU, record the actual adapter from chrome://gpu, AC power mode, browser, OS, viewport and DPR. On Android record the phone model, SoC, thermal and power state, Android and Chrome versions, orientation and DPR. Use a secure origin or USB port forwarding, then connect DevTools through chrome://inspect. Use the same network profile and browser version across revisions. Run cold with site data cleared, then warm with the same saved release. Record at least five runs per condition. Capture idle, orbit, isolate, hidden layers and full explosion with matching camera and visible systems. Report frame distributions separately from the loading timeline. Repeat two context-loss cycles and check resource counts after each complete rebuild. Device measurements and long-duration retention profiles remain outstanding.

## Local comparison

Chromium 156.0.8078.79, headless SwiftShader, 1440×900 CSS pixels at DPR 1, unthrottled loopback HTTP, fresh isolated context per origin, service workers blocked for this comparison. Baseline was merged PR #5 at 6db2521. Both builds used the same checked-in catalogue and geometry. One paired run gave:

| Observed metric | Baseline | Phase 3 |
| --- | ---: | ---: |
| Initial assembled view, indexed triangle draws | 77 | 73 |
| Initial assembled view, indexed triangles | 2,350,150 | 2,229,426 |
| Hide all, indexed triangle draws | 77 | 6 |
| Hide all, indexed triangles | 2,350,150 | 1,520 |
| First sampled frame above threshold, ms | 8,757 | 7,867 |
| Loading dismissal observed, ms | 8,768 | 7,900 |

The remaining hidden-view triangles belong to the stage. The shader previously discarded hidden anatomical fragments after submission. Host load varied during testing, and single-run wall times cannot establish a speedup. No physical GPU, Android measurements or baseline heap trend were collected. The delayed-chunk test gives stronger evidence for interaction latency: with the final chunk held indefinitely the candidate can select and isolate resident anatomy. The baseline explicitly waited for all chunks before accepting a pick.

## Regression results

TypeScript, the production engineering build, atlas validation, 17 malformed fixtures, release model consistency, interaction and clinical validators passed locally. Both npm audit graphs reported zero vulnerabilities. The content inventory still reports ten unresolved corpora. The strict public release gate remains in effect.

Production Chromium passed delayed resident search and raycast, partial compound WebMCP selection, one failed chunk followed by exactly one retry, reset, hide-all submission reduction and two context restoration/remount cycles. Clinical, accessibility and offline suites passed, including desktop, portrait and landscape, both themes, interrupted downloads, quotas and release transitions. An earlier accessibility run timed out locating Browse diseases during the night landscape transition while other browser workloads were running. The complete sequential rerun passed. No hosted CI or real-device result is claimed.
