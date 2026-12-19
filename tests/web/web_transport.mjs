import assert from "node:assert/strict"
import {resolveObjectURL} from "node:buffer"
import {snapshotReader,visiblePoll} from "../../ui/src/api/polling.ts"
import {imageCache} from "../../ui/src/components/imageCache.ts"
import {stageCache} from "../../ui/src/operation/stage/stageCache.ts"

import {parseIndex, apiVersion, workspaceVersion} from "../../ui/src/api/apiContract.ts"

import {displayMessage,parseLog} from "../../ui/src/system/diagnostics.ts"
{
  const raw=String.raw`[2026-12-19 10:51:55.098][PID 1][1] Analytics: CSV exported: C:\App Data\runtime\exports\damage-1.csv`
  const [row]=parseLog(raw)
  assert.equal(displayMessage(row),"Analytics: CSV exported: exports/damage-1.csv")
  assert.equal(row.raw,raw)
  assert.equal(displayMessage({...row,message:"Loaded Operation from D:/app/runtime/cache/op.dll"}),"Loaded Operation from cache/op.dll")
  assert.equal(displayMessage({...row,level:"3"}),row.message)
  assert.equal(displayMessage({...row,message:"Loaded X from D:/external/X.dll"}),"Loaded X from D:/external/X.dll")
}

const info = {version:apiVersion, workspaceVersion, loaded:true, catalog:true, details:false, stages:1, operators:1}
const entry = {id:"main", code:"0-1", category:"MAIN", name:"Test", rarity:0}
const op = {...entry, id:"char_a", rarity:5}
const index = parseIndex(info, [entry], [op])
assert.equal(index.stages[0].id, entry.id)
assert.equal(index.ops[0].rarity, 5)
assert.equal(parseIndex({...info, version:99}, [], []), "incompatible")
assert.equal(parseIndex({...info, workspaceVersion:5}, [], []), "incompatible")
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

// Model fast navigation with unresolved requests and recycled DOM nodes.
const image = () => ({isConnected:true,hidden:false,src:""})
const pending = new Map()
const requested = []
const show = imageCache(path => new Promise((resolve,reject) => {
  requested.push(path)
  pending.set(path,{resolve,reject})
}), 6, 3)
const deliver = async (path,size=2) => {
  const reply = pending.get(path)
  assert.ok(reply,path)
  pending.delete(path)
  if (size) reply.resolve(new Blob(["x".repeat(size)]))
  else reply.reject(Error("missing"))
  await Promise.resolve()
}
const a=image(), b=image(), copy=image(), gone=image(), c=image()
show(a,"a")
show(copy,"a")
show(b,"b")
show(gone,"unused")
gone.isConnected=false
show(c,"c")
assert.deepEqual(requested,["avatars/a","avatars/b"])
await deliver("avatars/a")
assert.ok(a.src && a.src === copy.src)
assert.deepEqual(requested,["avatars/a","avatars/b","avatars/c"])
await deliver("avatars/b")
await deliver("avatars/c")
show(copy,"a")
const d=image()
show(d,"d")
await deliver("avatars/d",3)
assert.equal(resolveObjectURL(b.src),undefined)
assert.equal(resolveObjectURL(c.src),undefined)
assert.equal(resolveObjectURL(a.src).size,2)
const changing=image()
show(changing,"char_old",true)
show(changing,"char_new",true)
await deliver("images/char_old",0)
assert.ok(!requested.includes("avatars/char_old"))
await deliver("images/char_new",0)
await deliver("avatars/char_new")
assert.ok(changing.src && !changing.hidden)
show(changing,"missing")
await deliver("avatars/missing",0)
assert.ok(changing.hidden)
show(changing,"missing")
await deliver("avatars/missing")
assert.ok(!changing.hidden)
const bounded = imageCache(async () => new Blob(["a"]), 32, 1)
const firstIcon = image()
bounded(firstIcon,"one")
await Promise.resolve()
const secondIcon = image()
bounded(secondIcon,"two")
await Promise.resolve()
assert.equal(resolveObjectURL(firstIcon.src),undefined)
assert.equal(resolveObjectURL(secondIcon.src).size,1)
console.log("Image request limit, coalescing, byte budget, stale views and fallback passed")

{
  const requests=[], published=[]
  const reader=snapshotReader(signal=>new Promise((resolve,reject)=>{
    requests.push({signal,resolve,reject})
  }),value=>published.push(value))
  const old=reader.poll()
  assert.equal(reader.poll(),old)
  const current=reader.refresh()
  assert.ok(requests[0].signal.aborted)
  requests[0].resolve("stale")
  await old
  assert.equal(reader.poll(),current)
  requests[1].resolve("new")
  await current
  const leaving=reader.poll()
  reader.invalidate()
  assert.ok(requests[2].signal.aborted)
  requests[2].reject(Error("cancelled"))
  await leaving
  assert.deepEqual(published,["new"])
  const failed=reader.poll()
  requests[3].reject(Error("offline"))
  await failed
  assert.deepEqual(published,["new",undefined])
  console.log("Shared polling, forced refresh and late response isolation passed")
}
