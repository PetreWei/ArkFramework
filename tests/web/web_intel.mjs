import assert from "node:assert/strict"
import {enemySpeed,excludedSpawns,firstCharge,vanguardBonus,enemyRadius,timingFor,clockLabel,routeCells,placementIssue,playback,trajectory,positionAt,routeSegments,routePosition,traceRoute,attackArea,spawnOffset,coordName,tiles,checkpoints,viewport,fragments,markers} from "../../ui/src/operation/intelligence/intel.ts"

import {restoreStreamFrame} from "../../ui/src/api/streamFrame.ts"
{
  const base={tick:27,instance:"fixture",runId:"a",field:{token:7,frame:1,tiles:[{x:1}],units:[{}],cards:[{}]}}
  const update=()=>({...base,tick:28,field:{token:7,frame:3,units:[]},streamDelta:{tick:27,reuse:["tiles"]}})
  const next=restoreStreamFrame(base,update())
  assert.deepEqual(next.field,{token:7,frame:3,units:[],tiles:[{x:1}]})
  assert.equal(base.field.units.length,1)
  assert.throws(()=>restoreStreamFrame(undefined,update()))
  assert.throws(()=>restoreStreamFrame({...base,runId:"other"},update()))
  assert.throws(()=>restoreStreamFrame({...base,tick:42},update()))
  assert.throws(()=>restoreStreamFrame(base,{...update(),streamDelta:{tick:27,reuse:["__proto__"]}}))
  assert.deepEqual(restoreStreamFrame(undefined,base),base)
}
assert.equal(coordName(0,0),"A1")
assert.equal(coordName(-2,3),"—")
assert.equal(coordName(2,-1),"—")
assert.equal(coordName(25,9),"Z10")
assert.equal(coordName(26,1),"AA2")
const counts=[{id:"soldier",count:8},{id:"civilian",count:2}]
assert.equal(excludedSpawns(counts),0)
assert.equal(excludedSpawns(counts,{civilian:{notCountInTotal:true}}),2)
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

assert.equal(spawnOffset(base,50),8)
assert.equal(spawnOffset({...base,delay:0.1,interval:0.2},1),0.3)
assert.deepEqual(attackArea([[1,0]],2,2,1),[[2,3]])
const terrain=["111","101","111"]
const walk={start:[0,1],end:[2,1],mode:"WALK",diagonal:true,steps:[]}
const path=traceRoute(terrain,walk)
assert.equal(path.lines[0].length,5)
assert.ok(path.lines[0].every(([x,y])=>x!==74||y!==74))
assert.equal(traceRoute(terrain,{...walk,mode:"FLY"}).lines[0].length,2)
const unknown=traceRoute(terrain,{...walk,mode:"E_NUM"})
assert.equal(unknown.incomplete,true)
assert.deepEqual(unknown.lines,[])
assert.deepEqual(trajectory(unknown,1,0),[])
const blocked=traceRoute(["101","101","101"],walk)
assert.equal(blocked.incomplete,true)
assert.deepEqual(blocked.lines,[])
const warp=traceRoute(terrain,{...walk,steps:[
  ["WAIT_FOR_SECONDS",4],["DISAPPEAR",0],["APPEAR_AT_POS",[2,0]]
]})
assert.equal(warp.waits[0].time,4)
assert.deepEqual(warp.lines,[[[124,124],[124,74]]])

const disconnected=routeSegments([[[0,0],[0,0],[0,50]],[[200,0],[250,0]]])
assert.equal(disconnected.distance,100)
assert.deepEqual(routePosition(disconnected,25),[0,25])
assert.deepEqual(routePosition(disconnected,50),[200,0])
assert.deepEqual(routePosition(disconnected,175),[225,0])
assert.equal(routePosition(routeSegments([]),1),undefined)
const special=tiles([[cell("tile_lava"),cell("tile_road")]],{
  heights:["01"],devices:{"1,0":"device"},blocked:[[1,0]]
})
assert.ok(special[0].hazard && special[1].blocked && special[1].wall)
assert.equal(special[1].device,"device")

const timed=trajectory(warp,1,2)
assert.equal(positionAt(timed,1),undefined)
assert.deepEqual(positionAt(timed,5),[24,74])
assert.deepEqual(positionAt(timed,6.5),[124,99])
assert.equal(positionAt(timed,7),undefined)
assert.ok(traceRoute(terrain,{...walk,steps:[[8,0]]}).incomplete)
const seq=playback({events:[base,{...base,conditional:true},{...base,branch:"x"}],enemies:[{speed:"2"}]},
  {routes:[walk],walk:terrain},[0,1,2])
assert.equal(seq.skipped,6)
assert.equal(seq.tracks.length,3)
assert.equal(seq.duration,10)

const hidden=trajectory(traceRoute(terrain,{...walk,steps:[
  ["DISAPPEAR",0],["WAIT_FOR_SECONDS",3],["APPEAR_AT_POS",[2,0]]
]}),1,0)
assert.equal(positionAt(hidden,2),undefined)
assert.deepEqual(positionAt(hidden,3.5),[124,99])
assert.equal(tiles([[cell("tile_deepwater")]])[0].water,true)
assert.equal(tiles([[cell("tile_tunel_in")]])[0].portal,true)
assert.equal(tiles([[cell("tile_hole")]])[0].pit,true)
const pitGrid=[[cell("tile_road"),cell("tile_hole"),cell("tile_road")],[]]
const edge={...walk,start:[0,1],end:[2,1],diagonal:false}
assert.equal(traceRoute(["111","111"],edge,pitGrid).lines[0].length,5)
assert.equal(traceRoute(["111","000"],edge,pitGrid).lines[0].length,3)
const loop=traceRoute(["111","111"],{...edge,steps:[["PATROL_MOVE",[0,0]],["PATROL_MOVE",[1,0]]]})
assert.equal(loop.patrol,true)
assert.deepEqual(loop.nodes.at(-1),[24,74])
assert.deepEqual(trajectory(loop,1,0),[])
const tunnel=traceRoute(terrain,{...walk,steps:[["DISAPPEAR",2],["APPEAR_AT_POS",[2,0]]]})
assert.equal(positionAt(trajectory(tunnel,1,0),1),undefined)
assert.deepEqual(positionAt(trajectory(tunnel,1,0),2),[124,124])
const wave=traceRoute(terrain,{...walk,steps:[["WAIT_CURRENT_WAVE_TIME",10]]})
assert.deepEqual(trajectory(wave,1,0),[])
assert.equal(trajectory(wave,1,0,3,2)[0].end,5)
assert.equal(trajectory(wave,1,3,0,2)[0].end,8)
assert.deepEqual(trajectory(traceRoute(terrain,{...walk,steps:[["WAIT_BOSSRUSH_WAVE",0]]}),1,0),[])
const shifted=traceRoute(terrain,{...walk,spawnOffset:[0.2,0],steps:[["MAP_OFFSET_MOVE",[0,2],[0.1,-0.1]],["WAIT_FOR_SECONDS",2]]})
assert.deepEqual(shifted.nodes[0],[34,74])
assert.deepEqual(shifted.lines[0].at(-1),shifted.waits[0].point)
assert.equal(shifted.lines[1][0][0],29)
const delayed=traceRoute(terrain,{...walk,steps:[["WAIT_CURRENT_FRAGMENT_TIME",6]]})
assert.equal(trajectory(delayed,1,0,4)[0].end,2)
assert.equal(trajectory(delayed,1,4)[0].end,6)

const map={cells:[[cell("tile_road"),cell("tile_wall"),cell("tile_road")]]}
const meta={heights:["010"],deployment:["231"],mobility:["320"],blocked:[],excluded:[],stats:{characterLimit:1}}
const profiles={units:{a:{position:"MELEE"},b:{position:"RANGED"}}}
const field=tiles(map.cells,meta)
assert.equal(field[0].wall,false)
assert.equal(field[0].terrain,"RANGED")
assert.equal(field[1].mobility,"2")
assert.equal(placementIssue(map,meta,profiles,{},"a",0,0),"position")
assert.equal(placementIssue(map,meta,profiles,{},"b",0,0),undefined)
assert.equal(placementIssue(map,meta,profiles,{a:{x:2,y:0}},"b",1,0),"limit")
assert.equal(placementIssue(map,meta,profiles,{a:{x:2,y:0}},"a",1,0),undefined)
assert.equal(placementIssue(map,meta,profiles,{a:{x:1,y:0}},"b",1,0),"occupied")
assert.equal(placementIssue(map,{...meta,devices:{"1,0":"trap"}} ,profiles,{},"a",1,0),"occupied")
assert.equal(placementIssue(map,{...meta,blocked:[[1,0]]},profiles,{},"a",1,0),"restricted")
assert.equal(placementIssue(map,{...meta,excluded:["a"]},profiles,{},"a",1,0),"restricted")

assert.deepEqual([...routeCells(disconnected.segments.map(s=>[[s.a,s.b],[s.a+s.dx,s.b+s.dy]]))],["0,0","0,1","4,0","5,0"])
assert.deepEqual([...routeCells([[[24,24],[124,124],[24,24]]])],["0,0","1,1","2,2"])
assert.deepEqual([...routeCells([[[124,74],[24,24]]])],["2,1","1,1","1,0","0,0"])
assert.deepEqual([...routeCells([[[44,24],[74,74]]])],["0,0","1,0","1,1"])
assert.equal(routeCells([]).size,0)

const branchEvent={...base,branch:"gate",conditional:true,route:0}
const mixed={events:[base,branchEvent,{...base,conditional:true}],enemies:[{speed:"1"}]}
const routes={routes:[walk],extraRoutes:[{...walk,mode:"FLY",start:[0,0]}],walk:terrain}
const normal=playback(mixed,routes,[0,1,2])
assert.equal(normal.tracks.length,3)
assert.equal(enemySpeed({speed:"1"},{moveMultiplier:0.5}),0.5)
assert.equal(enemySpeed({speed:"1"},{moveMultiplier:0.5,move_speed:200}),1)
const slow=playback(mixed,{...routes,stats:{moveMultiplier:0.5}},[0])
const travel=result=>result.tracks[0].track.at(-1).end-result.tracks[0].time
assert.equal(travel(slow),2*travel(normal))
assert.equal(normal.conditional,6)
assert.equal(normal.skipped,6)
const scenario=playback(mixed,routes,[0,1,2],true)
assert.equal(scenario.tracks.length,9)
assert.deepEqual(scenario.tracks[3].track[0].from,[24,124])
assert.deepEqual(scenario.tracks[0].track[0].from,[24,74])
assert.equal(playback(mixed,{...routes,extraRoutes:[]},[1],true).skipped,3)

const schedule={"1:2":{start:3.1,gates:0},"1:3":{start:29,gates:1}}
assert.equal(clockLabel(timingFor(schedule,base),0.2),"≈3.3s")
assert.equal(clockLabel(timingFor(schedule,{...base,fragment:3}),3),"≈32s + Δ")
assert.equal(clockLabel(timingFor(schedule,branchEvent),2),"+2s")
assert.equal(clockLabel(timingFor(undefined,base),0),"+0s")

assert.equal(enemyRadius({applyWay:"RANGED",values:{rangeRadius:1.75}}),87.5)
assert.equal(enemyRadius({applyWay:"ALL",values:{rangeRadius:2}}),100)
assert.equal(enemyRadius({applyWay:"MELEE",values:{rangeRadius:2}}),0)
assert.equal(enemyRadius({applyWay:"RANGED",values:{rangeRadius:-1}}),0)
assert.equal(enemyRadius(),0)

const sp=[25,40,"INCREASE_WITH_TIME",1]
assert.equal(firstCharge(sp,20,12).ready,23)
const missing=[null,40,"INCREASE_WITH_TIME",1]
assert.equal(firstCharge(missing,20,12),undefined)
assert.equal(firstCharge(missing,20,12,0).ready,60)
assert.equal(firstCharge(sp,NaN,12).ready,undefined)
assert.equal(firstCharge(sp,20,12,0).ready,60)
assert.equal(firstCharge(sp,20,12,40).ready,20)
assert.equal(firstCharge([0,5,"INCREASE_WHEN_ATTACK",1],20,0).ready,undefined)
assert.equal(firstCharge(sp,undefined,0).ready,undefined)
const buffs={base:[[2,1,1,6,0],[2,1,5,8,0]],upgrades:{x:[[],[[2,60,5,8,2]]]}}
const source={elite:2,level:90,potential:5,module:"x",moduleLevel:2}
assert.deepEqual(vanguardBonus(buffs,source).slice(3),[8,2])
assert.deepEqual(vanguardBonus(buffs,{...source,potential:1}).slice(3),[6,0])
assert.equal(vanguardBonus(buffs,{...source,elite:1}),undefined)

const {chargeSeconds,contact,movementTracker,footTrack}=await import("../../ui/src/live/liveModel.ts")
{
  const path=footTrack([[11,1,0],[12,1.1,0],[13,1.1,0.1]],9,6)
  assert(Math.abs(path.speed-3)<1e-8)
  assert(path.points.startsWith("75,275 "))
  assert.equal(footTrack([[11,1,0],[13,1.1,0]],9,6),undefined)
  assert.equal(footTrack([[11,1,0],[12,5,0]],9,6),undefined)
  assert.equal(footTrack([[11,1,0],[12,NaN,0]],9,6),undefined)
}
const ally={id:"a",enemy:false,x:1,y:1,hp:1,range:[[2,1]],sp:7,maxSp:10}
const foe={id:"b",enemy:true,x:2,y:1,hp:1,instance:7}
assert.equal(contact(ally,foe),"range")
assert.equal(contact(foe,ally),"range")
assert.equal(contact(ally,{...foe,x:1}),"same")
assert.equal(contact(ally,{...foe,hp:0}),undefined)
assert.equal(contact(ally,ally),undefined)
const build={id:"a",skill:1,skillLevel:1}
const timing={skills:{a:[[[0,10,"INCREASE_WITH_TIME",1]]]}}
assert.equal(chargeSeconds(ally,build,timing),3)
for(const patch of [{active:true},{ready:true},{maxSp:11},{sp:-1},{sp:NaN}])
  assert.equal(chargeSeconds({...ally,...patch},build,timing),undefined)
assert.equal(chargeSeconds(ally,build,{skills:{a:[[[0,10,"INCREASE_WHEN_ATTACK",1]]]}}),undefined)
const trackTiles=movementTracker()
const sample=(frame,x,token=1)=>trackTiles({frame,token,units:[{...foe,x}]}).get(7).from
assert.equal(sample(1,2),undefined)
assert.deepEqual(sample(3,3),[2,1])
assert.deepEqual(sample(4,3),[2,1])
assert.equal(sample(5,4,2),undefined)
assert.equal(sample(1,1,2),undefined)
trackTiles(undefined)
assert.equal(sample(2,3,2),undefined)

const {groundCandidate,groundRadius,spTracker,chargeWindow}=await import("../../ui/src/live/liveModel.ts")
assert.ok(groundRadius<Math.SQRT1_2)
assert.equal(groundCandidate(ally,foe,1,"WALK"),true)
assert.equal(groundCandidate(ally,{...foe,y:2},1,"WALK"),false)
assert.equal(groundCandidate(ally,{...foe,x:1},1,"WALK",2),false)
assert.equal(groundCandidate(ally,foe,3,"FLY"),false)
assert.equal(groundCandidate(ally,foe,3,undefined),false)
const observe=spTracker()
const tick=(frame,sp,token=1,active=false)=>observe({frame,token,units:[{...ally,instance:4,sp,active}]}).get(4)
assert.equal(chargeWindow(3,1,tick(100,7)),"2–3")
assert.equal(chargeWindow(2,1,tick(104,8)),"1.9–2")
assert.equal(chargeWindow(2,1,tick(119,8)),"1.4–1.5")
assert.equal(chargeWindow(2,1,tick(119,8)),"1.4–1.5")
assert.equal(chargeWindow(2,1,tick(133,8)),"1–1.1")
assert.equal(chargeWindow(2,1,tick(134,8)),"1–2")
assert.equal(tick(135,8,1,true),undefined)
assert.equal(tick(136,9).tick,undefined)
assert.equal(tick(137,7).tick,undefined)
assert.equal(tick(138,9).tick,undefined)
assert.equal(tick(139,7,2).tick,undefined)
assert.equal(tick(190,8,2).tick,undefined)

const {attribute,attackInterval,hitComparison,hitsToDefeat}=await import("../../ui/src/operation/intelligence/combatMath.ts")
assert.equal(attribute(1000,{rate:-0.4+2,finalFlat:500,factors:[-0.4]}),1860)
assert.equal(attribute(100,{flat:25,rate:1,finalFlat:50,factors:[2,0.25]}),150)
assert.equal(attribute(100,{rate:-2,finalFlat:10}),10)
assert.equal(attackInterval(1.2,100),1.2)
assert.equal(attackInterval(1,0),5)
assert.equal(attackInterval(3,700),0.5)
assert.deepEqual(hitComparison(769,50,0),{physical:719,arts:769,trueDamage:769})
assert.deepEqual(hitComparison(100,1000,100),{physical:5,arts:5,trueDamage:100})
assert.deepEqual(hitComparison(100,50,70,{scale:2,bonus:20,
  armorPen:{flat:10,fraction:0.5},artsPen:{flat:20,fraction:0.5}}),
  {physical:200,arts:165,trueDamage:220})
assert.deepEqual(hitComparison(80,5,0,{armorPen:{flat:10}}),{physical:80,arts:80,trueDamage:80})
assert.equal(hitComparison(100,NaN,30),undefined)

assert.equal(hitsToDefeat(1050,769),2)
assert.equal(hitsToDefeat(550,769),1)
assert.equal(hitsToDefeat(1100,550),2)
assert.equal(hitsToDefeat(1100.01,550),3)
assert.equal(hitsToDefeat(2.1,0.3),7)
assert.equal(hitsToDefeat(100,0),undefined)
assert.equal(hitsToDefeat(NaN,20),undefined)

const {impact,healing,roundEven,stackedAttribute}=await import("../../ui/src/operation/intelligence/combatMath.ts")
assert.deepEqual([-2.5,-1.5,0.5,1.5,2.5,3.5].map(roundEven),[-2,-2,0,2,2,4])
assert.equal(stackedAttribute(100,[{flat:20,rate:0.25},{rate:0.25,finalFlat:20,factors:[-0.2,2]}]),320)
assert.deepEqual(healing(400,1.5,250),{total:600,effective:250,excess:350})
assert.equal(healing(-1),undefined)
assert.equal(hitComparison(50,100,20,{armorPen:{fraction:1.1}}),undefined)
assert.deepEqual(impact(200,600,{multipliers:[0.5,1.2],barrier:100}),{perHit:120,absorbed:100,loss:20,count:6})
assert.deepEqual(impact(200,100,{guards:2,barrier:200}),{perHit:200,absorbed:0,loss:0,count:4})
assert.equal(impact(200,100,{multipliers:[0]}).count,undefined)
assert.equal(impact(200,100,{guards:1.5}),undefined)
const {cardLimits,blockLimit}=await import("../../ui/src/live/liveModel.ts")
assert.deepEqual(cardLimits({cost:15,cooldown:1.21},{dp:5,slots:0}),{deficit:10,cooldown:1.3,slotsFull:true})
assert.equal(cardLimits({cost:5,ignoresSlots:true},{slots:0,dp:-1}).deficit,undefined)
assert.equal(cardLimits({ignoresSlots:true},{slots:0}).slotsFull,false)
assert.equal(blockLimit(3,[3,1,2]),2)
assert.equal(blockLimit(1,[2,3]),0)
const {remainingTiles,prioritize}=await import("../../ui/src/operation/intelligence/intel.ts")
const motion=[{from:[0,0],to:[50,0],start:0,end:1},{from:[50,0],to:[50,0],start:1,end:4},{from:[50,0],to:[50,100],start:4,end:6}]
assert.equal(remainingTiles(motion,0.5),2.5)
assert.equal(remainingTiles(motion,3),2)
assert.equal(remainingTiles(motion,6),undefined)
const targets=[{distance:1,hidden:true},{distance:2,airborne:true},{distance:4,taunt:1},{distance:3},{distance:5,blockedHere:true},{distance:0,untargetable:true},{distance:6,camouflage:true}]
assert.deepEqual(prioritize(targets).map(x=>x.distance),[5,4,3])
assert.deepEqual(prioritize(targets,{air:true,reveal:true}).map(x=>x.distance),[5,4,1,2,3,6])
assert.equal(firstCharge([5,10,"INCREASE_WITH_TIME",1,20,"MANUAL",2],2,0).active,20)

assert.equal(prioritize([{distance:1},{distance:2,airborne:true}],{branch:"fastshot",air:true})[0].distance,2)
assert.equal(prioritize([{distance:1,defense:90},{distance:2,defense:20}],{branch:"longrange"})[0].distance,2)
assert.equal(prioritize([{distance:1,spawnTime:10},{distance:1,spawnTime:4}])[0].spawnTime,4)

const {summonSources}=await import("../../ui/src/live/liveModel.ts")
const tokens={a:[["shared"],["drone","robot"]],b:[["shared"],[]]}
const owners=summonSources([{id:"a",skill:2},{id:"b",skill:1}],{tokens})
assert.equal(owners.get("shared"),undefined)
assert.equal(owners.get("drone"),undefined)
assert.equal(owners.get("robot"),"a")
assert.equal(firstCharge([0,1,"INCREASE_WITH_TIME",2],0.01,0).readyFrame,16)
assert.equal(firstCharge([0,1,"INCREASE_WITH_TIME",2],0.01,0).ready,0.6)

const {deploymentCandidates}=await import("../../ui/src/operation/intelligence/intel.ts")
const placement={unitsComplete:true,units:[],tiles:[{x:1,y:0,occupied:false}]}
const places=(patch={},id="a")=>deploymentCandidates(map,meta,profiles,id,{...placement,...patch})
assert.deepEqual([...places()],["A2"])
const elevated={tiles:[{x:1,y:0,occupied:false,observed:true,terrain:"RANGED"}]}
assert.equal(places(elevated).size,0)
assert.equal(places(elevated,"b").size,1)
assert.equal(places({unitsComplete:false}),undefined)
assert.equal(places({},"unknown"),undefined)
assert.equal(places({units:[{x:1,y:0,enemy:false}]}).size,0)
assert.equal(places({units:[{x:1,y:0,enemy:true}]}).size,1)
assert.equal(places({tiles:[{x:1,y:0,occupied:false,deployable:false}]}).size,0)

const {effectTracker,stateCode}=await import("../../ui/src/live/liveModel.ts")
{
for(const [enemy,ids] of [[false,14],[true,17]]){
  for(let i=0;i<ids;i++)assert.ok(stateCode(enemy,i))
  assert.equal(stateCode(enemy,ids),undefined)
}
assert.equal(stateCode(false,4),"SKILL")
assert.equal(stateCode(true,4),"STUN")
assert.equal(stateCode(true,10),"FALLDOWN")
assert.equal(stateCode(false,10),"REBORN")
const observe=effectTracker()
const status=(frame,token=1,effects=["stun"])=>observe({frame,token,units:[{id:"u",instance:1,effects}]}).get(1)?.get("stun")
assert.equal(status(0),0)
assert.equal(status(15),0.5)
assert.equal(status(15),0.5)
assert.equal(status(45,2),0)
assert.equal(status(46,2,[]),undefined)
assert.equal(status(47,2),0)
assert.equal(status(90,2),0)
assert.equal(status(10,2),0)
observe(undefined)
assert.equal(status(13,2),0)
}

const {blockPartners}=await import("../../ui/src/live/liveModel.ts")
const defender={...ally,instance:2},held={...foe,blocked:true,blocker:2}
const secondHeld={...held,instance:8}
assert.deepEqual(blockPartners(defender,[defender,held,secondHeld,foe]),[held,secondHeld])
assert.deepEqual(blockPartners(held,[defender,held]),[defender])
assert.deepEqual(blockPartners(defender,[{...held,blocked:false},{...held,blocker:3},{...held,hp:0}]),[])
assert.deepEqual(blockPartners(held,[]),[])

const {attackLinks}=await import("../../ui/src/live/liveModel.ts")
const shooter={...defender,attackTarget:foe.instance}
assert.deepEqual(attackLinks(shooter,[shooter,foe,secondHeld]),[foe])
assert.deepEqual(attackLinks(foe,[foe,shooter]),[shooter])
assert.deepEqual(attackLinks({...shooter,attackTarget:8},[foe,secondHeld]),[secondHeld])
assert.deepEqual(attackLinks(shooter,[{...foe,hp:0},secondHeld]),[])
assert.deepEqual(attackLinks(defender,[foe]),[])
assert.equal(chargeSeconds({...ally,recoveryRate:1.5},build,timing),2)
for(const patch of [{canRecover:false},{recoveryStopped:true},{recoveryRate:0},{spCost:5}])
  assert.equal(chargeSeconds({...ally,...patch},build,timing),undefined)

const {chargeLimit}=await import("../../ui/src/live/liveModel.ts")
const charged={...ally,stacked:true,charges:1}
assert.equal(chargeLimit(charged,1),undefined)
assert.equal(chargeLimit(charged,3),3)
assert.equal(chargeLimit({...charged,charges:0},3),3)
assert.equal(chargeLimit({...charged,charges:4},3),undefined)
assert.equal(chargeLimit({...charged,stacked:false},3),undefined)

const {deploymentTracker,summonOwner,retreatEstimate,orderedHand}=await import("../../ui/src/live/liveModel.ts")
const deployTrack=deploymentTracker()
const unitDP={...defender,cardUid:1,token:false,withdrawable:true,refundAllowed:true}
const snapDP=(frame,dp,on)=>({frame,token:1,hud:{dp},unitsComplete:true,cardsComplete:true,
  units:on?[unitDP]:[],cards:[{id:unitDP.id,uid:1,inHand:!on,cost:frame>2?9:6,cooldown:frame>2?17:0}]})
deployTrack(snapDP(1,10,false))
assert.equal(deployTrack(snapDP(2,4,true)).onField.get(2).cost,6)
assert.deepEqual(deployTrack(snapDP(3,7,false)).returned.get(1),{cost:6,change:3})
assert.equal(deployTrack({...snapDP(4,7,false),token:2}).returned.size,0)
assert.equal(deployTrack(snapDP(5,1,true)).onField.size,0)
assert.equal(summonOwner({token:true,hostCardUid:1},[unitDP]),unitDP)
assert.equal(summonOwner({token:true,hostCardUid:1},[unitDP,unitDP]),undefined)
assert.equal(retreatEstimate(unitDP,15,10,"pioneer"),7)
assert.equal(retreatEstimate(unitDP,15,10,"charger"),10)
assert.equal(retreatEstimate(unitDP,15,10,"charger","CHG-X"),15)
assert.equal(retreatEstimate(unitDP,15,10,"executor","EXE-X"),12)
assert.equal(retreatEstimate({...unitDP,refundAllowed:false},15,10,"charger"),0)
const deckDP=["char_2025_shu","char_202_demkni","v"].map(id=>({id,visible:true,inHand:true,baseCost:10,rawCost:id==="v"?6:10,cost:id==="v"?5:10}))
assert.deepEqual(orderedHand(deckDP,new Map(deckDP.map(c=>[c.id,c.id==="v"?"PIONEER":"TANK"]))).map(c=>c.id),["char_202_demkni","char_2025_shu","v"])

const tokenTrack=deploymentTracker()
const summonDP={...unitDP,token:true}
tokenTrack(snapDP(1,20,false))
tokenTrack({...snapDP(2,14,false),units:[summonDP]})
const pairDP=tokenTrack({...snapDP(3,9,false),units:[summonDP,{...summonDP,instance:3}]})
assert.equal(pairDP.onField.get(2).change,-6)
assert.equal(pairDP.onField.get(3).change,-5)
assert.equal(tokenTrack({...snapDP(4,9,false),unitsComplete:false}).onField.size,0)
const multiDP=deploymentTracker()
multiDP(snapDP(1,20,false))
const togetherDP=multiDP({...snapDP(2,8,false),units:[summonDP,{...summonDP,instance:3}]})
assert.equal(togetherDP.onField.get(2).change,undefined)

const {groundObstacles}=await import("../../ui/src/operation/intelligence/intel.ts")
const {shiftReference}=await import("../../ui/src/operation/intelligence/combatMath.ts")
const boxSet=groundObstacles({devices:{"1,1":"trap_001_crate","2,2":"trap_014_tower"}})
assert.deepEqual([...boxSet],["1,1"])
const openRows=["111","111","111"]
assert.equal(traceRoute(openRows,walk,[],undefined,boxSet).lines[0].length,3)
assert.equal(traceRoute(["111"],{...walk,start:[0,0],end:[2,0]},[],undefined,new Set(["1,0"])).incomplete,false)
const flyer={...walk,mode:"FLY"}
assert.equal(traceRoute(openRows,flyer,[],["333","303","333"]).lines[0].length,5)
assert.equal(traceRoute(openRows,flyer,[],["313","313","313"]).incomplete,true)
assert.equal(traceRoute(openRows,flyer,[],["333","323","333"],boxSet).lines[0].length,2)
assert.equal(shiftReference(1,4).push,0)
assert.equal(shiftReference(2,2,true).push,shiftReference(0,2).push)
assert.deepEqual(shiftReference(3,2).pull,[2,3])
assert.equal(shiftReference(1,-1),undefined)
const {shiftPath}=await import("../../ui/src/operation/map/shift.ts")
const runway=[[cell("tile_road"),cell("tile_road"),cell("tile_hole")],[cell("tile_road")]]
const run=(distance,blocks=[],direction=0)=>shiftPath(runway,["110","1"],new Set(blocks),0,0,direction,distance)
assert.equal(run(shiftReference(0,1).push).kind,"clear")
assert.equal(run(shiftReference(0,0).push).kind,"pit")
assert.equal(run(1.49).kind,"clear")
assert.equal(run(1.5).kind,"pit")
assert.equal(run(3,["1,1"]).kind,"blocked")
assert.equal(run(3,["1,0"]).kind,"pit")
assert.equal(run(3,[],2).kind,"edge")
assert.equal(run(1,[],1).y,1)
assert.equal(run(1,["0,1"]),undefined)
assert.equal(shiftPath(runway,["100","1"],new Set(),0,0,0,2).kind,"blocked")
