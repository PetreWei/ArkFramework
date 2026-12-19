<script setup lang="ts">
import {useInspection,type Device} from "../intelligence/inspection"
import {shiftReference} from "../intelligence/combatMath"
import {shiftPath} from "./shift"
import {flash} from "../../app/pages"
import {lookup} from "../stage/rules"
import Plans from "../Plans.vue"
import EnemyIcon from "../../components/EnemyIcon.vue"
import RoutePreview from "./RoutePreview.vue"
import {computed,onUnmounted,ref,watch} from "vue"
import {operatorStats} from "../squad/operatorStats"
import {timingFor,groundObstacles,prioritize,remainingTiles,enemySpeed,enemyRadius,spawnRoute,routeCells,placementIssue,trajectory,playback,positionAt,fragments,spawnOffset,attackArea,traceRoute,checkpoints,tiles,viewport,type Intel,type RangeTable,type TacticalData} from "../intelligence/intel"
import {planFor,planKey,restoredPlan,type Placement,type Tactics} from "./tactics"
import {t,roster,nameOf,type Member} from "../squad/roster"

const {stage,data,ui,info,ranges,preset,builds,names}=defineProps<{
  stage:string;names:Record<string,string>;name:string;data:Intel;ui:Tactics;info?:TacticalData;ranges?:RangeTable;preset?:string[];builds?:Member[]
}>()
const field=ref<HTMLElement>(),svg=ref<SVGSVGElement>()
const width=computed(()=>(data.cells[0]?.length||0)*50)
const height=computed(()=>data.cells.length*50)
const grid=computed(()=>tiles(data.cells,info))
const routeInfo=computed(()=>spawnRoute(info,spawn.value))
const spawn=computed(()=>data.events[ui.selected])
const overrides=ref(new Map<string,boolean>())
watch(()=>stage,()=>overrides.value.clear())
const obstacleKey=(c:{x:number;y:number})=>c.x+","+(data.cells.length-1-c.y)
const obstacles=computed(()=>{
  const result=groundObstacles(info)
  for(const [k,v] of overrides.value)v?result.add(k):result.delete(k)
  return result
})
function toggleObstacle(c:{x:number;y:number}){
  const key=obstacleKey(c)
  if(overrides.value.has(key))overrides.value.delete(key)
  else overrides.value.set(key,!obstacles.value.has(key))
}
const trace=computed(()=>{
  const r=routeInfo.value
  if(!info||!r||info.walk.length!==data.cells.length)return
  return traceRoute(info.walk,r,data.cells,info.mobility,obstacles.value)
})
const path=computed(()=>trace.value?.nodes??checkpoints(data,ui.selected))
const selectedRadius=computed(()=>enemyRadius(info?.enemies?.[data.enemies[spawn.value?.enemy]?.id]))
const previewTrack=computed(()=>trace.value&&spawn.value
  ?trajectory(trace.value,enemySpeed(data.enemies[spawn.value.enemy],info?.stats),0,spawnOffset(spawn.value,ui.ordinal),timingFor(info?.timeline,spawn.value)?.waveOffset):[])
function inspect(index:number,ordinal=0){
  const event=data.events[index]
  if(!event)return
  pause()
  const clock=ui.clock
  ui.filter=event.enemy
  ui.group="*"
  ui.selected=index
  ui.ordinal=ordinal
  ui.route=true
  ui.clock=clock
  emit("inspect")
}
const emit=defineEmits<{inspect:[]}>()
const rate=ref(1),playing=ref(false)
const groups=computed(()=>fragments(data.events,ui.filter))
const groupIndex=computed(()=>groups.value.findIndex(g=>g.indexes.includes(ui.selected)))
const currentGroup=computed(()=>groups.value[groupIndex.value])
function stepFragment(direction:number){
  const next=groups.value[groupIndex.value+direction]
  if(!next)return
  pause()
  if(ui.group!=="*")ui.group=next.key
  ui.selected=next.indexes[0]
  ui.clock=0
}
const assume=ref(false)
watch([()=>currentGroup.value?.key,()=>ui.filter,()=>ui.clock<0],()=>{assume.value=false})
function toggleAssumption(){
  pause()
  ui.clock=0
  assume.value=!assume.value
}
const sequence=computed(()=>{
  if(!info||!currentGroup.value)return
  const preview=playback(data,info,currentGroup.value.indexes,assume.value,obstacles.value)
  return {...preview,duration:Math.max(preview.duration,currentGroup.value.duration)}
})
const running=ref(false)
const moving=computed(()=>ui.clock<0?[]:sequence.value?.tracks.flatMap(item=>{
  const point=positionAt(item.track,ui.clock)
  return point?[{...item,point}]:[]
})||[])
const activeRoutes=computed(()=>new Map(moving.value.map(item=>[item.route,item.lines])))
let frame=0,last=0
function pause(){
  cancelAnimationFrame(frame)
  running.value=false
}
function tick(now:number){
  if(!running.value||!sequence.value||ui.clock<0)return pause()
  if(now-last<32){frame=requestAnimationFrame(tick);return}
  ui.clock=Math.min(sequence.value.duration,ui.clock+(now-last)*rate.value/1000)
  last=now
  if(ui.clock>=sequence.value.duration)return pause()
  frame=requestAnimationFrame(tick)
}
function toggle(){
  if(running.value)return pause()
  if(ui.clock>=(sequence.value?.duration??0))ui.clock=0
  running.value=true
  last=performance.now()
  frame=requestAnimationFrame(tick)
}
watch(()=>ui.clock>=0,enabled=>{
  pause()
  if(enabled){playing.value=false;shelf.value=false}
})
onUnmounted(pause)
const routes=computed(()=>{
  const result=new Map<number,number>()
  for(const group of fragments(data.events,ui.filter)){
    if(ui.group!=="*"&&group.key!==ui.group)continue
    for(const i of group.indexes){
      const e=data.events[i]
      if(!e.branch&&data.routes[e.route]?.length&&!result.has(e.route))result.set(e.route,i)
    }
  }
  return [...result].sort(([a],[b])=>a-b)
})
function selectRoute(event:Event){
  ui.selected=Number((event.target as HTMLSelectElement).value)
  ui.route=true
}
const hover=ref("")
const planning=ref(false),turn=ref(0)
const effectiveStats=computed<Record<string,number>>(()=>info?.stats??{})
const inspection=defineModel<number>("inspection",{default:0})
const team=computed(()=>preset??roster.value.team)
const picked=computed({
  get:()=>preset?team.value[inspection.value]||team.value[0]||"":roster.value.member?.id||team.value[0]||"",
  set:(id:string)=>{
    if(!team.value.includes(id))return
    if(preset)inspection.value=team.value.indexOf(id)
    else roster.value.edit(id)
  }
})
const placements=computed(()=>planFor(planKey(stage,preset?"preset":roster.value.slotIndex)))
function clearPlan(){
  for(const id of Object.keys(placements.value))delete placements.value[id]
}
const vAvatar={mounted(el:HTMLImageElement,{value}:{value:string}){roster.value.image(el,value,false)}}
watch([team,placements],([ids,plan])=>{
  if(!ids.length)planning.value=false
  for(const id of Object.keys(plan))if(!ids.includes(id))delete plan[id]
},{immediate:true,deep:true})
watch([picked,placements],([id,plan])=>{turn.value=plan[id]?.turn??0},{immediate:true})
const shelf=ref(false)
watch([placements,planning],()=>{shelf.value=false})
function validatePlan(units:Record<string,Placement>){
  const cap=effectiveStats.value.characterLimit
  if(!info||!ranges||(cap && cap>0 && Object.keys(units).length>cap))return false
  return Object.entries(units).every(([id,p])=>team.value.includes(id)&&legal(p.x,p.y,id,units))
}
function loadPlan(units:Record<string,Placement>){
  clearPlan()
  Object.assign(placements.value,units)
  picked.value=Object.keys(units)[0]
  turn.value=units[picked.value]?.turn??0
}
watch([()=>info,()=>ranges,restoredPlan,team],()=>{
  const saved=restoredPlan.value
  if(!saved||saved.stage!==stage||!info||!ranges)return
  if(saved.slot!==(preset?"preset":roster.value.slotIndex))return
  restoredPlan.value=undefined
  if(validatePlan(saved.units)){
    clearPlan()
    Object.assign(placements.value,saved.units)
    planning.value=Object.keys(saved.units).length>0
  }else flash(t("编队或地形不匹配","Squad or terrain mismatch"))
},{immediate:true,flush:"post"})
function legal(x:number,y:number,id:string,units=placements.value){
  return !placementIssue(data,info,ranges,units,id,x,y,effectiveStats.value.characterLimit)
}
function place(label:string,id=picked.value){
  const c=grid.value.find(c=>c.label===label)
  if(!c||!team.value.includes(id))return
  const existing=Object.keys(placements.value).find(k=>placements.value[k].x===c.x&&placements.value[k].y===c.y)
  if(existing){picked.value=existing;return}
  const issue=placementIssue(data,info,ranges,placements.value,id,c.x,c.y,effectiveStats.value.characterLimit)
  if(issue){flash(issueLabel(issue));return}
  const facing=picked.value===id?turn.value:placements.value[id]?.turn??0
  placements.value[id]={x:c.x,y:c.y,turn:facing,at:placements.value[id]?.at}
  picked.value=id
  planning.value=true
}
function rotate(){
  turn.value=(turn.value+1)%4
  const p=placements.value[picked.value]
  if(p)p.turn=turn.value
}
const members=computed(()=>preset?Object.fromEntries((builds??[]).map(m=>[m.id,m])):roster.value.builds)
const layer=ref("")
const planTime=ref<number|null>(null)
const lastPlacement=computed(()=>Math.max(0,...Object.values(placements.value).map(p=>p.at??0)))
watch([placements,planning,lastPlacement],()=>{planTime.value=null})
const visiblePlan=computed(()=>Object.fromEntries(Object.entries(placements.value).filter(([,p])=>
  planTime.value===null||p.at!=null&&p.at<=planTime.value)))
const routeTiles=computed(()=>trace.value&&!trace.value.incomplete?routeCells(trace.value.lines):new Set<string>())
const required=computed(()=>{
  const event=spawn.value
  if(!event||!info||routeInfo.value?.mode!=="WALK")return
  const value=info.enemies?.[data.enemies[event.enemy]?.id]?.values?.blockVolume
  return value!=null&&value>0?value:undefined
})
const blocks=computed(()=>{
  const numbers=new Map<string,number>()
  if(layer.value!=="route"||!info||routeInfo.value?.mode!=="WALK")return numbers
  for(const [id,p] of Object.entries(visiblePlan.value)){
    if(!routeTiles.value.has(p.x+","+p.y)||info.walk[p.y]?.[p.x]!=="1"||info.heights?.[p.y]?.[p.x]!=="0")continue
    const m=members.value[id]
    const count=m?operatorStats(m)?.[6]:undefined
    if(count!=null)numbers.set(id,count)
  }
  return numbers
})
const areas=computed(()=>{
  if(!layer.value||!ranges)return []
  const counts=new Map<string,Set<string>>()
  for(const [id,p] of Object.entries(visiblePlan.value)){
    const medic=lookup(id)?.category==="MEDIC"
    if(medic!==(layer.value==="medic"))continue
    const m=members.value[id]
    if(!m)continue
    const key=ranges.units[id]?.phases[m.elite]
    for(const [x,y] of attackArea(ranges.ranges[key]??[],p.x,p.y,p.turn)){
      const pos=x+","+y
      if(!counts.has(pos))counts.set(pos,new Set())
      counts.get(pos)!.add(id)
    }
  }
  return grid.value.flatMap(({x,y})=>{
    const key=x+","+y
    const ids=counts.get(key)
    const count=ids?.size??0
    if(layer.value==="route"){
      if(!routeTiles.value.has(key))return []
    }else if(layer.value==="gaps"?count||info?.walk[y]?.[x]!=="1":!count)return []
    return [{x,y,count,ids,color:!count?"#f96262":layer.value==="medic"?"#39e5ae":"#ffbc50"}]
  })
})
const routeSummary=computed(()=>{
  const cells=areas.value
  const need=required.value
  return t("覆盖格","Covered tiles")+" "+cells.filter(a=>a.count).length+"/"+cells.length+
    (need===undefined?"":" · "+t("阻挡需求","Block required")+" "+need)
})
watch(routeTiles,cells=>{if(!cells.size&&layer.value==="route")layer.value=""})
const skillMode=ref(false)
const member=computed(()=>preset?builds?.[inspection.value]:roster.value.builds[picked.value])
const skillRange=computed(()=>{
  const m=member.value
  if(!m||!ranges)return
  const key=ranges.units[m.id]?.skills?.[m.skill-1]?.[m.skillLevel-1]
  return key&&ranges.ranges[key]?.length?key:undefined
})
watch([picked,skillRange],()=>{skillMode.value=false})
const coverage=computed(()=>{
  const id=picked.value,unit=ranges?.units[id]
  const key=skillMode.value&&skillRange.value||unit?.phases[member.value?.elite??0]
  const tile=grid.value.find(c=>c.label===hover.value)
  const anchor=tile&&legal(tile.x,tile.y,id)?tile:visiblePlan.value[id]
  if(!anchor||!key||!ranges)return []
  return attackArea(ranges.ranges[key]||[],anchor.x,anchor.y,turn.value).filter(([x,y])=>data.cells[y]?.[x])
})
// The playback clock is fragment-relative. Use the visible plan, never infer
// deployment time or a confirmed lock from a simulated path.
const assumptions=ref<Record<number,string>>({})
const reveal=ref(false)
const air=ref(false)
watch(()=>stage,()=>{assumptions.value={}})
watch(picked,id=>{
  reveal.value=false
  air.value=["CASTER","SNIPER","SUPPORT"].includes(lookup(id)?.category??"")
},{immediate:true})
const projection=computed(()=>{
  const id=picked.value
  if(!planning.value||layer.value||ui.clock<0||!visiblePlan.value[id]||hover.value||
     !coverage.value.length||lookup(id)?.category==="MEDIC")return
  const cells=new Set(coverage.value.map(([x,y])=>x+","+y))
  const options=moving.value.flatMap(item=>{
    const [x,y]=item.point
    if(!cells.has(Math.floor(x/50)+","+Math.floor(y/50)))return []
    const distance=remainingTiles(item.track,ui.clock)
    if(distance==null)return []
    const motion=info?.enemies?.[data.enemies[item.enemy].id]?.motion
    const state=assumptions.value[item.enemy]
    const defense=Number(data.enemies[item.enemy].defense)
    return [{item,distance,airborne:motion==="FLY",spawnTime:item.time,
      defense:Number.isFinite(defense)?defense:undefined,
      hidden:state==="hidden",camouflage:state==="camouflage",taunt:state==="taunt"?1:0}]
  })
  return prioritize(options,{air:air.value,reveal:reveal.value,branch:roster.value.training[id]?.branchId})[0]
})
function drop(e:DragEvent){
  const id=e.dataTransfer?.getData("text/plain")
  if(id&&ranges)place(tile(e),id)
}
function jump(delta:number){
  const indexes=fragments(data.events,ui.filter)
    .filter(group=>ui.group==="*"||group.key===ui.group).flatMap(group=>group.indexes)
  if(!indexes.length)return
  ui.selected=indexes[(indexes.indexOf(ui.selected)+delta+indexes.length)%indexes.length]
  ui.route=true
}

function issueLabel(issue:string){
  if(issue==="limit")return t("部署上限","Deployment limit")
  if(issue==="occupied")return t("已占用","Occupied")
  if(issue==="position")return t("部署类型不符","Incompatible position")
  return t("不可部署","Restricted")
}
function terrainLabel(c:typeof grid.value[number]){
  const height=c.height===undefined?"":c.wall?t("高台","High ground"):t("低地","Low ground")
  const movement=[t("禁止通行","Impassable"),t("仅地面通行","Ground only"),t("仅飞行通行","Air only"),t("地空通行","Ground and air")][Number(c.mobility)]
  const slot=c.hatch?issueLabel(c.device?"occupied":"restricted"):c.terrain==="MELEE"?t("近战位","Melee"):
    c.terrain==="RANGED"?t("远程位","Ranged"):t("近远程位","Melee or ranged")
  return [height,movement,slot].filter(Boolean).join(" · ")
}
function describe(c:typeof grid.value[number]){
  const extra=c.device?names[c.device]||c.device:""
  if(planning.value&&layer.value){
    const area=areas.value.find(a=>a.x===c.x&&a.y===c.y)
    const owners=area?.ids?[...area.ids].map(id=>nameOf(id)).join(", "):""
    return [c.description,extra,terrainLabel(c),owners].filter(Boolean).join(" · ")
  }
  const issue=planning.value&&picked.value&&placementIssue(data,info,ranges,placements.value,picked.value,c.x,c.y,effectiveStats.value.characterLimit)
  return [c.description,extra,terrainLabel(c),issue&&!c.hatch?issueLabel(issue):""].filter(Boolean).join(" · ")
}
const lockedCell=computed(()=>grid.value.find(c=>c.label===ui.locked))
const shifting=ref(false),force=ref(2),direction=ref(0)
const mode=ref<"push"|"effect"|"pull2"|"pull3">("push")
const targetEnemy=computed(()=>data.enemies[spawn.value?.enemy])
const shiftEstimate=computed(()=>{
  const c=lockedCell.value,enemy=targetEnemy.value
  if(!c||!info||!enemy||planning.value||ui.clock>=0||c.pit)return
  const profile=info.enemies?.[enemy.id]
  if(profile?.motion!=="WALK"||routeInfo.value?.mode==="FLY")return
  const mass=profile.values.massLevel
  const stats=shiftReference(force.value,mass)
  if(!stats)return
  const distance=mode.value==="pull2"?stats.pull[0]:mode.value==="pull3"?stats.pull[1]:stats[mode.value]
  const path=shiftPath(data.cells,info.walk,obstacles.value,c.x,c.y,direction.value,distance)
  if(!path)return
  const label=grid.value.find(tile=>tile.x===path.x&&tile.y===path.y)?.label
  const status=path.kind==="blocked"?t("遇阻","Blocked"):path.kind==="pit"?t("可能落穴","Possible fall"):
    path.kind==="edge"?t("地图边界","Map edge"):t("预计终点","Estimated end")
  return {...path,mass,distance,label,status}
})
watch([()=>stage,()=>ui.locked],()=>{shifting.value=false})
const device=useInspection<Device>(()=>lockedCell.value?.device?.startsWith("trap_")?lockedCell.value.device:undefined)
const detail=computed(()=>{
  const cell=grid.value.find(c=>c.label===(ui.locked||hover.value))
  return cell&&describe(cell)
})
const transform=computed(()=>{
  const {x,y,zoom}=ui.pan
  return "translate("+(x+width.value*(1-zoom)/2)+" "+(y+height.value*(1-zoom)/2)+") scale("+zoom+")"
})
const legend=computed(()=>[
  ["#ff7565",t("入口","Entry")],["#61adff",t("目标点","Goal")],
  ["#8899aa",t("高台","High ground")],["#ffd071",t("检查点连线","Checkpoints")]
])
const canvas=ref<HTMLElement>()
function fullscreen(){
  if(document.fullscreenElement)document.exitFullscreen()
  else canvas.value?.requestFullscreen()
}
function fit() {ui.pan=viewport(width.value,height.value,1,0,0)}
function scale(delta:number,event?:WheelEvent) {
  const {x,y,zoom}=ui.pan
  const next=Math.min(4,Math.max(1,zoom+delta))
  const matrix=svg.value?.getScreenCTM()
  const anchor=event&&matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):null
  const move=(n:number,point:number)=>point+(n-point)*next/zoom
  ui.pan=viewport(width.value,height.value,next,move(x,anchor?anchor.x-width.value/2:0),
    move(y,anchor?anchor.y-height.value/2:0))
}
let drag:{id:number;startX:number;startY:number;x:number;y:number;tile:string;moved:boolean;unit?:string}|undefined
function tile(e:PointerEvent|DragEvent) {
  return (e.target as Element).closest(".tile")?.getAttribute("data-label")||""
}
function occupant(label:string){
  const cell=grid.value.find(c=>c.label===label)
  return cell&&Object.keys(placements.value).find(id=>{
    const p=placements.value[id]
    return p.x===cell.x&&p.y===cell.y
  })
}
function underPointer(e:PointerEvent){
  return document.elementFromPoint(e.clientX,e.clientY)?.closest("#grid .tile")?.getAttribute("data-label")||""
}
function face(e:MouseEvent){
  if(!planning.value)return
  const id=occupant((e.target as Element).closest(".tile")?.getAttribute("data-label")||"")
  if(!id)return
  e.preventDefault()
  picked.value=id
  turn.value=placements.value[id].turn
  rotate()
}
function down(e:PointerEvent) {
  if(e.button!==0||!e.isPrimary)return
  drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:ui.pan.x,y:ui.pan.y,tile:tile(e),unit:planning.value?occupant(tile(e)):undefined,moved:false}
  field.value?.setPointerCapture(e.pointerId)
}
function move(e:PointerEvent) {
  if(!drag){hover.value=tile(e);return}
  if(drag.id!==e.pointerId)return
  const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
  if(!drag.moved&&Math.hypot(dx,dy)<5)return
  drag.moved=true
  if(drag.unit){
    if(picked.value!==drag.unit)picked.value=drag.unit
    hover.value=underPointer(e)
    return
  }
  hover.value=""
  const ratio=svg.value?.getScreenCTM()?.a||1
  ui.pan=viewport(width.value,height.value,ui.pan.zoom,drag.x+dx/ratio,drag.y+dy/ratio)
}
function finish(e:PointerEvent) {
  if(drag?.id!==e.pointerId)return
  if(drag.moved&&drag.unit){
    const target=underPointer(e)
    if(e.type==="pointerup"&&!occupant(target))place(target,drag.unit)
    hover.value=""
  }
  if(e.type==="pointerup"&&!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5){
    if(planning.value)place(drag.tile)
    else ui.locked=ui.locked===drag.tile?"":drag.tile
    hover.value=""
  }
  drag=undefined
}
defineExpose({pause,inspectTile(label:string){
  planning.value=false
  ui.clock=-1
  fit()
  ui.locked=label
  canvas.value?.scrollIntoView({block:"center"})
},duration:computed(()=>sequence.value?.duration),reveal(){
  const el=field.value
  if(!el)return
  const rect=el.getBoundingClientRect()
  if(rect.top<0||rect.bottom>window.innerHeight)el.scrollIntoView({block:"center"})
}})
</script>
<template>
  <div class="canvas" :class="{replaying:ui.clock>=0}" ref="canvas">
    <div class="floating">
      <strong v-if="name" class="mapName">{{ name }}</strong>
      <div class="controls">
        <select v-if="planning" id="coverage" v-model="layer" :aria-label="t('范围图层','Coverage')">
          <option value="">{{ t("单人","Selected") }}</option>
          <option value="attack">{{ t("非医疗范围","Non-Medics") }}</option>
          <option value="medic">{{ t("医疗范围","Medics") }}</option>
          <option v-if="routeTiles.size" value="route">{{ t("路线覆盖","Route coverage") }}</option>
          <option value="gaps">{{ t("未覆盖地面","Ground gaps") }}</option>
        </select>
        <button id="coords" :aria-pressed="ui.labels" @click="ui.labels=!ui.labels">{{ t("坐标","Grid") }}</button>
        <button id="route" :class="{on:(path.length||ui.clock>=0)&&ui.route}" :aria-pressed="!!(path.length||ui.clock>=0)&&ui.route"
          :disabled="ui.clock<0&&!path.length" @click="ui.route=!ui.route">{{ t("路线","Route") }}</button>
        <button id="minus" :disabled="ui.pan.zoom<=1" :aria-label="t('缩小','Zoom out')" @click="scale(-.25)">−</button>
        <button id="fit" :title="t('重置缩放','Reset zoom')" @click="fit">{{ Math.round(ui.pan.zoom*100) }}%</button>
        <button id="plus" :disabled="ui.pan.zoom>=4" :aria-label="t('放大','Zoom in')" @click="scale(.25)">+</button>
        <button :title="t('全屏','Fullscreen')" :aria-label="t('全屏','Fullscreen')" @click="fullscreen">⛶</button>
      </div>
    </div>
    <div id="field" ref="field" @dragover.prevent="hover=tile($event)" @drop.prevent="drop" @wheel.ctrl.prevent="scale($event.deltaY>0?-.25:.25,$event)"
      @contextmenu="face" @pointerdown="down" @pointermove="move" @pointerleave="hover=''" @pointerup="finish"
      @pointercancel="finish" @lostpointercapture="finish">
      <svg v-if="grid.length" ref="svg" :viewBox="'-16 -16 '+(width+32)+' '+(height+32)" :aria-label="t('关卡地图','Stage map')">
        <defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#ffffff28" stroke-width="2"/></pattern></defs>
        <g id="grid" :transform="transform">
          <g v-for="c in grid" :key="c.label" class="tile" :class="{sel:ui.locked===c.label}" :data-label="c.label"
             :data-x="c.x" :data-y="c.y" :transform="'translate('+c.x*50+' '+c.y*50+')'">
            <title>{{ describe(c) }}</title>
            <rect width="48" height="48" rx="2" :fill="c.fill" :stroke="c.stroke"/>
            <template v-if="c.wall"><path d="M0 41h48v7H0" fill="#3b4a58"/><path d="M4 4h40" stroke="#adbac3"/></template>
            <rect v-if="c.hatch" width="48" height="48" fill="url(#hatch)"/>
            <path v-if="c.entry||c.goal" :d="c.entry?'M16 15l10 9-10 9m10-18 10 9-10 9':'M14 14h20v13l-10 8-10-8Z'"
              fill="none" :stroke="c.stroke" stroke-width="3"/>
            <rect v-if="obstacles.has(obstacleKey(c))" x="8" y="8" width="32" height="32" rx="3" fill="#542819" stroke="#ff9e62" stroke-width="3" stroke-dasharray="5 2"/>
            <path v-if="c.device" class="device" d="M24 12L37 25L24 38L11 25Z M24 18V32M17 25H31"
              fill="#17383e" stroke="#77f6ea" stroke-width="2"/>
            <path v-else-if="c.water" d="M8 22q4-6 8 0t8 0t8 0t8 0M8 31q4-6 8 0t8 0t8 0t8 0" fill="none" stroke="#85ddff" stroke-width="2"/>
            <path v-else-if="c.pit" d="M12 17l12 8 12-8M12 25l12 8 12-8" fill="none" stroke="#c4b6ed" stroke-width="3"/>
            <path v-else-if="c.portal" d="M12 36V24a12 12 0 0 1 24 0v12M17 36V24a7 7 0 0 1 14 0v12" fill="none" stroke="#ecd1ff" stroke-width="2"/>
            <path v-else-if="c.hazard" d="M24 13L37 36H11Z M24 20V28M24 30V33" fill="#512d24" stroke="#ffb07c" stroke-width="2"/>
            <path v-else-if="c.blocked" d="M15 16L33 34M15 34L33 16" stroke="#ffb07c" stroke-width="3"/>
            <text v-if="ui.labels&&!c.entry&&!c.goal" class="cellLabel" x="4" y="13">{{ c.label }}</text>
            <rect width="48" height="48" :fill="planning&&!layer&&legal(c.x,c.y,picked)?'#5deeb830':'transparent'"/>
          </g>
          <g v-if="ui.route&&ui.clock>=0" pointer-events="none">
            <g v-for="[route,lines] in activeRoutes" :key="route" :data-playing-route="route">
              <polyline v-for="(line,i) in lines" :key="i" :points="line.join(' ')" stroke="#ffd071" stroke-width="2" stroke-dasharray="6 5" fill="none"/>
            </g>
          </g>
          <g v-else-if="ui.route&&path.length" pointer-events="none">
            <polyline v-for="(line,i) in trace?.lines??[path]" :key="i" :points="line.join(' ')" stroke="#ffd071" stroke-width="3" stroke-dasharray="6 5" fill="none"/>
            <circle v-for="([x,y],i) in trace?.nodes??path" :key="i" :cx="x" :cy="y" r="4" fill="#ffd071" stroke="#473720" stroke-width="2"/>
            <g v-for="(wait,i) in trace?.waits.filter(w=>!w.hidden)" :key="i" :transform="'translate('+wait.point.join(' ')+')'">
              <rect x="-22" y="-20" width="44" height="15" rx="3" fill="#362810"/>
              <text y="-9" fill="#ffd071" text-anchor="middle" font-size="10">{{ wait.kind==='WAIT_BOSSRUSH_WAVE'?t("休整","Rest"):(wait.kind==='WAIT_FOR_SECONDS'?'+':wait.kind.includes('WAVE')?'W':wait.kind==='WAIT_FOR_PLAY_TIME'?'T':'F')+wait.time+'s' }}</text>
            </g>
            <RoutePreview v-if="trace&&!trace.incomplete&&ui.clock<0" :key="ui.selected" :radius="selectedRadius" :track="previewTrack" :lines="trace.lines" :speed="playing?rate:0"><EnemyIcon class="selected" :enemy="data.enemies[spawn.enemy]" :index="spawn.enemy"/></RoutePreview>
          </g>
          <g v-if="planning" pointer-events="none">
            <g v-for="a in areas" :key="a.x+','+a.y" class="areaTile">
              <rect :x="a.x*50+1" :y="a.y*50+1" width="46" height="46" :fill="a.color" :fill-opacity="Math.min(.65,.22+.11*a.count)" :stroke="a.color"/>
              <text v-if="a.count>1" :x="a.x*50+24" :y="a.y*50+30" text-anchor="middle" fill="white" font-weight="bold">{{ a.count }}</text>
            </g>
            <rect v-for="[x,y] in layer?[]:coverage" :key="x+','+y" class="rangeCell" :x="x*50+1" :y="y*50+1" width="46" height="46" fill="#ffab4244" stroke="#ffbe64" stroke-width="1.5"/>
            <g v-for="(p,id) in visiblePlan" :key="id" class="placed" :transform="'translate('+p.x*50+' '+p.y*50+')'">
              <rect width="48" height="48" fill="#121b24" :stroke="picked===id?'#62efdb':'white'" stroke-width="2"/>
              <foreignObject x="3" y="3" width="42" height="42"><img v-avatar="String(id)" :alt="nameOf(String(id))" width="42" height="42"></foreignObject>
              <g v-if="blocks.has(String(id))" class="blockBadge">
                <rect x="1" y="31" width="22" height="16" rx="3" fill="#121b24"/>
                <text x="12" y="43" text-anchor="middle" font-size="12" font-weight="bold"
                  :fill="required!=null&&blocks.get(String(id))!<required?'#ff8888':'white'">{{ blocks.get(String(id)) }}</text>
              </g>
              <path d="M41 14L52 24L41 34Z" fill="#62efdb" stroke="#0d1c26" :transform="'rotate('+p.turn*90+' 24 24)'"/>
            </g>
          </g>
        </g>
        <g :transform="transform" v-if="ui.clock>=0" pointer-events="none">
            <g v-for="item in moving" :key="item.index+'-'+item.k" class="movingEnemy" :pointer-events="planning?'none':'all'" @pointerdown.stop @click.stop="inspect(item.index,item.k)" :data-route="item.route"
              :transform="'translate('+item.point.join(' ')+')'">
              <circle v-if="projection?.item===item" class="projectedTarget" r="18" stroke="#ffe180" fill="none" stroke-dasharray="5 3" stroke-width="2"/>
              <circle v-if="selectedRadius&&item.index===ui.selected&&item.k===ui.ordinal" class="enemyRadius" :r="selectedRadius"/>
              <foreignObject x="-14" y="-14" width="28" height="28">
                <EnemyIcon :class="{selected:item.index===ui.selected}" :enemy="data.enemies[item.enemy]" :index="item.enemy"/>
              </foreignObject>
            </g>
        </g>
        <g :transform="transform" v-if="shifting&&shiftEstimate" pointer-events="none" class="shiftPath">
            <line :x1="shiftEstimate.x1" :y1="shiftEstimate.y1" :x2="shiftEstimate.x2" :y2="shiftEstimate.y2" stroke="#74f5e8" stroke-width="4"/>
            <circle :cx="shiftEstimate.x2" :cy="shiftEstimate.y2" r="6" stroke="#101922" :fill="shiftEstimate.kind==='clear'?'#74f5e8':'#ffaa65'"/>
        </g>
      </svg>
      <p v-else>{{ t("无地图数据","No map data") }}</p>
    </div>
    <div v-if="ui.clock>=0&&sequence&&spawn" class="playback">
      <div>
        <button id="prevFragment" :aria-label="t('上一片段','Previous fragment')" :disabled="groupIndex<=0" @click="stepFragment(-1)">‹</button>
        <b>{{ spawn.branch||'W'+spawn.wave }} / F{{ spawn.fragment }}</b>
        <button id="nextFragment" :aria-label="t('下一片段','Next fragment')" :disabled="groupIndex+1>=groups.length" @click="stepFragment(1)">›</button>
        <span>{{ t("估算","Estimate") }} · {{ ui.clock.toFixed(1) }} / {{ sequence.duration }}s</span>
        <button v-if="sequence.conditional" id="assumeSpawns" :aria-pressed="assume" :title="t('假设本片段所有可预览条件同时成立','Assume all previewable conditions in this fragment are met')" @click="toggleAssumption">
          {{ assume?t("假设预览","Hypothetical"):t("包含条件出兵","Include conditional") }} ×{{ sequence.conditional }}
        </button>
        <small v-if="sequence.skipped">{{ t("未模拟","Skipped") }} ×{{ sequence.skipped }}</small>
        <button :aria-label="t('关闭','Close')" @click="ui.clock=-1">×</button>
      </div>
      <div>
        <button id="playFragment" :disabled="!sequence.tracks.length" :aria-label="t('播放暂停','Play or pause')" @click="toggle">{{ running?'Ⅱ':'▶' }}</button>
        <input id="seekFragment" type="range" min="0" :max="sequence.duration" step="0.05" v-model.number="ui.clock" @input="pause" :aria-label="t('片段时间','Fragment time')">
        <button @click="rate=rate===4 ? 0.5 : rate*2">{{ rate }}×</button>
      </div>
      <div class="enemyKey">
        <template v-if="planning&&!layer&&visiblePlan[picked]&&lookup(picked)?.category!=='MEDIC'">
          <label><input type="checkbox" v-model="air"> {{t("对空","Air")}}</label>
          <label><input type="checkbox" v-model="reveal"> {{t("反隐","Reveal")}}</label>
          <select :aria-label="t('索敌试算','Target preview')" :title="t('对当前敌人种类设置假设，未模拟实际阻挡','Assumption for this enemy type. Actual blocking is not simulated.')" :value="assumptions[spawn.enemy]??''" @change="assumptions[spawn.enemy]=($event.target as HTMLSelectElement).value">
            <option value="">{{data.enemies[spawn.enemy].name}} · {{t("常规","Normal")}}</option>
            <option value="hidden">{{t("隐匿","Stealth")}}</option>
            <option value="camouflage">{{t("迷彩","Camouflage")}}</option>
            <option value="taunt">{{t("嘲讽","Taunt")}}</option>
          </select>
        </template>
        <EnemyIcon @click="inspect(sequence.tracks.find(s=>s.enemy===id)!.index)" v-for="id in new Set(sequence.tracks.map(s=>s.enemy))" :key="id" :enemy="data.enemies[id]" :index="id" :class="{selected:id===spawn.enemy}"/>
      </div>
    </div>
    <label class="deploymentClock" v-if="planning&&!shelf&&ui.clock<0&&lastPlacement>0">
      {{ t("布阵","Plan") }}
      <input type="range" min="0" :max="lastPlacement" step="0.1" :value="planTime??lastPlacement" @input="planTime=($event.target as HTMLInputElement).valueAsNumber">
      {{ planTime===null?'—':planTime+'s' }}
      <button @click="planTime=null">{{ t("全部","All") }}</button>
    </label>
    <Plans :team="team" :timing-data="ranges?.timing" v-if="shelf&&planning" :stage="stage" :height="data.cells.length" :members="members" :stats="effectiveStats" :plan="placements" :valid="validatePlan" @apply="loadPlan" @close="shelf=false"/>
    <aside v-if="lockedCell&&!planning&&ui.clock<0" class="tileInfo">
      <button @click="ui.locked=''" :aria-label="t('关闭','Close')">×</button>
      <b>{{ lockedCell.label }} · {{ device?.name||names[lockedCell.device||'']||lockedCell.device||lockedCell.key }}</b>
      <div>{{ terrainLabel(lockedCell) }}</div>
      <div v-for="(value,key) in lockedCell.params" :key="key">{{key}} · {{value}}</div>
      <button class="routeTest" v-if="info?.walk[lockedCell.y]?.[lockedCell.x]==='1'&&!lockedCell.pit&&!lockedCell.entry&&!lockedCell.goal" @click="toggleObstacle(lockedCell)">
        {{obstacles.has(obstacleKey(lockedCell))?t("模拟移除路障","Preview removal"):t("模拟放置路障","Preview roadblock")}}
      </button>
      <details v-if="shiftEstimate" class="shiftTest" :open="shifting" @toggle="shifting=($event.target as HTMLDetailsElement).open">
        <summary>{{t("位移试算","Shift preview")}} · {{targetEnemy.name}} · {{t("重量","Weight")}} {{shiftEstimate.mass}}</summary>
        <div>
          <select v-model="mode" :aria-label="t('位移试算','Shift preview')">
            <option value="push">{{t("弹道推","Projectile push")}}</option>
            <option value="effect">{{t("特效推","Effect push")}}</option>
            <option value="pull2">{{t("拉力","Pull")}} · 2</option>
            <option value="pull3">{{t("拉力","Pull")}} · 3</option>
          </select>
          <select v-model.number="force" :aria-label="t('力度等级','Force level')" :title="t('力度等级','Force level')">
            <option v-for="n in [-1,0,1,2,3,4,5,6]" :key="n" :value="n">{{n}}</option>
          </select>
          <select v-model.number="direction" :aria-label="t('位移方向','Shift direction')">
            <option v-for="(arrow,i) in ['→','↓','←','↑']" :key="arrow" :value="i">{{arrow}}</option>
          </select>
        </div>
        <output>{{t("理论距离","Ideal distance")}} {{+shiftEstimate.distance.toFixed(3)}} · {{shiftEstimate.status}} {{shiftEstimate.label}}</output>
        <small>{{t("从格心起算，拉力按起距 2 或 3 格。不计免疫、单位碰撞和特殊地形效果。","From tile center. Pull starts 2 or 3 tiles away. Ignores immunity, unit collisions and terrain effects.")}}</small>
      </details>
      <p v-if="device?.text">{{ device.text }}</p>
      <p v-for="s in device?.skills" :key="s.name"><strong>{{ s.name }}</strong> {{ s.text }}</p>
    </aside>
    <div class="legend">
      <button v-if="overrides.size" @click="overrides.clear()">{{t("重置路障预览","Reset roadblocks")}} · {{overrides.size}}</button>
      <button v-if="ranges&&team.length" id="plan" :aria-pressed="planning" @click="planning=!planning">{{ t("布阵","Plan") }}</button>
      <button v-if="info&&spawn" id="fragment" :aria-pressed="ui.clock>=0" @click="shelf=false;ui.clock=ui.clock<0?0:-1">{{ t("回放","Playback") }}</button>
      <template v-if="planning">
        <button id="plans" :aria-expanded="shelf" @click="ui.clock=-1;shelf=!shelf">{{ t("方案","Plans") }}</button>
        <select v-model="picked" :aria-label="t('干员','Operator')"><option v-for="id in team" :key="id" :value="id">{{ nameOf(id) }}</option></select>
        <button id="rotate" :title="t('旋转','Rotate')" @click="rotate">{{ ['→','↓','←','↑'][turn] }} ↻</button>
        <button v-if="skillRange&&!layer" id="skillRange" :aria-pressed="skillMode" :title="t('技能范围','Skill range')" @click="skillMode=!skillMode">S{{ member?.skill }}</button>
        <button :disabled="!placements[picked]" @click="delete placements[picked]">{{ t("移除","Remove") }}</button>
        <button @click="clearPlan">{{ t("清空","Clear") }}</button>
        <small v-if="projection">{{t("候选目标","Candidate")}} · {{data.enemies[projection.item.enemy].name}}</small>
        <small>{{ Object.keys(placements).length }} / {{ info?.stats.characterLimit??'—' }}</small>
      </template>
      <template v-else-if="ui.clock>=0&&spawn">
        <span class="spawnReadout">{{ t("场上敌人","On map") }} · {{ moving.length }}</span>
      </template>
      <template v-else-if="spawn">
        <select v-if="routes.length&&!spawn.branch" id="routePick" :aria-label="t('路线','Route')" :value="routes.find(([r])=>r===spawn.route)?.[1]??-1" @change="selectRoute">
          <option disabled value="-1">—</option>
          <option v-for="[r,i] in routes" :key="r" :value="i">{{ t('路线','Route') }} {{ r+1 }}</option>
        </select>
        <template v-if="ui.clock<0&&ui.route&&previewTrack.length">
          <button id="previewRoute" :aria-pressed="playing" :title="t('路线示意','Route preview')" @click="playing=!playing">{{ playing?"Ⅱ":"▶" }}</button>
          <button id="routeSpeed" @click="rate=rate===4 ? 0.5 : rate*2">{{ rate }}×</button>
        </template>
        <button :aria-label="t('上次出兵','Previous spawn')" @click="jump(-1)">‹</button>
        <span class="spawnReadout"><EnemyIcon @click="inspect(ui.selected,ui.ordinal)" :enemy="data.enemies[spawn.enemy]" :index="spawn.enemy"/> ×{{ spawn.count }} · {{ spawn.branch||'W'+spawn.wave }} / F{{ spawn.fragment }} +{{ spawnOffset(spawn,ui.ordinal) }}s {{ spawn.conditional||spawn.branch?t("条件","Cond."):"" }}</span>
        <button :aria-label="t('下次出兵','Next spawn')" @click="jump(1)">›</button>
      </template>
      <template v-else>
      <span v-for="[color,name] in legend" :key="color"><i :style="{background:color}"></i>{{ name }}</span>
      </template>
      <span id="coord" :class="{routeSummary:planning&&layer==='route'}" :title="planning&&layer==='route'?t('非医疗基础范围与地面阻挡数，不含动态效果','Non-Medic base ranges and ground block counts. Dynamic effects excluded.'):undefined">{{ planning&&layer==='route'?routeSummary:planning?layer?t("基础范围","Base range"):skillMode?t("技能范围","Skill range"):t("基础范围","Base range"):detail || (trace&&ui.route?trace.patrol?"↻ "+t("巡逻","Patrol"):trace.incomplete?t("路线不完整","Partial route"):t("估算路线","Estimated route"):width/50+" × "+height/50) }}</span>
    </div>
  </div>
</template>
<style scoped>
.tileInfo{position:absolute;bottom:66px;left:10px;padding:10px 14px;width:min(330px,92%);max-height:36%;overflow:auto;line-height:1.45;background:#101922f5;border:1px solid var(--line);border-radius:6px;font-size:13px}
.shiftTest{margin-top:6px}
.shiftTest summary{cursor:pointer;color:var(--mint)}
.shiftTest div{display:flex;gap:5px;margin:5px 0}
.shiftTest select{padding:3px 5px;min-width:0;font-size:13px}
.shiftTest small{display:block;color:var(--muted)}
.tileInfo b{color:var(--mint)}
.tileInfo button{float:right;padding:1px 7px}
.tileInfo .routeTest{float:none;margin-top:6px}
.tileInfo p{margin:6px 0 0}
.deploymentClock{position:absolute;bottom:68px;left:10px;display:flex;align-items:center;gap:8px;background:#101922ed;padding:6px 10px;border-radius:5px;font-size:12px}
.deploymentClock button{padding:3px 6px}
.playback{position:absolute;bottom:66px;left:10px;right:10px;background:#101922ed;border:1px solid var(--line);padding:5px 10px;border-radius:6px;font-size:12px;z-index:2}
.playback>div{display:flex;align-items:center;gap:10px}
.playback>div:first-child{flex-wrap:wrap;row-gap:3px}
#assumeSpawns[aria-pressed=true]{color:#ffcb88;border-color:currentColor}
.playback input{flex:1;min-width:0;height:20px;accent-color:#62efdb}
.playback button:last-child{margin-left:auto}
.playback button{padding:3px 7px;font-size:12px}
.playback small{color:#ffcb88}
:deep(.enemyRadius){fill:#ff765214;stroke:#ff896b;stroke-width:1.5;stroke-dasharray:5 3;pointer-events:none}
.movingEnemy,.enemyKey .enemyIcon,.spawnReadout .enemyIcon{cursor:pointer}
.enemyKey label{display:flex;gap:4px;align-items:center}
.enemyKey select{max-width:45%;font-size:12px;min-height:26px;padding:2px 22px 2px 6px}
.enemyKey{overflow:auto;white-space:nowrap}
.canvas{container-type:inline-size;flex:1;min-height:0;position:relative;background:var(--bg)}
.replaying #field{padding-bottom:160px}
#field{height:100%;padding:54px 0 60px}
.floating,.legend{position:absolute;inset:10px 10px auto;z-index:1;pointer-events:none}
.controls button,.legend{background:#121b24e6;border:1px solid var(--line);border-radius:5px}
.controls #coverage,.controls button{pointer-events:auto;padding:5px 8px;font-size:13px}
.controls button:hover{border-color:var(--mint)}
#minus{margin-left:auto}
.mapName{display:block;position:absolute;left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100% - 344px);background:#101922dc;padding:5px 9px;border-radius:4px;font-size:14px;line-height:20px;text-align:center;overflow-wrap:anywhere}
@container (max-width:560px){
  .mapName{position:static;transform:none;max-width:100%;margin:0 auto 4px}
  #field{padding-top:90px}
  .controls{gap:3px}
  .controls button{min-width:26px;padding-inline:4px}
}
.legend{inset:auto 10px 10px;padding:6px 10px;gap:9px;min-height:34px}
#coord{margin-left:auto}
.legend{display:flex;align-items:center;flex-wrap:nowrap;overflow:auto;pointer-events:auto;font-size:12px}
.legend button,.legend select{flex:none;max-width:32%;padding:4px 7px;font-size:13px}
.legend [aria-pressed=true]{border-color:var(--mint);color:var(--mint)}
.spawnReadout{white-space:normal;min-width:100px;line-height:1.2}
@container (max-width:540px){#coord:not(.routeSummary){display:none}.routeSummary{flex:none}.legend{gap:4px}}
@media(max-width:860px){.legend{font-size:10px}.controls button{padding-inline:4px}}
</style>
