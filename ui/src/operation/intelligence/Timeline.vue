<script setup lang="ts">
import {computed,nextTick,ref,watch} from "vue"
import {timingFor,clockLabel,type Schedule,spawnOffset,fragments,markers,type Intel,type Spawn} from "./intel"
import type {Tactics} from "../map/tactics"
import {roster,t} from "../squad/roster"
const vEnemy={mounted(el:HTMLImageElement,{value}:{value:string}){roster.value.image(el,value,true)}}
const {data,ui,canPlay,schedule}=defineProps<{schedule?:Schedule;duration?:number;canPlay:boolean;data:Intel;ui:Tactics}>()
const emit=defineEmits<{reveal:[];pause:[]}>()
const events=ref<HTMLElement>(),limit=ref(10)
const active=computed(()=>data.events[ui.selected])
const groups=computed(()=>fragments(data.events,ui.filter))
const visible=computed(()=>groups.value.filter(g=>ui.group==="*"||ui.group===g.key))
const currentKey=computed(()=>groups.value.find(g=>g.indexes.includes(ui.selected))?.key)
const globalTime=ref(false)
const stamp=(spawn:Spawn,offset:number)=>clockLabel(globalTime.value?timingFor(schedule,spawn):undefined,offset)
function condition(spawn:Spawn){
  const matches=timingFor(schedule,spawn)?.groups?.filter(([id,r,d])=>
    id===data.enemies[spawn.enemy]?.id&&r===spawn.route&&Math.abs(d-spawn.delay)<0.0001)
  if(matches?.length!==1)return ""
  const [,,,group,pack,weight,hidden]=matches[0]
  return [group&&t("随机组","Random group")+" "+group,pack&&t("组合","Pack")+" "+pack,
    (group||pack)&&weight!=null?t("权重","Weight")+" "+weight:"",
    hidden&&t("隐藏组","Hidden group")+" "+hidden].filter(Boolean).join(" · ")
}
const sections=computed(()=>visible.value.slice(0,limit.value).map(group=>({
  ...group, timing:timingFor(schedule,group.first), conditional:group.indexes.reduce((n,i)=>{
    const e=data.events[i]
    return n+(e.conditional||e.branch?e.count:0)
  },0), rows:group.indexes.map(index=>{
    const spawn=data.events[index]
    const dots=markers(spawn,group.duration)
    return {index,spawn,dots,rule:condition(spawn),left:dots[0]||0,width:dots.length?dots[dots.length-1]-dots[0]:0}
  })
})))
const scrubGroup=computed(()=>visible.value.find(g=>g.key===currentKey.value))
function scrub(e:Event){
  emit("pause")
  ui.clock=(e.target as HTMLInputElement).valueAsNumber
}
watch(()=>ui.clock,time=>{
  const g=scrubGroup.value
  if(time<0||!g)return
  let latest=-Infinity,index=g.indexes[0],ordinal=0
  for(const i of g.indexes){
    const event=data.events[i]
    const k=event.interval>0?Math.min(event.count-1,Math.floor((time-event.delay+1e-6)/event.interval)):0
    const offset=spawnOffset(event,k)
    if(offset<=time&&offset>latest){latest=offset;index=i;ordinal=k}
  }
  ui.selected=index
  ui.ordinal=ordinal
  ui.clock=time
})
function label(a:Spawn) {
  return (a.branch?t("分支 ","Branch ")+a.branch:t("波次 ","Wave ")+a.wave)+" / "+t("片段 ","Fragment ")+a.fragment
}
function chooseGroup(e:Event) {
  ui.group=(e.target as HTMLSelectElement).value
  ui.selected=visible.value[0]?.indexes[0]??-1
  ui.route=true
}
watch(()=>[ui.filter,ui.group],()=>{
  limit.value=10
  if(events.value)events.value.scrollTop=0
})
watch(()=>ui.selected,async index=>{
  const group=visible.value.findIndex(g=>g.indexes.includes(index))
  if(group<0)return
  limit.value=Math.max(limit.value,group+1)
  await nextTick()
  const box=events.value
  const row=box?.querySelector<HTMLElement>('[data-event="'+index+'"]')
  if(!box||!row||!box.clientHeight)return
  const delta=row.getBoundingClientRect().top-box.getBoundingClientRect().top
  if(delta<0||delta+row.offsetHeight>box.clientHeight)
    box.scrollTop+=delta-(box.clientHeight-row.offsetHeight)/2
})
function clearFilter(){
  ui.filter=-1
  ui.group="*"
  ui.selected=0
  ui.ordinal=0
}
function more(){
  const el=events.value
  if(el && limit.value<visible.value.length && el.scrollTop+el.clientHeight>=el.scrollHeight-100)limit.value+=10
}
function select(index:number) {
  ui.clock=-1
  ui.selected=index
  ui.route=true
  emit("reveal")
}
</script>
<template>
  <section id="timeline" style="margin-top:0">
    <div class="head">

      <button v-if="schedule" id="globalTime" :aria-pressed="globalTime" @click="globalTime=!globalTime">{{ t("全局估算","Global estimate") }}</button>
      <small v-if="globalTime&&schedule">{{ t("Δ 为未计入的等待时间，分支仍按片段计时","Δ excludes unknown waits. Branches use local time.") }}</small>
      <small v-else>{{ t("片段内相对秒数 · 橙色为条件出兵","Seconds within fragment · Amber = conditional") }}</small>
      <button v-if="ui.filter>=0" id="clearEnemy" @click="clearFilter" :title="t('全部敌人','All enemies')">
        {{ data.enemies[ui.filter]?.name }} ×
      </button>
      <button v-if="active&&canPlay" id="timelinePlay" @click="ui.clock=0;emit('reveal')">{{ t("回放","Playback") }}</button>
      <select id="groups" :aria-label="t('出兵片段','Spawn fragment')" :value="ui.group" @change="chooseGroup">
        <option value="*">{{ t("全部片段","All fragments") }}</option>
        <option v-for="g in groups" :key="g.key" :value="g.key">{{ label(g.first) }}</option>
      </select>
    </div>
    <label v-if="scrubGroup&&canPlay" class="scrub">
      <span>{{ label(scrubGroup.first) }}</span>
      <input id="scrubTimeline" type="range" min="0" :max="duration??scrubGroup.duration" step="0.1" :aria-label="t('片段时间','Fragment time')"
        :value="ui.clock>=0?ui.clock:active?spawnOffset(active,ui.ordinal):0" @input="scrub">
      <output>{{ stamp(scrubGroup.first,ui.clock>=0?ui.clock:active?spawnOffset(active,ui.ordinal):0) }}</output>
    </label>
    <label v-if="ui.clock<0 && active && active.count>1" class="spawnCursor">
      <span>{{ data.enemies[active.enemy]?.name }} · {{ ui.ordinal+1 }}/{{ active.count }}</span>
      <input type="range" min="0" :max="active.count-1" v-model.number="ui.ordinal" @input="ui.clock=-1">
      <output :class="{conditional:active.conditional||active.branch}">
        {{ stamp(active,spawnOffset(active,ui.ordinal)) }} {{ active.conditional||active.branch?t("条件","Cond."):"" }}
      </output>
    </label>
    <div class="scroll" ref="events" id="events" @scroll="more">
      <p v-if="!sections.length">{{ t("无出兵记录","No spawns") }}</p>
      <template v-for="g in sections" :key="g.key">
        <div class="group">{{ label(g.first) }}　<small>{{ t("波次 / 片段前延迟","Wave / fragment delay") }}　{{ g.first.waveDelay }}s / {{ g.first.fragmentDelay }}s</small>
          <small v-if="g.timing?.barrier"> · {{ t("等待片段条件","Wait for fragment trigger") }}</small>
          <small v-if="g.timing?.clear!=null"> · {{ t("等待清场","Wait for clear") }}{{ g.timing.clear>0?' ≤ '+g.timing.clear+'s':'' }}</small>
          <small v-if="g.conditional" class="conditional"> · {{ t("条件","Cond.") }} ×{{ g.conditional }}</small></div>
        <div class="event" aria-hidden="true"><small></small><div class="track">
          <span v-for="i in globalTime&&g.timing?[0,0.5,1]:[0,0.2,0.4,0.6,0.8,1]" :key="i" class="tick" :style="{left:i*100+'%'}">{{ globalTime&&g.timing?stamp(g.first,g.duration*i):Math.round(g.duration*i)+"s" }}</span>
        </div></div>
        <button v-for="{index,spawn,dots,left,width,rule} in g.rows" :key="index" class="event"
          :class="{on:index===ui.selected,conditional:spawn.conditional||!!spawn.branch}" :aria-pressed="index===ui.selected"
          :aria-label="data.enemies[spawn.enemy]?.name+' × '+spawn.count+' '+stamp(spawn,spawn.delay)+' '+rule"
          :data-event="index" :title="data.enemies[spawn.enemy]?.name+' · '+t('间隔 ','Interval ')+spawn.interval+'s '+rule" @click="select(index)">
          <span class="spawnIcon"><img v-if="data.enemies[spawn.enemy]" :key="spawn.enemy" v-enemy="data.enemies[spawn.enemy].id" :alt="data.enemies[spawn.enemy].name">×{{ spawn.count }}</span>
          <span class="track" aria-hidden="true"><em :style="{left:left+'%',width:width+'%'}"></em>
            <b v-if="ui.clock>=0&&g.key===currentKey&&ui.clock<=g.duration" class="timeLine" :style="{left:100*ui.clock/g.duration+'%'}"></b>
            <i v-for="(position,k) in dots" :key="k" :style="{left:position+'%'}"></i>
          </span>
          <small>{{ stamp(spawn,spawn.delay) }}　{{ spawn.conditional||spawn.branch?t("条件","Cond."):!spawn.branch&&spawn.route>=0&&data.routes[spawn.route]?.length?t("路线 ","Route ")+(spawn.route+1):"—" }}<span v-if="rule" class="spawnRule">{{ rule }}</span></small>
        </button>
      </template>
      <button v-if="limit<visible.length" class="moreEvents" @click="limit+=10">{{ t("更多片段","More fragments") }}</button>
    </div>
  </section>
</template>
<style>
.timeLine{position:absolute;top:-9px;bottom:-9px;width:2px;background:#62efdb;z-index:1;pointer-events:none}
.scrub,.spawnCursor{display:flex;align-items:center;gap:12px;padding:6px 12px;font-size:13px;font-variant-numeric:tabular-nums}
.scrub input,.spawnCursor input{flex:1;min-width:60px;accent-color:#56e2d2}
.spawnCursor output{white-space:nowrap}
.spawnCursor .conditional{color:#ffbb65}
.moreEvents {width:100%}
#timeline .conditional small {color:#ffbb65}
#events>p,#enemies p,#field>p {padding:14px 18px;color:var(--soft)}
#timeline .event{grid-template-columns:68px minmax(64px,1fr) 94px;padding:4px 12px;gap:12px}
#timeline .spawnIcon{display:flex;align-items:center;gap:5px;font:12px monospace}
.spawnIcon img{width:30px;height:30px;border:1px solid var(--line);border-radius:4px}
#timeline .head{padding:4px 12px;gap:8px;flex-wrap:wrap}
#globalTime[aria-pressed=true]{color:var(--mint);border-color:currentColor}
.spawnRule{display:block;overflow-wrap:anywhere}
#timeline .group .conditional{color:#ffbb65}
#timeline .head select{padding-block:4px}
#timeline .event[aria-hidden]{padding-block:0}
#timeline .head small{font-size:11px;flex:1;min-width:120px}
#timeline #groups{max-width:100%;font-size:12px}
#timeline .group{padding:6px 12px;background:#1c2833}
#timeline .event small{white-space:normal}
</style>
