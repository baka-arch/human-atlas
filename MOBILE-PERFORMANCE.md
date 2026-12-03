# Mobile rendering and interaction

Phase 6 builds on the merged Phase 5 integration commit `3d7def606a12655fb5a4ba9fb603675cabd7e13b`. Graphics quality is under **About this atlas → Graphics quality**, also reachable from the mobile study tools menu. The selection persists in local storage under `atlas-quality`.

| Mode | Pixel ratio ceiling | Maximum longer edge |
|---|---:|---:|
| Low | 0.75 | 1,024 |
| Balanced | 1.5 | 2,048 |
| Ultra | 3 | 4,096 |
| Auto | Starts Balanced; uses the same three levels | Follows effective level |

The active ratio is also bounded by the device pixel ratio, viewport dimensions and WebGL limits. Pixel cost changes without rebuilding the scene. All modes keep the same mesh catalogue, camera/picking coordinate system, shaders, clinical identities, clipping, batching and selected structures. Antialiasing stays fixed for the lifetime of the context.

Auto makes decisions after 24 consecutive active draw intervals. A median above 38 ms drops one level. Four windows below 19 ms raise one level. Decisions have an eight-second cooldown. Idle, interrupted or hidden periods interrupt sampling. Manual settings bypass adaptation. `?atlasDiagnostics` exposes the requested and effective level, reason, buffer dimensions, frame counter, callback count, submission time, resource counts and recent draw intervals. These signals measure application workload; temperature, battery consumption and VRAM were not measured.

## Interaction and lifecycle

The scene wakes on new chunks, React viewer state, camera damping, resize, theme changes and restoration. A stationary camera stops scheduling frames. OrbitControls handles one-finger orbit and two-finger dolly/pan. In the exploded layout the existing one-finger pan is retained. A touch that misses a mesh tries four nearby surface rays four CSS pixels away, honoring visibility and clipping. Multi-touch, drag, blur, rotation and cancellation invalidate the tap candidate. Scrollable panels are separate from the canvas.

Partially visible anatomy remains interactive behind study panels. Hidden and persisted documents suspend animation. Downloads may finish while hidden; chunks retain their individual recovery state. A permanent departure aborts model decoding and performs resource cleanup. The exam display suspends its interval while hidden and recomputes remaining time from the stored deadline on return. See NATIVE-APP-READINESS.md for audio, storage and native lifecycle behavior.

## Reproduction

Use the same Chromium executable, Vite production builds, machine, viewport and input sequence on both revisions. Serve the merged baseline and candidate at separate loopback origins. From the candidate checkout run:

```sh
CHROMIUM_PATH=/usr/bin/chromium python scripts/measure-mobile.py http://localhost:4260 baseline
CHROMIUM_PATH=/usr/bin/chromium python scripts/measure-mobile.py http://localhost:4261 Low Balanced Ultra Auto
CHROMIUM_PATH=/usr/bin/chromium python scripts/test-mobile-browser.py http://localhost:4261
```

Each benchmark configuration gets two fresh contexts, a 390 × 844 CSS-pixel viewport and DPR 2. The benchmark records browser-observed changes to the renderer frame counter during each action. Median and p95 gaps combine scheduling, software rasterization and the scripted input sequence. CPU submit time describes the last sampled draw, not GPU completion. A short scenario with fewer than two observed frames has no cadence estimate. Geometry completion is timed from scene initialization. Heap is Chromium's approximate JavaScript heap, not GPU memory. An idle interval immediately after a drag can include residual damping.

## Real-device protocol

1. On Android, serve an engineering build over HTTPS, record phone model, OS, Chrome/WebView version, refresh rate and DPR. On the Linux laptop record the display resolution, browser version, power profile, NVIDIA driver and active GPU in chrome://gpu. Verify the RTX 4050 is active before reporting hardware results.
2. Start each mode with an empty site profile at the same viewport and initial camera. Wait for all chunks to become resident. Record buffer dimensions, draw counts, triangles, resource counts, geometry completion and the last draw intervals. Repeat three times; separate cold loading from warm cache results.
3. Rotate full anatomy and an isolated urinary bladder, explode and assemble, hide and restore one system, remove/undo and clip/reverse. Check the label anchor and selection identity in each mode. Record median and p95 draw gaps separately for each action.
4. In portrait and landscape, open each menu, search and type a spotter answer with the software keyboard visible. Test Android gesture and button navigation, pinch, two-finger pan, gesture cancellation, cutouts and screen lock. On the laptop repeat with mouse, trackpad and keyboard. Check both themes and focus restoration.
5. Start a timed examination, background past the deadline, then return. Download an offline pack, restart without networking and verify attribution, geometry and study progress. Test Back/Forward and loss/restoration of a WebGL context. Compare rendered frames while stationary and hidden. Record any OS eviction separately.

## Measured comparison

Debian x86-64, Chromium 156.0.8078.79, Playwright with SwiftShader. Each number below is the mean of the two independent run summaries. The candidate samples were collected during Phase 6 development before the correction to explosion timing; they characterize that measured build. The regression suites separately verify the corrected animation.

| Configuration | Orbit buffer | Load ms | Observed orbit median gap ms | Observed orbit p95 gap ms | Last submit ms | Calls | Triangles | Geometry / textures | JS heap MiB |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low | 292 × 633 | 3188 | 2933 | 5850 | 1.2 | 73 | 2,229,426 | 71 / 3 | 134.8 |
| Balanced | 585 × 1266 | 3655 | 3883 | 9825 | 0.8 | 73 | 2,229,426 | 71 / 3 | 135.0 |
| Ultra | 780 × 1688 | 3676 | 5341 | 9475 | 0.9 | 73 | 2,229,426 | 71 / 3 | 134.8 |
| Auto | 585 × 1266 | 3802 | 4058 | 8033 | 10.5 | 73 | 2,229,426 | 71 / 3 | 135.0 |

Mean observed draw count per scripted action. These counts include UI settling and camera damping. A zero means the observer recorded no additional draw during that action.

| Action | Low | Balanced | Ultra | Auto |
|---|---:|---:|---:|---:|
| full orbit | 13.0 | 12.5 | 10.5 | 12.0 |
| idle | 2.0 | 2.0 | 2.0 | 2.5 |
| explosion | 4.0 | 3.0 | 3.5 | 3.5 |
| isolated orbit | 20.5 | 15.0 | 14.0 | 26.0 |
| labels | 2.0 | 2.0 | 1.5 | 2.0 |
| section | 1.0 | 1.0 | 1.0 | 1.0 |
| dissection | 1.0 | 1.0 | 1.0 | 1.0 |
| visibility | 3.0 | 3.0 | 2.0 | 3.0 |
| study | 2.0 | 2.0 | 2.0 | 1.5 |
| exam | 0.0 | 0.0 | 0.0 | 0.0 |

Full-body orbit retained 73 calls and 2,229,426 submitted triangles across the four candidate modes. Low used fewer pixels and shorter median draw intervals here. SwiftShader timing is dominated by software rasterization. Auto began Balanced and reached Low in the isolated-orbit sampling sequence. Two runs do not establish a hardware ranking or battery-life change.
