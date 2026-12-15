// The caller owns the first read. Subsequent reads never overlap and hidden
// tabs have no recurring timer. Returning to a visible tab requests fresh data.
export function visiblePoll(read:()=>Promise<void>, delay:()=>number) {
  let timer:number|undefined
  let running = false
  let stopped = false
  function schedule() {
    if (!stopped && !document.hidden) timer = window.setTimeout(run, delay())
  }
  async function run() {
    if (running || stopped || document.hidden) return
    running = true
    try { await read() }
    finally { running = false; schedule() }
  }
  function visibility() {
    window.clearTimeout(timer)
    if (!document.hidden) void run()
  }
  document.addEventListener("visibilitychange", visibility)
  schedule()
  return () => {
    stopped = true
    window.clearTimeout(timer)
    document.removeEventListener("visibilitychange", visibility)
  }
}
