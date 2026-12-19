import assert from "node:assert/strict"
import {setTimeout as sleep} from "node:timers/promises"
import {client,isolated} from "./fixture.mjs"

await isolated(async (_,launch)=>{
  const {system,call,request,stop}=await client(launch("connect-fixture"))
  async function waitFor(state){
    for(let n=0;n<100;n++){
      const view=await system()
      if(view.launcher===state)return view
      await sleep(50)
    }
    assert.fail("Missing launcher state "+state)
  }
  const initial=await system()
  assert.deepEqual([initial.launcher,initial.managed,initial.phase,initial.native,initial.lastFailure],[1,0,0,0,null])
  const connect=(code,headers)=>call("system","connect",code,headers)
  await connect(403,{Origin:undefined})
  await connect(403,{Origin:""})
  await connect(403,{Origin:"https://example.org"})
  await call("system","launcher=1",400)
  await connect(202)
  assert.equal((await system()).launcher,2)
  await connect(409)
  const failed=await waitFor(5)
  assert.equal(failed.launchFailed,0)
  assert.equal(failed.managed,0)
  assert.equal(failed.lastFailure.code,5)
  assert(failed.lastFailure.observedAtMs>0)
  assert.deepEqual((await waitFor(6)).lastFailure,failed.lastFailure)
  assert.match(await (await request("logs")).text(),/\[ERROR\]\[Session\] Request failed \(error 5\)/)
  await connect(202)
  assert.equal((await waitFor(3)).lastFailure,null)
  await connect(409)
  await stop()
})
