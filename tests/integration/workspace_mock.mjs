import {execFileSync} from "node:child_process"
import assert from "node:assert/strict"
import {utimesSync,mkdirSync,writeFileSync,readFileSync,existsSync,unlinkSync,readdirSync} from "node:fs"
import {join} from "node:path"
import {DatabaseSync} from "node:sqlite"
import {client,isolated} from "../web/fixture.mjs"

const eq=assert.deepEqual
const stage="main_00-01"
const member={id:"char_286_cast3",elite:0,level:30,potential:6,skill:0,skillLevel:1,module:"",moduleLevel:0}
const squad={stage,label:"0-1",members:[member]}

async function historyChecks(root,call){
  eq(await call("history"),[])
  const dir=join(root,"trial-history")
  mkdirSync(dir)
  const path=i=>join(dir,(1700000000000+i)+".json")
  const row=time=>({time,rows:[],series:[],squad:{members:[]}})
  const save=(i,data)=>writeFileSync(path(i),JSON.stringify(data))
  for(let i=0;i<52;i++)save(i,row(i))
  writeFileSync(path(99),"not json")
  save(98,row("bad"))
  save(97,{time:97,rows:[],series:[],stage:"s",code:7})
  eq((await call("history")).map(r=>r.time),Array.from({length:50},(_,i)=>51-i))
  eq((await call("history/50")).map(r=>r.time),[1,0])
  eq(await call("history/100"),[])
  save(100,row(100))
  eq((await call("history"))[0].time,100)
  unlinkSync(path(100))
  eq((await call("history"))[0].time,51)
  assert(existsSync(join(root,"history-index.db")))
  let stamp=1700000000
  async function replay(life,remaining,fields={},partial=false){
    const raw=JSON.stringify({...row(51),stage,partial,hud:{kills:0,life,remaining,
      estimatedKills:99,estimatedLeaks:99,enemyTotal:99,...fields}}).replace('"overflow"','18446744073709551615')
    writeFileSync(path(51),raw)
    utimesSync(path(51),stamp,++stamp)
    const {hud}=(await call("history"))[0]
    eq(readFileSync(path(51),"utf8"),raw)
    assert(hud.loggerKills===0 && !("kills" in hud))
    return hud
  }
  for(const [validKills,validLeaks] of [[11,0],[0,0],[3,2]]){
    const hud=await replay(null,11-validKills-validLeaks,{schedulerTotal:11,schedulerKills:42,validKills,validLeaks})
    eq([hud.countedKills,hud.countedLeaks,hud.enemyTotal],[validKills,validLeaks,11])
    assert(!("estimatedKills" in hud))
  }
  const exact={schedulerTotal:11,validKills:11,validLeaks:0}
  for(const args of [[20,0,exact,true],[20,0,{...exact,validKills:0}],
    [20,0,{schedulerTotal:12,validKills:11}],[null,0,{countedKills:11,countedLeaks:0}],
    ...[-1,"overflow"].map(validKills=>[null,0,{schedulerTotal:11,validKills,validLeaks:12}])]){
    const hud=await replay(...args)
    for(const key of ["countedKills","countedLeaks","estimatedKills","estimatedLeaks"])assert(!(key in hud),JSON.stringify({args,hud}))
  }
  eq((await replay(20,0,{schedulerTotal:11,validKills:11})).estimatedKills,11)
  const clear=await replay(20,0)
  eq([clear.enemyTotal,clear.estimatedKills,clear.estimatedLeaks],[11,11,0])
  eq((await call("history?stage="+stage))[0].hud,clear)
  eq(await call("history?stage=main_01-07"),[])
  eq(await call("history/1?stage="+stage),[])
  const leak=await replay(19,5)
  eq([leak.estimatedKills,leak.estimatedLeaks],[5,1])
  assert(!("estimatedKills" in await replay(16,8)))
  for(const hud of [await replay(20,0,{},true),await replay(20,12)])
    for(const key of ["enemyTotal","estimatedKills","estimatedLeaks"])assert(!(key in hud))
}

async function battleChecks(api,pipe,seen){
  const {call,request}=api
  const entered=Promise.withResolvers(), release=Promise.withResolvers()
  let active=false, first=true
  async function respond(){
    for await(const line of pipe.lines){
      const msg=JSON.parse(line)
      eq(msg.protocol,1)
      seen.push(msg.action)
      if(msg.action==="start" && first){
        first=false
        entered.resolve()
        await release.promise
        pipe.stdin.write("\n")
        continue
      }
      if(msg.action==="start"){
        eq(msg.stage,stage)
        assert(!active)
        active=true
      }else if(msg.action==="end"){
        assert(active && msg.runId==="fixture-1")
        active=false
      }
      const reply={protocol:1,id:msg.id,connected:true,instance:"fixture",ready:!active,
        owned:active,runId:active?"fixture-1":""}
      if(active){
        reply.tick=seen.length
        reply.field={token:7,frame:seen.length,tiles:[{x:1,y:2}],units:[{x:seen.length}],events:[]}
      }
      if(active)reply.damage={available:true,elapsed:5,ended:false,rows:[{id:member.id,actual:550,healing:0}]}
      pipe.stdin.write(JSON.stringify(reply)+"\n")
    }
  }
  void respond()
  const start={action:"start",instance:"fixture",stage,members:[member.id]}
  eq((await call("battle")).instance,"fixture")
  await call("battle",{...start,action:"sync"},400)
  const lost=call("battle",start)
  await entered.promise
  try {eq((await call("battle",start)).error,"busy")}
  finally {release.resolve()}
  eq((await lost).error,"unconfirmed")
  assert((await call("battle")).ready)
  await call("battle",{action:"end",instance:"fixture"},400)
  eq(seen,["status","start","status"])
  for(let i=0;i<25;i++)assert((await call("battle")).ready)
  const response=await request("events?battle=1")
  let text=""
  for await(const chunk of response.body){
    text+=Buffer.from(chunk).toString()
    if(/event: battle\r?\ndata: .+\n/.test(text))break
  }
  const live=JSON.parse(text.match(/event: battle\r?\ndata: (.+)/)[1])
  assert(live.ready && live.instance==="fixture")
  const index=seen.length
  const launched=await call("battle",start)
  assert(launched.owned && !launched.ready)
  const {runId,damage}=await call("battle")
  eq(runId,"fixture-1")
  eq(runId,launched.runId)
  assert(damage.available && !damage.ended)
  eq(damage.rows[0].actual/damage.elapsed,110)
  const updates=await request("events?battle=1&delta=1")
  let stream=""
  for await(const chunk of updates.body){
    stream+=Buffer.from(chunk).toString()
    if(/event: battle-update\r?\ndata: .+\n/.test(stream))break
    if(stream.length>16000)throw Error("No battle update")
  }
  const base=JSON.parse(stream.match(/event: battle\r?\ndata: (.+)/)[1])
  const change=JSON.parse(stream.match(/event: battle-update\r?\ndata: (.+)/)[1])
  eq(change.streamDelta,{tick:base.tick,reuse:["tiles","events"]})
  assert(!change.field.tiles && change.field.units[0].x>base.field.units[0].x)
  const ended=await call("battle",{action:"end",instance:"fixture",runId})
  assert(ended.ready && !ended.owned && (await call("battle")).ready)
  eq(seen.slice(index).filter(action=>action!=="status"),["start","end"])
}

await isolated(async(base,launch)=>{
  const root=join(base,"unpacked 8.x")
  for(const folder of ["config","data","plugins"])mkdirSync(join(root,folder),{recursive:true})
  writeFileSync(join(root,"plugins/ArkOperation.dll"),"")
  writeFileSync(join(root,"data/resource-index.tsv"),
    "ark-resources-v1\t1\t1\nS\tmain_00-01\tTest\t0-1\tMAIN\t0\nC\tchar_286_cast3\tTest\tT1\tWARRIOR\t1\n")
  const enemy={lifePointReduce:1,notCountInTotal:false}
  writeFileSync(join(root,"data/enemy-index.json"),JSON.stringify({"enemy_1007_slime@0":enemy,"enemy_1002_nsabr@0":enemy}))
  writeFileSync(join(root,"mock-only"),"")
  const pipe=launch("pipe-fixture",root)
  eq(await pipe.line(),"ready")
  const seen=[]
  const host=launch("180",root)
  const api=await client(host)
  let {call}=api
  const status=await call("status")
  assert(status.details && status.workspaceVersion===6)
  await historyChecks(root,call)
  await call("squads",{extra:"x".repeat(20000)},400)
  await call("battle",{extra:"x".repeat(20000)},413)
  const database=join(root,"workspace.db")
  function sql(fn){
    const db=new DatabaseSync(database)
    try {fn(db,query=>Object.values(db.prepare(query).get())[0])}
    finally {db.close()}
  }
  const catalog=await call("catalog")
  assert(!("slots" in catalog) && "filters" in catalog && !existsSync(database))
  const file=n=>join(root,"config","web-squad-"+n+".json")
  writeFileSync(file(2),JSON.stringify(squad))
  writeFileSync(file(3),"not json")
  writeFileSync(file(5),"x".repeat(16385))
  const slots=()=>call("squads")
  const put=(slot,squad,expected=null,code=200)=>call("squads",{slot,expected,squad},code)
  eq(await slots(),Array(26).fill(null))
  eq((await put(2,squad))[1],squad)
  sql(db=>db.exec("insert into squads values(3, 'not json')"))
  eq((await put(3,squad)).error,"slot-corrupt")
  eq(readFileSync(file(3),"utf8"),"not json")
  assert(!existsSync(file(1)))
  const save=label=>put(1,{...squad,label})
  const results=await Promise.all(["A","B"].map(save))
  const winner=results.find(Array.isArray)
  eq(results.find(r=>!Array.isArray(r)),{error:"slot-conflict",slots:winner})
  await call("training",undefined,404)
  eq(await slots(),winner)
  eq(winner[1],squad)
  eq(JSON.parse(readFileSync(file(2))),squad)
  assert(!existsSync(file(1)))
  await call("battle",{action:"saveSlot",slot:1,expected:null,squad},400)
  const expanded={...squad,name:"Team 6",notes:"1-7",tags:"test",favorite:true}
  const expected=[...winner]
  expected[5]=expanded
  eq(await put(6,expanded),expected)
  eq(await slots(),expected)
  eq((await put(6,squad)).error,"slot-conflict")
  await put(27,squad,null,400)
  const empty={...expanded,name:"Blank",members:[]}
  expected[6]=empty
  eq(await put(7,empty),expected)
  eq(await slots(),expected)
  await put(4,null,null,400)
  eq(await put(6,null,empty),{error:"slot-conflict",slots:expected})
  expected[5]=null
  eq(await put(6,null,expanded),expected)
  eq(await put(7,null,empty),winner)
  const remaining=[winner[0],null,false,...Array(23).fill(null)]
  eq(await put(2,null,squad),remaining)
  eq(await slots(),remaining)
  const trusted={...squad,members:[{...member,trust:2}]}
  eq((await put(4,trusted))[3],trusted)
  await put(4,{...squad,members:[{...member,trust:201}]},trusted,400)
  eq((await slots())[3],trusted)
  eq((await put(3,null,squad)).error,"slot-corrupt")
  eq(seen,[])
  sql((db,value)=>{
    eq(value("pragma integrity_check"),"ok")
    eq(value("pragma user_version"),3)
    db.exec("update squads set body='broken' where slot=1")
  })
  eq((await save("C")).error,"slot-corrupt")
  eq((await slots())[0],false)
  eq(await call("catalog"),catalog)
  await battleChecks(api,pipe,seen)
  if(process.argv.includes("--soak")){
    function workingSet(){
      const row=execFileSync("tasklist.exe",["/fi","PID eq "+host.pid,"/fo","csv","/nh"],{encoding:"utf8",windowsHide:true})
      const kb=Number(row.trim().split('","').at(-1).replace(/\D/g,""))
      assert(kb>0,row)
      return +(kb/1024).toFixed(2)
    }
    const samples=[workingSet()], timings={battle:[],squads:[]}
    const started=performance.now()
    for(let i=0;i<1000;i++){
      const t=performance.now()
      assert((await call("battle")).ready)
      timings.battle.push(performance.now()-t)
      if(i%20===0){
        const before=performance.now()
        eq((await slots())[0],false)
        timings.squads.push(performance.now()-before)
      }
      if(i%100===99)samples.push(workingSet())
    }
    for(const [key,times] of Object.entries(timings)){
      times.sort((a,b)=>a-b)
      const percentile=p=>{
        const n=p*(times.length-1), low=Math.floor(n)
        return (times[low]+(times[Math.ceil(n)]-times[low])*(n-low)).toFixed(2)
      }
      console.log(key,"ms p50/p95/max",percentile(.5),percentile(.95),percentile(1))
    }
    console.log("1000 polls, 50 squad reads, seconds",((performance.now()-started)/1000).toFixed(2),"working set MiB",samples)
  }
  assert(!readdirSync(root,{recursive:true}).some(name=>name.endsWith(".lock")))
  await api.stop()
  writeFileSync(file(2),JSON.stringify({...squad,label:"legacy change"}))
  const reopened=await client(launch("180",root))
  call=reopened.call
  eq((await slots())[1],null)
  eq(await call("catalog"),catalog)
  sql(db=>db.exec("pragma user_version=1; create table extra_squads(slot integer primary key,body text not null); insert into extra_squads values(4,'invalid')"))
  await call("squads",undefined,500)
  sql((db,value)=>{
    eq(value("pragma user_version"),1)
    eq(value("select slot from extra_squads"),4)
    eq(value("select count(*) from sqlite_master where name='squads_old'"),0)
    db.exec("delete from extra_squads")
    db.prepare("insert into extra_squads values(26,?)").run(JSON.stringify(expanded))
  })
  const migrated=await slots()
  eq(migrated.length,26)
  eq(migrated[25],expanded)
  eq(migrated[3],trusted)
  await put(27,empty,null,400)
  eq((await put(26,empty,expanded))[25],empty)
  sql((db,value)=>{
    eq(value("pragma user_version"),3)
    eq(value("select count(*) from sqlite_master where name='extra_squads'"),0)
    eq(value("select body from squads where slot=1"),"broken")
    db.exec("delete from squads where slot>5; pragma user_version=1")
  })
  eq((await slots())[3],trusted)
  sql((db,value)=>{
    eq(value("pragma user_version"),3)
    db.exec("create table old_slots as select * from squads; drop table squads; alter table old_slots rename to squads")
    db.prepare("insert into squads values(26,?),(27,?)").run(JSON.stringify(empty),JSON.stringify(squad))
    db.exec("pragma user_version=2")
  })
  eq(await slots(),[...migrated.slice(0,25),empty])
  sql((db,value)=>{
    eq(value("pragma user_version"),3)
    assert.throws(()=>db.exec("insert into squads values(27,'invalid')"),/constraint/i)
    db.exec("pragma user_version=99")
  })
  await call("squads",undefined,500)
  eq(await call("catalog"),catalog)
  sql((db,value)=>eq(value("pragma user_version"),99))
  await reopened.stop()
})
