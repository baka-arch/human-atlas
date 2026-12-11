"""Wait for the viewer's submitted WebGL work to finish on the GPU.

Hosted CI runs Chromium with SwiftShader, which renders and composites WebGL in software
without GPU backpressure. Frames the viewer submits (progressive chunk loading, a quality
change, a selection, a viewport resize) queue behind each other, and requestAnimationFrame
and CSS transitions do not advance until that queue drains, although the viewer already
reports itself idle. Base UI removes [data-starting-style] and unmounts a closed popup from
requestAnimationFrame (and after its transitions finish), so a popup assertion made during
such a backlog measures the software GPU, not the interface.

GPU_IDLE places a WebGL fence after the latest submitted frame and is true once that fence has
signalled with no newer frame. With ?atlasDiagnostics it also requires the render loop to be
idle and the camera projection settled. It polls on a timer, not requestAnimationFrame, which
is what a backlog starves. Same method as the presentation suite's settle().

A wait for prompt requestAnimationFrame delivery is not enough: locally, two prompt frames
were followed by a 3.4 s stall once the compositor needed the canvas's queued frame.
"""
from playwright.sync_api import TimeoutError as PlaywrightTimeout

GPU_IDLE = """() => {
    const state = window.atlasRendering?.();
    const gl = document.querySelector('.scene canvas')?.getContext('webgl2');
    const gpu = window.atlasGpuIdleFence ??= {fence: null, frame: -1};
    const drop = () => { if (gpu.fence) gl?.deleteSync(gpu.fence); gpu.fence = null; };
    if (!gl || (state && (!state.projection.settled || !state.loopIdle))) { drop(); return false; }
    const frame = state ? state.renderFrame : null;
    if (gpu.fence && gpu.frame === frame) {
        if (gl.getSyncParameter(gpu.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
        drop();
        return true;
    }
    drop();
    gpu.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gpu.frame = frame;
    gl.flush();
    return false;
}"""


GPU_BUDGET_MS = 120000


def wait_for_gpu_idle(page):
    """Block until the frames already submitted to the viewer's canvas are complete on the GPU.

    The budget matches the suites' model-load budget: hosted drains measured 3 to 4 s in the
    mobile suite but up to 39 s on a slow explorer runner (HANDOFF.md, H2). On timeout, print
    the viewer state and re-raise."""
    try:
        page.wait_for_function(GPU_IDLE, polling=100, timeout=GPU_BUDGET_MS)
    except PlaywrightTimeout:
        print('Submitted WebGL work did not finish within the budget:', page.evaluate(
            """()=>{const r=window.atlasRendering?.();return r&&{renderFrame:r.renderFrame,
              loopIdle:r.loopIdle,settled:r.projection.settled,renderSubmitMs:r.renderSubmitMs}}"""),
            flush=True)
        raise
