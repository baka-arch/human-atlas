# Anatomical labels and virtual dissection

Open **Dissection** in Systems (open Systems from the dock on small screens). Enable **Selected structure label**, select a named structure, then isolate it to see covered anatomy. Only the label preference is stored locally. Dissection and section controls work with the offline release.

## Selection and removal

The inspection retains its catalogue name, concept IDs and full ordered list of mesh IDs. Remove selected pieces excludes those IDs from the visibility texture, batch visibility, marker placement, label candidates and pickers. Removal applies to nonresident members as they arrive. Search and WebMCP can still inspect their catalogue records. The sheet reports removed and unavailable members independently. Undo and redo traverse edits. A new edit clears redo. Individual restoration and Reset dissection are themselves undoable. System switches remain independent. Assemble and reset retains dissection and clipping. The clipping position reset returns the current orientation to its midpoint.

React owns the removal history and plane configuration above the renderer effect, so restoring the WebGL context can rebuild GPU resources from the current state. Session edits clear on page reload. Only the selected label is drawn. Its button identifies the concept and the actual resident mesh, and opens the member when activated. The accessible inspection title and member list are available even when a label cannot fit.

## Coordinates and sectioning

The converter maps source millimetres to viewer metres as (x/1000, z/1000 + .0781112, −y/1000 − .1). The following midpoints of shipped mesh bounds independently verify the direction labels:

| Direction | BodyParts3D evidence in viewer metres |
| --- | --- |
| +X left | Left patella FJ3275 at x = +0.081, right patella FJ3381 at −0.081 |
| +Y superior | Left parietal bone FJ3274 at y = 1.655, left talus FJ3280 at 0.064 |
| +Z anterior | Body of sternum FJ3178 at z = +0.089, fourth thoracic vertebra at −0.065 |

Sagittal, transverse and coronal planes use X, Y and Z respectively. Position is a percentage of the whole catalogue's extent along that axis. The plane stays in world coordinates during explosion. Reverse changes the retained half-space. Three.js evaluates its clipping vertex chunk after project_vertex, which uses the already displaced position from the custom begin_vertex chunk. All system materials share one plane, including newly loaded batches. The stage remains uncut. Picking checks every candidate hit against the same plane and can accept a farther retained intersection. The exploded rectangle fallback is suspended while sectioning because a rectangle cannot prove a retained triangle exists. **Cuts are uncapped.** The dataset contains surface meshes and this implementation creates no internal tissue surfaces.

## Labels and cost

On a dirty scene frame, up to eight rays sample projected vertices on resident selected members. The nearest eligible retained surface must also belong to the selection. The ray supplies the leader endpoint. Transparent skin follows the existing solid-picking preference. Off-screen anchors and placements that collide with viewer controls are suppressed. This bounded search can omit a partly visible concept when its sampled surfaces are occluded. Hiding the label avoids identifying the wrong surface. Opening the inspector or isolating the structure remains available. Teardown removes both overlay elements and the renderer releases the existing material resources.

## Measurement method

The production Playwright suite compares labels and clipping both disabled and both enabled with an isolated urinary bladder in the same warmed context. Both runs alternate the viewport between 1440 and 1441 by 900 CSS pixels at DPR 1. Each resize requests a scene draw. After two warm-up changes, the test samples ten draws. The diagnostics field renderSubmitMs measures CPU wall time around renderer.render plus annotation placement. It excludes asynchronous GPU completion and includes any synchronous driver stalls. The existing frameMedianMs, frameP95Ms and fps continue to describe RAF callback cadence, including idle callbacks. The first local pair measured 0.30 ms disabled and 1.90 ms enabled, with one draw and 5,100 submitted triangles in both cases. These results apply to this isolated view on headless Chromium 156.0.8078.79, SwiftShader, loopback HTTP, with the catalogue and geometry already resident and service workers blocked. They do not predict whole-body, physical GPU or phone performance.

## Validation

Clean npm ci, TypeScript, the engineering build, atlas validation (2,234 meshes, 3,432 concepts and 2,288,268 triangles), all 17 malformed dataset fixtures, interaction and clinical-navigation validation, content inventory and release-model checks passed. Both npm audit graphs returned zero findings. The release provenance command still exits 1 for ten unresolved corpora.

Production Chromium ran the clinical, accessibility, rendering and offline suites sequentially. They passed, including keyboard explosion endpoints and actual displacement, individual chunk retry, context recovery, both themes, responsive controls and worker release transitions. The offline suite also enabled labels and changed the active plane with the network disconnected.

The additional suite stalls chunk 14, removes a partial compound, verifies the removed membership on completion and restores individual members. It checks WebMCP navigation, label projection after orbit and zoom, a label appearing on newly resident geometry, clipping under explosion, focusable controls and viewport bounds. It checks a physical canvas click at a retained surface and the same interaction when that surface is discarded. A small image crop is compared after the camera settles. Exact PNG equality during development proved overly sensitive to minor pixel differences. The regression compares mean absolute RGBA differences against the unclipped baseline and requires a visible change for the discarded surface. Device screen readers, real touch hardware, exhaustively sampling all mesh surfaces and hosted CI remain unverified.

The final Phase 4 suite passed three consecutive runs. Paired per-run medians for disabled/enabled CPU submission plus label placement were 0.30/1.70 ms, 0.35/1.30 ms and 0.75/3.85 ms. Draw calls and submitted triangles were identical across all six samples. In the image comparison, retained-surface differences were below 0.05 on the 0–255 RGBA scale, while discarded-surface differences exceeded 31.
