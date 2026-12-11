"""TEMPORARY diagnostics for the H2 investigation (removed before review).
Times a UI condition against requestAnimationFrame delivery and GPU completion."""
import time

_SAMPLE = r"""(cond)=>{
  const P = window.__fp ??= {};
  const gl = document.querySelector('.scene canvas')?.getContext('webgl2');
  const now = performance.now();
  if (!P.started) {
    P.started = now; P.rafs = []; P.pending = null;
    P.fence = gl ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null; gl?.flush();
    P.fenceAt = null;
  }
  if (P.fence && P.fenceAt == null && gl.getSyncParameter(P.fence, gl.SYNC_STATUS) === gl.SIGNALED) P.fenceAt = now - P.started;
  if (P.pending == null) { const asked = now; P.pending = requestAnimationFrame(() => { P.rafs.push([Math.round(asked - P.started), Math.round(performance.now() - asked)]); P.pending = null; }); }
  const r = window.atlasRendering?.();
  return {t: Math.round(now - P.started), ok: !!(0, eval)(cond), fence: P.fenceAt == null ? null : Math.round(P.fenceAt),
          rafs: P.rafs.length, frame: r?.renderFrame, idle: r?.loopIdle, settled: r?.projection?.settled};
}"""

def trace(page, cond, label, limit=40):
    """Call immediately after the action. Polls until cond is true and the GPU fence placed
    at the first poll has signalled (or limit seconds), then prints a one-line summary."""
    page.evaluate("()=>{delete window.__fp}")
    first, rows, start = None, [], time.time()
    while time.time() - start < limit:
        s = page.evaluate(_SAMPLE, cond)
        rows.append(s)
        if s['ok'] and first is None: first = s
        if first and s['fence'] is not None: break
        time.sleep(0.1)
    rafs = page.evaluate("()=>window.__fp?.rafs||[]")
    last = rows[-1]
    print(f"[H2 probe] {label}: condition met at {first and first['t']} ms; GPU fence at {last['fence']} ms; "
          f"rAF deliveries {len(rafs)}, slowest {max((d for _, d in rafs), default=None)} ms, first {rafs[:3]}; "
          f"renderFrame {rows[0]['frame']}->{last['frame']} idle {rows[0]['idle']}->{last['idle']} settled {last['settled']}",
          flush=True)
