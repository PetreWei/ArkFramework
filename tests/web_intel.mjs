import assert from "node:assert/strict"
import {coordName,tiles,checkpoints,viewport,fragments,markers} from "../src/web/ui/intel.ts"

assert.equal(coordName(0,0),"A1")
assert.equal(coordName(25,9),"Z10")
assert.equal(coordName(26,1),"AA2")
const cell=key=>({key,terrain:"MELEE"})
const cells=[[cell("tile_flystart"),cell("tile_wall")],[cell("tile_end"),cell("tile_road")]]
const grid=tiles(cells)
assert.equal(grid[0].label,"B1")
assert.ok(grid[0].entry && grid[1].wall && grid[2].goal)
assert.equal(grid[2].label,"A1")
assert.deepEqual(viewport(100,50,0,50,-5),{zoom:1,x:0,y:0})
assert.deepEqual(viewport(100,50,6,999,-999),{zoom:4,x:150,y:-75})
const base={enemy:0,wave:1,fragment:2,branch:"",delay:2,interval:3,count:3,route:0}
const events=[base,{...base,enemy:1,delay:9},{...base,branch:"A",conditional:true},
  {...base,branch:"B"},{...base,fragment:3,route:-1}]
const intel={cells,events,routes:[[[0,1],[1,0]]]}
assert.deepEqual(checkpoints(intel,0),[[24,24],[74,74]])
for(const index of [-1,2,3,4,5])assert.deepEqual(checkpoints(intel,index),[])
const all=fragments(events,-1)
assert.deepEqual(all.map(g=>g.indexes),[[0,1],[2],[3],[4]])
assert.equal(all[0].duration,15)
assert.equal(fragments(events,0)[0].duration,10)
assert.deepEqual(fragments(events,2),[])
assert.deepEqual(markers(base,10),[20,50,80])
assert.deepEqual(markers({...base,count:0},10),[])
const many=markers({...base,count:200,delay:0,interval:1},199)
assert.equal(many.length,80)
assert.equal(many[0],0)
assert.equal(many.at(-1),100)
