import assert from "node:assert/strict"
import {visiblePoll} from "../src/web/ui/polling.ts"
import {stageCache} from "../src/web/ui/stageCache.ts"

const calls = []
const details = stageCache(async id => {
  calls.push(id)
  if (id === "invalid") return "{}"
  if (id === "offline") throw Error("Unavailable")
  return JSON.stringify({id,cells:[],events:[],enemies:[],routes:[],
    extra:id === "large" ? "x".repeat(524288) : ""})
})
const first = details("A")
assert.equal(details("A"), first)
await first
for (const id of "BCDEFGHAIAB") await details(id)
assert.equal(calls.join(""),"ABCDEFGHIB")
for (const id of ["invalid","offline","large"]) {
  for (let i=0; i<2; ++i) {
    if (id === "large") await details(id)
    else await assert.rejects(details(id))
  }
  assert.equal(calls.filter(x => x === id).length, 2)
}

globalThis.document = Object.assign(new EventTarget(), {hidden:false})
const timers = new Set()
globalThis.window = {
  setTimeout(fn, delay) { assert.equal(delay,700); timers.add(fn); return fn },
  clearTimeout(fn) { timers.delete(fn) },
}
function visible(value) {
  document.hidden = !value
  document.dispatchEvent(new Event("visibilitychange"))
}
let reads = 0, finish
const stop = visiblePoll(() => new Promise(resolve => { reads++; finish = resolve }), () => 700)
assert.equal(timers.size,1)
visible(false)
assert.equal(timers.size,0)
visible(true)
visible(false)
visible(true)
assert.equal(reads,1)
finish()
await Promise.resolve()
assert.equal(timers.size,1)
visible(false)
visible(true)
assert.equal(reads,2)
stop()
finish()
await Promise.resolve()
visible(true)
assert.equal(timers.size,0)
assert.equal(reads,2)
console.log("Stage coalescing, LRU, retry, visibility and teardown passed")
