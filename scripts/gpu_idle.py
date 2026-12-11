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
"""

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


def wait_for_gpu_idle(page):
    """Block until the frames already submitted to the viewer's canvas are complete on the GPU.

    Uses Playwright's default 30 s timeout; hosted backlogs measured 3 to 4 s (HANDOFF.md, H2)."""
    page.wait_for_function(GPU_IDLE, polling=100)
