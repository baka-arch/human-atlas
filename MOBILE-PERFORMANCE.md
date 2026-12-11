# Mobile rendering and interaction

Phase 6 builds on the merged Phase 5 integration commit `3d7def606a12655fb5a4ba9fb603675cabd7e13b`. Graphics quality is under **About this atlas → Graphics quality**, also reachable from the mobile study tools menu. The selection persists in local storage under `atlas-quality`.

| Mode | Pixel ratio ceiling | Maximum longer edge |
|---|---:|---:|
| Low | 0.75 | 1,024 |
| Balanced | 1.5, or two thirds of the device pixel ratio when that is higher (A6) | 2,048 |
| Ultra | 3 | 4,096 |
| Auto | Starts Balanced; uses the same three levels | Follows effective level |

Before A6 Balanced used a fixed 1.5 ceiling. The active ratio is also bounded by the device pixel ratio, viewport dimensions and WebGL limits. Pixel cost changes without rebuilding the scene. All modes keep the same mesh catalogue, camera/picking coordinate system, shaders, clinical identities, clipping, batching and selected structures. Antialiasing stays fixed for the lifetime of the context.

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

Debian x86-64, Chromium 156.0.8078.79, Playwright with SwiftShader. Each number below is the mean of the two independent run summaries. Both revisions used the same benchmark driver and input sequence. The CSV preserves each observation separately.

| Configuration | Orbit buffer | Load ms | Observed orbit median gap ms | Observed orbit p95 gap ms | Last submit ms | Calls | Triangles | Geometry / textures | JS heap MiB |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | 585 × 1266 | 6308 | 5058 | 13433 | 1.7 | 73 | 2,229,426 | 71 / 3 | 135.0 |
| Low | 292 × 633 | 7116 | 3891 | 7825 | 1.2 | 73 | 2,229,426 | 71 / 3 | 135.0 |
| Balanced | 585 × 1266 | 6448 | 4958 | 9933 | 1.1 | 73 | 2,229,426 | 71 / 3 | 134.7 |
| Ultra | 780 × 1688 | 5037 | 6066 | 12175 | 2.1 | 73 | 2,229,426 | 71 / 3 | 134.9 |
| Auto | 585 × 1266 | 4531 | 4866 | 14541 | 1.5 | 73 | 2,229,426 | 71 / 3 | 135.1 |

Mean observed draw count per scripted action. These counts include UI settling and camera damping. A zero means the observer recorded no additional draw during that action.

| Action | baseline | Low | Balanced | Ultra | Auto |
|---|---:|---:|---:|---:|---:|
| full orbit | 10.5 | 13.5 | 11.5 | 8.0 | 12.5 |
| idle | 2.0 | 2.0 | 2.0 | 2.5 | 2.0 |
| explosion | 4.5 | 4.0 | 4.0 | 3.5 | 4.0 |
| isolated orbit | 16.0 | 9.5 | 10.0 | 12.0 | 10.0 |
| labels | 1.5 | 1.5 | 2.0 | 2.0 | 2.0 |
| section | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 |
| dissection | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 |
| visibility | 2.5 | 3.0 | 3.0 | 4.0 | 3.0 |
| study | 2.0 | 2.0 | 2.0 | 1.5 | 2.0 |
| exam | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |

Full-body orbit retained 73 calls and 2,229,426 submitted triangles across the four candidate modes. Low used fewer pixels and shorter median draw intervals here. SwiftShader timing is dominated by software rasterization. Auto began Balanced and reached Low in the isolated-orbit sampling sequence. Two runs do not establish a hardware ranking or battery-life change.

## A6: model sharpness on dense phone screens (fix/mobile-rendering-quality)

Branch from integration `f0564c8`. Software WebGL only (Chromium 158 headless with SwiftShader in the cloud container, Playwright emulation); no physical GPU numbers yet. Raw rows: [measurements/a6-resolution-software.csv](measurements/a6-resolution-software.csv).

**Diagnosis.** Measured `atlasRendering()`, the canvas box and `canvas.width/height` for Auto, Low, Balanced and Ultra in portrait, landscape and two further rotations, at 411 × 905 CSS px with DPR 3.5 (an assumed iQOO 13 viewport: 1440 × 3168 panel; the real DPR and CSS size must be read on the phone), 390 × 844 at DPR 3 and 412 × 915 at DPR 2.625.

- Not CSS stretching or resize handling: the canvas CSS box equals its host in every case, the inline size matches, and every rotation (including repeated ones) resized the buffer to exactly CSS size × ratio.
- Not antialiasing: the context has `antialias: true` with 4 × MSAA samples in every mode.
- Cause: Balanced, which is also where Auto starts, had a fixed 1.5 pixel-ratio ceiling. On a DPR 3.5 screen that is 43% of native resolution per axis (616 × 1357 buffer for 1440 × 3168 pixels), and the browser magnifies it 2.33 ×. Low is 21% of native.
- Landscape is worse because the standing body is fitted to the short side: the body spans 335 CSS px in landscape versus 635 in portrait, so at 1.5 it covers 503 buffer rows versus 953, each magnified 2.33 ×.
- The edge caps (1,024 / 2,048 / 4,096) never bound a phone before the fix.

**Change.** Balanced (and Auto's starting level) now uses `max(1.5, 2/3 × DPR)`, still bounded by its 2,048 longer edge, the device DPR and the GPU limits. Displays at DPR 2.25 or less are unchanged (all desktop and DPR 2 cases); Low, Ultra, the Auto ladder, thresholds, cooldown and on-demand rendering are unchanged.

| DPR 3.5, 411 × 905 | Before buffer (native) | After buffer (native) | Body rows, landscape before → after |
|---|---|---|---|
| Auto / Balanced | 616 × 1357 (43%) | 930 × 2048 (65%) | 503 → 759 |
| Low | 308 × 678 (21%) | unchanged | 251 |
| Ultra | 1233 × 2715 (86%) | unchanged | 1006 |
| DPR 3, 390 × 844, Balanced | 585 × 1266 (50%) | 780 × 1688 (67%) | 473 → 630 |
| DPR 2.625, 412 × 915, Balanced | 618 × 1372 (57%) | 721 × 1601 (67%) | 505 → 589 |

Cost (software, one full-body orbit at DPR 3.5, median / p95 draw gap in ms, SwiftShader so absolute values say nothing about a phone GPU): Balanced portrait 1107 / 1200 → 1554 / 1643, landscape 752 / 843 → 1034 / 1134; Low and Ultra unchanged within noise; Auto fell to Low in software on both builds. Draw calls 73 and 2,229,426 triangles in every mode. Estimated default-framebuffer memory at DPR 3.5 (colour, depth and 4 × MSAA): Balanced 28 → 65 MiB, Ultra 115 MiB, Low 7 MiB. WebGL exposes no available-VRAM figure. No callbacks were scheduled in 1.5 s of idle after an orbit on either build (rendering stays on demand). Balanced draws 2.27 × as many pixels on a DPR 3.5 phone; whether that changes sustained frame time, heat or battery needs the phone.

**Device readout.** About this atlas → Graphics quality → Display details (collapsed by default, polls once a second only while open) shows DPR, CSS canvas, drawing buffer, resolution scale and % of native, requested and effective quality with reason, median and p95 of the last 240 active draw intervals, draw calls and triangles, MSAA samples, estimated framebuffer memory, GPU limits and the WebGL renderer string. It needs no inspector, so it works with `webContentsDebuggingEnabled: false`. Procedure: ANDROID-VALIDATION.md, "A6 device measurement".
