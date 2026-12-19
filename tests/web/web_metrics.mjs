import assert from "node:assert/strict"
import {healing,compareRuns,breakdown,total,rate,progress,enemyStats,plot,selection} from "../../ui/src/live/metrics.ts"

const m={elapsed:30,rows:[{actual:3096},{actual:754}],series:[[1,100],[1,50],[5,10]]}
assert.equal(total(m),3850)
assert.equal(rate(300,30),10)
assert.ok(Number.isNaN(rate(0,0)))
assert.equal(progress(11,8),"3 / 11")
assert.equal(progress(11,0),"11 / 11")
for (const remaining of [-1,0.5,12,undefined]) assert.equal(progress(11,remaining),null)
assert.equal(progress(undefined,5),null)
assert.equal(plot(m).peak,150)
assert.equal(plot({elapsed:0}).peak,0)
const long=plot({elapsed:361,series:[[360,120],[0,90]]})
assert.equal(long.step,3)
assert.equal(long.peak,120)
assert.ok(long.path.split(" ").length<=360)
const records=[{time:4},{time:3},{time:2}]
assert.deepEqual(selection(records,3,2),[3,2])
assert.deepEqual(selection(records,1,4),[4,null])
assert.deepEqual(selection(records,4,4),[4,null])
assert.deepEqual(selection([],3,2),[null,null])
assert.deepEqual(selection(records,null,null),[4,null])
assert.deepEqual(selection(records,2,1),[2,null])

const clear = {hud:{enemyTotal:11, remaining:0, loggerKills:0, estimatedKills:11, estimatedLeaks:0}}
assert.deepEqual(enemyStats(clear,41),{done:"11 / 11",estimate:{kills:11,leaks:0}})
assert.deepEqual(enemyStats({...clear,partial:true}),{done:null,estimate:null})
assert.deepEqual(enemyStats({hud:{remaining:8,loggerKills:0}},11),{done:"3 / 11",estimate:null})
assert.deepEqual(enemyStats({hud:{remaining:0,kills:0}}),{done:null,estimate:null})
for (const patch of [{estimatedLeaks:-1},{estimatedKills:12},{estimatedKills:1.5},{remaining:12}])
  assert.equal(enemyStats({hud:{...clear.hud,...patch}}).estimate,null)

const measuredHud = {...clear.hud, countedKills:10, countedLeaks:1}
assert.deepEqual(enemyStats({hud:measuredHud},41),{done:"11 / 11",estimate:null,measured:{kills:10,leaks:1}})
assert.equal(enemyStats({hud:measuredHud,partial:true}).measured,undefined)
for (const patch of [{countedLeaks:undefined},{countedKills:0},{countedKills:12,countedLeaks:-1},{enemyTotal:undefined}])
  assert.equal(enemyStats({hud:{...measuredHud,...patch}},11).measured,undefined)

const left={elapsed:10,rows:[{id:"a",actual:30,types:[15,10,5,0],healing:7}],squad:{members:[{id:"a",skill:2},{id:"b"}]},plan:{a:{x:1,y:2,turn:3}}}
const right={elapsed:5,rows:[{id:"a",actual:25,types:[25,0,0,0]}],squad:{members:[{id:"a",skill:1}]},plan:{}}
assert.equal(healing(left),7)
assert.equal(healing(right),undefined)
assert.equal(total(left),30)
assert.deepEqual(breakdown(left),[15,10,5,0])
const diff=compareRuns(left,right)
assert.equal(diff[0].delta,5)
assert.equal(diff[0].dps,-2)
assert.deepEqual(diff[0].changes,["skill"])
assert.equal(diff[0].moved,true)
assert.equal(diff[1].only,"A")
