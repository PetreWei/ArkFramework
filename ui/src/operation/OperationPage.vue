<script setup lang="ts">
import {excludedSpawns,tiles} from "./intelligence/intel"
import {nameOf,roster} from "./squad/roster"
import {catalog,preferences,session} from "../app/stores"
import StrategyFile from "./StrategyFile.vue"
import OperatorPicker from "./squad/OperatorPicker.vue"
import Briefing from "./intelligence/Briefing.vue"
import StageRecords from "../history/StageRecords.vue"
import TacticalMap from "./map/TacticalMap.vue"
import Enemies from "./intelligence/Enemies.vue"
import DuelRounds from "./stage/DuelRounds.vue"
import Timeline from "./intelligence/Timeline.vue"
import {tactics,useTacticalData} from "./map/tactics"

import { provide, computed, ref, onMounted, onUnmounted, watch, nextTick } from "vue"


import Terminal from "./stage/Terminal.vue"
import { fixedSquad, type StageView } from "./stage/stageCatalog"
const {view} = defineProps<{view:StageView}>()
import {t} from "../i18n/i18n"
const panes = ["enemies", "timeline","briefing","details","records"] as const
type Pane = typeof panes[number]
const labels = computed(()=>({
  briefing:t("简报","Briefing"),
  details:t("关卡详情","Stage details"),records:t("本关记录","Records"),
  enemies:t("敌人情报","Enemies"),
  timeline:view.current.category==="DUEL"?t("回合","Rounds"):t("时间轴","Timeline")
}))
const saved = sessionStorage.stagePane as Pane
const active = ref<Pane>(panes.includes(saved) ? saved : "enemies")
function selectPane(pane:Pane) {
  active.value=pane
  sessionStorage.stagePane=pane
}
function navigate(e:KeyboardEvent) {
  const index=panes.indexOf(active.value)
  const next=({Home:0, End:panes.length-1, ArrowUp:(index+panes.length-1)%panes.length,ArrowDown:(index+1)%panes.length,ArrowLeft:(index+panes.length-1)%panes.length,
    ArrowRight:(index+1)%panes.length} as Record<string,number>)[e.key]
  if(next===undefined)return
  e.preventDefault()
  selectPane(panes[next])
  document.getElementById("tab-"+active.value)?.focus()
}
const {info:original,ranges,abilities}=useTacticalData(()=>view.current.id)
provide("stageDefaults",computed(()=>original.value?.stats))
const info=computed(()=>{
  const data=original.value,changes=session.overrides[view.current.id]
  if(!data||!changes)return data
  const stats={...data.stats,...changes}
  if(changes.dpRate)stats.costIncreaseTime=stats.costIncreaseTime*100/changes.dpRate
  return {...data,stats}
})
provide("mapRanges",ranges)
const excluded=computed(()=>excludedSpawns(view.details?view.details.enemies:[],info.value?.enemies))
const special=computed(()=>view.details&&info.value?tiles(view.details.cells,info.value).filter(c=>c.device||c.blocked||c.hazard||c.portal):[])
const briefing=computed(()=>info.value?.notes[preferences.locale]||info.value?.notes.en)
const inspection=ref(0)
watch(()=>view.current.id,()=>{inspection.value=0})
const fixed=computed(()=>catalog.presetBuilds[view.current.id])
const ids=computed(()=>view.current.trainingCamp ? fixed.value?.map(m=>m.id) : view.current.presetRoster)
const locked=computed(()=>fixedSquad(view.current)&&!session.overrides[view.current.id]?.customSquad)
// A different data revision must never assign a build to the wrong slot.
const builds=computed(()=>fixed.value?.length===ids.value?.length &&
  fixed.value?.every((m,i)=>m.id===ids.value?.[i]) ? fixed.value : undefined)
const ui=computed(()=>tactics(view.selection))
type Drawer="stage"|"squad"|""
const drawer=ref<Drawer>("")
const workspace=ref<HTMLElement>()
function show(next:Drawer){
  const previous=drawer.value
  drawer.value=next
  nextTick(()=>{
    window.scrollTo({top:0,behavior:"instant"})
    const area=workspace.value
    if(!area)return
    const target=next==="stage"?"#search":next==="squad"?"#query":previous==="stage"?"#selectStage":"#selectSquad"
    const control=area.querySelector<HTMLElement>(target)
    control?.focus({preventScroll:true})
    if(control instanceof HTMLInputElement)control.select()
    area.scrollLeft=next==="squad" || (!next && previous==="stage") ? area.scrollWidth : 0
  })
}
function escape(event:KeyboardEvent){
  if(event.key!=="Escape" || !drawer.value || event.defaultPrevented || event.isComposing ||
    document.querySelector(":popover-open,dialog[open]"))return
  event.preventDefault()
  show("")
}
watch(locked,value=>{if(value && drawer.value==="squad")show("stage")})
onMounted(()=>window.addEventListener("keydown",escape))
onUnmounted(()=>window.removeEventListener("keydown",escape))
const mapName=computed(()=>{
  const {name,code,difficulty}=view.current
  const prefix=(view.current.category==="CRISIS" && name && name!=="—") || code?.trim()==="—" ? "" : code?.trim()
  const title=name?.trim()==="—" ? "" : name?.trim()
  const label=prefix && title && title!==prefix && !title.startsWith(prefix+" ")
    ? prefix+" "+title : title || prefix || "—"
  return difficulty===t("普通","Normal") ? label : label+" · "+difficulty
})
const intel=ref<HTMLElement>()
const map=ref<InstanceType<typeof TacticalMap>>()
</script>
<template>
  <div ref="workspace" class="operation" :class="{presetLayout:locked}" :data-drawer="drawer">
    <OperatorPicker v-if="!locked" :expanded="!!drawer" :first="drawer==='squad'" @expand="show($event?'squad':'')"/>
    <OperatorPicker v-else-if="ids?.length && view.current.category!=='DUEL'" :key="view.current.id" :preset="ids" :builds="builds" v-model:inspection="inspection"/>
    <section v-else id="panel-squad" class="lineup">
      <div class="head operationBar"><h2>{{ t("编队","Squad") }}</h2>
        <span>{{ t("预设编队","Preset squad") }}</span>
      </div>
          <p class="scripted" v-if="view.current.category==='DUEL' && view.current.preset">
            <button v-if="view.current.duel" @click="selectPane('timeline');intel?.scrollIntoView()" >{{ t("单人对战","Solo") }} · {{ view.current.duel.rounds.length }} {{ t("回合","Rounds") }} →</button>
            <strong v-else-if="view.current.duel===null">{{ t("仅限多人对战","Multiplayer only") }}</strong>
            <br>{{ t("本地战斗暂不支持争锋频道的对战流程。","Local battles cannot start Showdown Channel matches yet.") }}
          </p>
          <p class="scripted" v-else-if="view.current.trainingCamp || view.current.presetRoster?.length===0">
            {{ t("本关使用关卡预设，无干员卡牌","This operation uses a preset with no operator cards.") }}
          </p>
          <p v-else class="scripted">{{ t("预设编队","Preset squad") }}</p>
    </section>
    <Terminal :view="view" :expanded="!!drawer" :first="drawer==='stage'" @expand="show($event?'stage':'')">
      <TacticalMap @inspect="selectPane('timeline')" v-if="view.details" :key="view.selection" ref="map" :names="abilities" v-model:inspection="inspection" :stage="view.current.id" :info="info" :ranges="ranges" :preset="locked?(ids||[]):undefined" :builds="locked?builds:undefined" :name="mapName" :data="view.details" :ui="ui"/>
      <p v-else class="scripted" role="status"><b>{{ mapName }}</b><br>{{ view.details===null ? t("加载中…","Loading…") : t("本地缺少关卡文件","Level file unavailable locally") }}</p>
    </Terminal>
  </div>
  <aside :key="view.selection" ref="intel" class="intelPanel">
        <div class="head operationBar"><h2>{{ t("作战情报","Intelligence") }}</h2><StrategyFile/></div>
        <div class="paneTabs" role="tablist" aria-orientation="vertical" :aria-label="t('作战情报','Intelligence')" @keydown="navigate">
          <button v-for="pane in panes" :key="pane" role="tab" :id="'tab-'+pane"
            :aria-controls="'panel-'+pane" :aria-selected="active===pane"
            :tabindex="active===pane?0:-1" @click="selectPane(pane)">
            {{ labels[pane] }}
            <small v-if="pane==='enemies' && view.details">{{ view.details.enemies.length }}</small>
          </button>
        </div>
        <section v-if="active==='details'" id="panel-details" role="tabpanel" aria-labelledby="tab-details">
          <div class="details">
            <small>{{ view.current.path }}</small>
            <h2>{{ ["CAMPAIGN","CRISIS"].includes(view.current.category) && view.current.name ? view.current.name : view.current.code+" "+view.current.name }}</h2>
            <p>{{ view.current.difficulty }} · {{ view.current.id }}</p>
            <p v-if="view.current.preview">{{ t("仅供预览","Preview only") }}</p>
            <p v-if="locked">{{ t("预设编队","Preset squad") }}</p>
            <div v-if="info" class="counts stageStats">
              <span v-for="[key,title] in [
                ['initialCost',t('初始费用','Initial DP')],['maxCost',t('费用上限','DP cap')],
                ['maxLifePoint',t('目标生命值','Life points')],['characterLimit',t('部署上限','Deployment limit')],
                ['costIncreaseTime',t('费用回复间隔','DP interval')]]" :key="key">
                {{ title }} <b>{{ key==='costIncreaseTime'&&info.stats[key]!=null?Number(info.stats[key].toFixed(4)):info.stats[key]??'—' }}{{ key==='costIncreaseTime'?'s':'' }}</b>
              </span>
            </div>
            <div v-if="special.length" class="mechanics">
              <button v-for="c in special" :key="c.label" @click="map?.inspectTile(c.label)">
                {{ c.label }} · {{ c.device?abilities[c.device]||c.device:c.blocked?t("不可部署","Restricted"):c.key }}
              </button>
            </div>
            <details class="mapRules" v-if="info?.runes?.length">
              <summary>{{t("关卡符文","Stage runes")}} · {{info.runes.length}}</summary>
              <div v-for="([key,args],index) in info.runes" :key="index"><b>{{key}}</b>
                <span v-for="(v,k) in args" :key="k"> · {{k}} = {{v}}</span>
              </div>
            </details>
            <p v-if="info?.excluded.length">{{ t("禁用干员","Excluded operators") }} · {{ info.excluded.map(nameOf).join(" / ") }}</p>
            <div v-if="view.details" class="counts">
              <span>{{ t("战术地图","Tactical map") }} <b>{{ view.details.cells[0]?.length }} × {{ view.details.cells.length }}</b></span>
              <span>{{ t("路线","Route") }} <b>{{ view.details.routes.length }}</b></span>
              <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
              <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
              <span v-if="excluded">{{ t("不计入总数","Excluded from total") }} <b>{{ excluded }}</b></span>
            </div>
          </div>
        </section>
        <section v-else-if="active==='briefing'" id="panel-briefing" role="tabpanel" aria-labelledby="tab-briefing">
          <Briefing v-if="info" :key="view.current.id" :entries="info.briefings||[]" :note="briefing" :pits="special.filter(c=>c.pit).map(c=>c.label)" @inspect="map?.inspectTile($event)"/>
          <p v-else class="scripted">{{t("本地缺少关卡文件","Level file unavailable locally")}}</p>
        </section>
        <section v-else-if="active==='records'" id="panel-records" role="tabpanel" aria-labelledby="tab-records">
          <StageRecords :key="view.current.id" :view="view"/>
        </section>
        <p v-else-if="!view.details || view.current.preview==='map'" class="scripted">
          {{ view.details===null?t("加载中…","Loading…"):t("本地缺少关卡文件","Level file unavailable locally") }}
        </p>
        <template v-else>
        <section id="panel-enemies" v-show="active==='enemies'" role="tabpanel" aria-labelledby="tab-enemies">
          <Enemies :member="locked?builds?.[inspection]:roster?.member" :stats="info?.stats" :details="info?.enemies" :data="view.details" :ui="ui" :abilities="abilities" @timeline="selectPane('timeline')"/>
        </section>
        <section id="panel-timeline" v-show="active==='timeline'" role="tabpanel" aria-labelledby="tab-timeline">
          <DuelRounds v-if="view.current.duel" :key="view.current.id" :rules="view.current.duel" :enemies="view.details.enemies"/>
          <p class="scripted" v-else-if="view.current.duel===null">{{ t("仅限多人对战","Multiplayer only") }}</p>
          <template v-else>
          <div class="counts">
            <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
            <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
            <span v-if="excluded">{{ t("不计入总数","Excluded from total") }} <b>{{ excluded }}</b></span>
            <span v-if="view.details.branchCount">{{ t("分支出兵","Branch spawns") }} <b>{{ view.details.branchCount }}</b></span>
          </div>
          <Timeline :schedule="info?.timeline" :duration="map?.duration" @pause="map?.pause()" :can-play="!!info" :data="view.details" :ui="ui" @reveal="map?.reveal()"/>
          </template>
        </section>
        </template>
  </aside>
</template>
<style scoped>
.mapRules{overflow-wrap:anywhere;max-height:14rem;overflow:auto;line-height:1.6}.mapRules summary{color:var(--mint);cursor:pointer}
.mechanics{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
.mechanics button{padding:6px 10px;font-size:13px}
.stageStats b{color:var(--mint)}

.operation{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-areas:"squad stage";--row-height:max(340px,calc(100dvh - var(--top,69px) - 24px));grid-template-rows:var(--row-height);grid-auto-rows:var(--row-height);gap:14px;padding:12px 0;overflow-anchor:none}
.operation[data-drawer=squad]{grid-template-areas:"squad operators" "catalog stage"}
.operation[data-drawer=stage]{grid-template-areas:"catalog stage" "squad operators"}
.operation.presetLayout[data-drawer=stage]{grid-template-areas:"catalog stage" "squad squad"}
.lineup{display:flex;flex-direction:column;grid-area:squad}
.intelPanel{height:clamp(340px,74dvh,850px);margin-bottom:16px}
.details{padding:20px;overflow:auto}
.details h2{margin-top:12px}
.intelPanel>.operationBar{display:grid;grid-column:1/-1;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);height:54px}
.intelPanel{display:grid;grid-template-columns:clamp(88px,13vw,184px) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--card);overflow:hidden}
.paneTabs{display:grid;align-content:start;overflow:auto;background:#111a23;border-right:1px solid var(--line)}
.paneTabs button{display:flex;align-items:center;justify-content:flex-start;text-align:left;gap:6px;min-width:0;padding:16px clamp(6px,1vw,18px);border:0;border-radius:0;background:none;color:var(--soft);font-weight:600;white-space:normal}
.paneTabs button:hover{background:#1b2934;color:#fff}
.paneTabs button[aria-selected=true]{color:var(--mint);background:#173034;box-shadow:inset 3px 0 var(--mint)}
.paneTabs button:focus-visible{outline:2px solid var(--mint);outline-offset:-4px}
.paneTabs small{font:12px Consolas,monospace}
.intelPanel section{min-width:0;overflow:auto;border:0;border-radius:0;flex:1;min-height:0;display:flex;flex-direction:column}
.counts{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;gap:10px}
.scripted{margin:auto;padding:16px;text-align:center;color:var(--soft)}
.counts{flex-wrap:wrap;color:var(--soft);font-size:13px;border-bottom:1px solid var(--line)}
.counts b{color:white;margin-left:4px}
.intelPanel :deep(.line){padding:8px 12px}
.intelPanel :deep(.line .flex span){white-space:normal;overflow-wrap:anywhere}
.intelPanel :deep(#enemies),.intelPanel :deep(#timeline){flex:1;min-height:0}
.intelPanel :deep(.table),.intelPanel :deep(#events){max-height:none;height:100%;overflow:auto}
.intelPanel :deep(#events){flex:1}
.intelPanel :deep(.labels){position:sticky;top:0;z-index:1;background:var(--card)}

@media(max-width:760px){.intelPanel>.operationBar{height:auto;gap:4px}}
@media(max-width:740px){.operation{grid-template-columns:repeat(2,minmax(326px,1fr));overflow:auto;scroll-snap-type:x proximity}.operation>*{scroll-snap-align:start}.paneTabs button{font-size:12px;flex-wrap:wrap}}
</style>
