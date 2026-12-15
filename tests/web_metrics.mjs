import assert from "node:assert/strict"
import {total,rate,progress,plot,selection} from "../src/web/ui/metrics.ts"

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
