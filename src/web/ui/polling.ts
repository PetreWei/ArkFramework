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

// Background reads share a request. Explicit checks and writes need a fresh
// response even when a poll was already running before the action.
export function snapshotReader<T>(read:(signal:AbortSignal)=>Promise<T>, publish:(value:T|undefined)=>void) {
  let active:AbortController|undefined
  let pending:Promise<void>|undefined
  function invalidate(){
    active?.abort()
    active=undefined
    pending=undefined
  }
  function poll(){
    if(pending)return pending
    const request=active=new AbortController()
    pending=read(request.signal).then(
      result=>{if(active===request)publish(result)},
      ()=>{if(active===request)publish(undefined)}
    ).finally(()=>{
      if(active===request){ active=undefined; pending=undefined }
    })
    return pending
  }
  return {poll,invalidate,refresh(){invalidate();return poll()}}
}
