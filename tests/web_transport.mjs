import assert from "node:assert/strict"
import {visiblePoll} from "../src/web/ui/polling.ts"
import {stageCache} from "../src/web/ui/stageCache.ts"

import {parseIndex, apiVersion, workspaceVersion} from "../src/web/ui/contract.ts"

const info = {version:apiVersion, workspaceVersion, loaded:true, catalog:true, details:false, stages:1, operators:1}
const entry = {id:"main", code:"0-1", category:"MAIN", name:"Test", rarity:0}
const op = {...entry, id:"char_a", rarity:5}
const index = parseIndex(info, [entry], [op])
assert.equal(index.stages[0].id, entry.id)
assert.equal(index.ops[0].rarity, 5)
assert.equal(parseIndex({...info, version:99}, [], []), "incompatible")
assert.equal(parseIndex({...info, workspaceVersion:99}, [], []), "incompatible")
for (const bad of [null, {}, {...info, catalog:"yes"}, {...info, stages:0}, {...info, loaded:false},
                   {...info, catalog:false, details:true}]) {
  assert.equal(parseIndex(bad, [entry], [op]), "invalid")
}
assert.equal(parseIndex({...info, stages:2}, [entry,entry], [op]), "invalid")
assert.equal(parseIndex(info, [entry], [{...op, id:null}]), "invalid")
assert.equal(parseIndex({...info, loaded:false, stages:0, operators:0, catalog:false}, [], []).ops.length, 0)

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
