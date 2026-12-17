import assert from "node:assert/strict"
import {createHash,randomUUID} from "node:crypto"
import {readFileSync,writeFileSync,mkdirSync,existsSync} from "node:fs"
import {join} from "node:path"
import {setTimeout as sleep} from "node:timers/promises"
import {client,isolated} from "./fixture.mjs"

const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex").slice(0,10)
await isolated(async(root,launch)=>{
  for(const name of ["exit","window","reminder","broker","cancel"])
    await launch(name+"-fixture").ok()
  const mode="single-"+randomUUID()
  const owner=launch(mode)
  const api=await client(owner)
  mkdirSync(join(root,"plugins"),{recursive:true})
  for(const name of ["extra.dll","workspace.dll","notes.txt","DAMAGE_METER.dll"])
    writeFileSync(join(root,"plugins",name),"")
  const initial=await api.system()
  assert.deepEqual(initial.plugins.map(p=>[p.key,p.id]),[
    ["ark.operation",1],["ark.analytics",2],["file:extra.dll",0]
  ])
  await api.call("system","plugin:0:1:"+owner.pid,400)
  assert.equal(initial.pid,owner.pid)
  assert.equal(initial.build,hash(process.argv[2]))
  await api.call("system","launcher=1",400)

  async function fixture(dir){
    const proc=launch("status-fixture",dir)
    assert.equal(await proc.line(),"ready")
    return {
      async step(name){proc.stdin.write(name+"\n");assert.equal(await proc.line(),"ok")},
      async close(){proc.stdin.end();await proc.ok()}
    }
  }
  async function status(phase=0,failed=0,error=0){
    const r=await api.system()
    assert.deepEqual(r.connection,{
      state:["closed","starting","waiting","restart","loading","core","failed"][phase],
      canAuthorize:!phase&&!r.missingFiles.length,canCancel:phase===2||phase===3
    })
    assert.deepEqual([r.phase,r.launchFailed,r.launchError,r.launcher,r.managed],
      [phase,failed,error,[1,2,7,8,9,3,10][phase],Number(!!phase)])
    if(failed){
      assert.equal(r.lastFailure.code,error)
      assert(r.lastFailure.observedAtMs>0)
    }else if(!phase || phase===5)assert.equal(r.lastFailure,null)
  }
  await status()
  const other=join(root,"other")
  mkdirSync(other)
  for(const dir of [other,root]){
    const f=await fixture(dir)
    await status(Number(dir===root))
    for(const [step,...expected] of [["wait",2],["load",4],["error",6,1,5],["restart",3,1,5],["load",4,1,5],["connect",5]]){
      await f.step(step)
      await status(...(dir===root?expected:[]))
    }
    await f.close()
    await status()
  }
  await sleep(1700)
  await Promise.all(Array.from({length:5},async()=>{
    const peer=launch(mode)
    await peer.ok()
    assert.equal(await peer.line(),undefined)
  }))
  assert(await owner.line()===api.url.href)
  const replacement=join(root,"updated-test.exe")
  writeFileSync(replacement,Buffer.concat([readFileSync(process.argv[2]),Buffer.from("second-test-build")]))
  for(const dir of [other,root]){
    await launch(mode,dir,replacement,dir===other).ok()
    await status()
  }
  const saved=join(root,"web-squad-1.json"), ini=join(root,"workspace.ini")
  assert(!existsSync(ini))
  writeFileSync(saved,'{"test":"saved"}')
  writeFileSync(ini,"[ui]\nbrowser=0\n")
  async function observe(){
    const watcher=launch("stop-fixture")
    assert.equal(await watcher.line(),"waiting")
    return watcher
  }
  let watcher=await observe()
  const updated=launch(mode,root,replacement,true)
  await owner.ok()
  const newer=await client(updated)
  await newer.call("system",undefined,401,api.auth)
  const after=await newer.system()
  assert.equal(after.build,hash(replacement))
  assert.equal(after.pid,updated.pid)
  assert.equal(readFileSync(saved,"utf8"),'{"test":"saved"}')
  assert.equal(readFileSync(ini,"utf8"),"[ui]\nbrowser=0\n")
  assert.equal(watcher.exitCode,null)
  await newer.call("stop",{},204)
  await watcher.ok()
  const fresh=await client(launch(mode))
  await updated.ok()
  assert(fresh.url.href!==api.url.href)
  watcher=await observe()
  const oldPid=(await fresh.system()).pid
  process.env.ARK_TEST_TRAY_RESTART="1"
  const ticket=launch(mode)
  delete process.env.ARK_TEST_TRAY_RESTART
  assert.equal(await ticket.line(),"ready")
  const restarted=await client(launch(mode))
  ticket.stdin.end()
  await ticket.ok()
  assert.notEqual((await restarted.system()).pid,oldPid)
  await restarted.call("system",undefined,401,fresh.auth)
  await sleep(350)
  assert.equal(watcher.exitCode,null)
  await restarted.stop()
  await watcher.ok()

  const crashed=launch(mode)
  await client(crashed)
  watcher=await observe()
  crashed.kill()
  await crashed.done
  await watcher.ok()

  const last=await client(launch(mode))
  const cancel=(code,headers)=>last.call("system","cancel-wait",code,headers)
  await cancel(409)
  watcher=await observe()
  const f=await fixture(root)
  for(const step of ["load","connect","restart"]){
    await f.step(step)
    await cancel(401,{Authorization:"Bearer invalid"})
    await cancel(step==="restart"?204:409)
  }
  await watcher.ok()
  await cancel(409)
  await f.close()
  await last.stop()
})
