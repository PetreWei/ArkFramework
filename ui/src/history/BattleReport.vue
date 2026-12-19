<script lang="ts">
const chosen:{first:number|null;second:number|null}={first:null,second:null}
</script>
<script setup lang="ts">
import {computed, watch, onMounted, ref, shallowRef} from "vue"
import {type AnalysisView,type RecordEntry,selection,total,plot,compareRuns,rate,healing} from "../live/metrics"
import {coordName} from "../operation/intelligence/intel"
import {enrichRun} from "../app/runContext"
import {monitor} from "../api/api"
import {flash} from "../app/pages"
import LiveField from "../live/LiveField.vue"
import Damage from "../live/Damage.vue"
import BattleControls from "../operation/BattleControls.vue"
const {view}=defineProps<{view:AnalysisView}>()
import {t} from "../i18n/i18n"
import {preferences} from "../app/stores"
function detach() {
  // The same-origin popup inherits a copy of sessionStorage. Never put credentials in the URL.
  const tab=window.open("/?monitor=1","_blank","popup,width=1050,height=780")
  if(!tab)flash(t("请允许打开统计窗口","Allow popups to open live stats"))
}
const records=shallowRef<RecordEntry[]>([])
const stage=ref(view.historyStage)
const filter=ref(""), sameStage=ref(false), more=ref(false)
const loading=ref(false),failed=ref(false)
// Only explicit choices survive navigation. Otherwise default to the newest battle.
const first=ref<number|null>(chosen.first),second=ref<number|null>(chosen.second)
function narrowComparison() {
  if(sameStage.value && selected.value[1] && selected.value[0]?.stage!==selected.value[1].stage) {
    chosen.second=second.value=null
  }
}
const selected=computed(()=>[first.value,second.value].map(id=>records.value.find(r=>r.time===id)))
const pair=shallowRef<(RecordEntry|undefined)[]>([])
watch(selected,async (values,_,cleanup)=>{
  let stale=false
  cleanup(()=>{stale=true})
  const next=await Promise.all(values.map(m=>m?enrichRun(m):undefined))
  if(!stale)pair.value=next
},{immediate:true})
const delta=(n:number)=>Number.isFinite(n)?n.toLocaleString(preferences.locale,{maximumFractionDigits:2,signDisplay:"always"}):"—"
const changeLabels=computed(()=>({
  elite:t("精英化","Elite"),level:t("等级","Level"),potential:t("潜能","Potential"),trust:t("信赖度","Trust"),
  skill:t("技能","Skill"),skillLevel:t("技能等级","Skill rank"),module:t("模组","Module"),moduleLevel:t("模组等级","Module rank")
}))
function placement(m:RecordEntry,id:string){
  const p=m.plan?.[id]
  return p?" · "+(m.height?coordName(m.height-1-p.y,p.x):"("+p.x+", "+p.y+")")+" "+["→","↓","←","↑"][p.turn]:""
}
function observations(m:RecordEntry){
  return Object.entries(m.plan??{}).sort((a,b)=>(a[1].at??Infinity)-(b[1].at??Infinity)).map(([id,p])=>{
    const dp=p.at==null?undefined:m.timeline?.find(row=>row[0]===Math.floor(p.at!))?.[1]
    const hit=m.operatorSeries?.[id]?.find(row=>row[1]>0)?.[0]
    return {id,at:p.at,dp:dp!=null&&dp>=0?dp:"—",hit}
  })
}
const choices=computed(()=>records.value.map(r=>{
  const locale=preferences.locale
  return {time:r.time,stage:r.stage,search:[r.code,r.stage,...r.squad.members.map(m=>view.name(m.id)),...r.rows.map(m=>view.name(m.id))].join(" ").toLowerCase(),label:[r.code,new Date(r.time).toLocaleString(locale),
    total(r).toLocaleString(locale,{maximumFractionDigits:2})].join(" · ")}
}))
const overlay=computed(()=>{
  const [a,b]=pair.value
  if(!a||!b)return
  const duration=Math.max(a.elapsed,b.elapsed)
  return {a:plot(a,duration),b:plot(b,duration),duration,delta:total(a)-total(b),rows:compareRuns(a,b),
    dps:rate(total(a),a.elapsed)-rate(total(b),b.elapsed),seconds:a.elapsed-b.elapsed,
    heals:(healing(a)??NaN)-(healing(b)??NaN),partial:a.partial||b.partial}
})
async function refresh(append=false) {
  if(loading.value)return
  loading.value=true
  failed.value=false
  try {
    const page=await view.records(append?records.value.length:0,stage.value)
    more.value=page.length===50
    const next=append?[...new Map([...records.value,...page].map(r=>[r.time,r])).values()]:page
    const [a,b]=selection(next,first.value,second.value)
    first.value=a
    second.value=b
    if (chosen.first!==a) chosen.first=null
    chosen.second=b
    records.value=next
    narrowComparison()
  } catch {failed.value=true}
  finally {loading.value=false}
}
function select(index:number,event:Event) {
  const value=(event.target as HTMLSelectElement).value
  const id=value===""?null:Number(value)
  if(index) second.value=id
  else {
    if(second.value===id) second.value=first.value
    first.value=id
  }
  narrowComparison()
  chosen.first=first.value
  chosen.second=second.value
}
onMounted(()=>{if(view.history)refresh()})
</script>
<template>
  <template v-if="!view.history">
    <div class="title">
      <h1 id="analysisTitle">{{ view.meter?.code||view.code }} / {{ view.meter?.ended?t("上次战斗","Last battle"):t("实时战斗","Live battle") }}{{ view.meter?.partial?t(" · 部分数据"," · Partial"):"" }}</h1>
      <button v-if="!monitor" @click="detach">{{ t("独立统计窗口","Open monitor") }}</button>
      <BattleControls v-if="!monitor"/>
    </div>
    <LiveField v-if="!monitor"/>
    <section id="analysis">
      <p v-if="!view.connected">{{ t("插件未连接","Plugin offline") }}</p>
      <p v-else-if="view.meter?.available===false">{{ t("伤害统计未连接","Meter unavailable") }}</p>
      <Damage v-else-if="view.meter?.battle" :view="view" :m="view.meter"/>
      <p v-else>{{ t("等待本地战斗事件","Waiting for local battle events") }}</p>
    </section>
  </template>
  <template v-else>
    <div class="title">
      <h1>{{ t("战斗记录","Battle records") }}</h1>
      <button v-if="stage" :disabled="loading" @click="stage='';view.setHistoryStage('');refresh()">{{ view.stageLabel(stage) }} × {{ t("显示全部","Show all") }}</button>
      <input type="search" :aria-label="t('搜索记录','Search records')" v-model.trim="filter" :placeholder="t('筛选已加载记录','Filter loaded records')">
      <label><input type="checkbox" v-model="sameStage" @change="narrowComparison">{{ t("仅同关对比","Same stage only") }}</label>
      <button v-if="more" @click="refresh(true)" :disabled="loading">{{ t("载入更早记录","Load older") }}</button>
      <button id="refreshHistory" @click="refresh()" :disabled="loading">{{ loading?t("读取中…","Loading…"):t("刷新","Refresh") }}</button>
    </div>
    <p v-if="failed" role="alert">{{ t("无法读取记录","Could not load records") }}</p>
    <p v-else-if="!loading&&!records.length">{{ t("结束本地试验后，记录会显示在这里。","Records appear after a local trial.") }}</p>
    <div v-if="overlay" class="plot pairedPlot">
      <div><b>A</b> / <strong>B</strong> · {{ t("总伤害差","Damage difference") }} {{ overlay.delta.toLocaleString(undefined,{maximumFractionDigits:2,signDisplay:"always"}) }} · 0 – {{ Math.ceil(overlay.duration) }} s</div>
      <svg viewBox="0 0 800 112" preserveAspectRatio="none" role="img" :aria-label="t('同轴 DPS 对比','DPS comparison')">
        <polyline v-for="(line,i) in [overlay.a,overlay.b]" :key="i" fill="none" :stroke="i?'#ffc36c':'#63e6cf'" stroke-width="2" vector-effect="non-scaling-stroke"
          :transform="'translate(0 110) scale(1 '+Math.max(1,line.peak)/Math.max(1,overlay.a.peak,overlay.b.peak)+') translate(0 -110)'" :points="line.path"/>
      </svg>
    </div>
    <details class="runDiff" v-if="overlay" open>
      <summary>A − B · DPS {{ delta(overlay.dps) }} · {{ t("游戏时间","Duration") }} {{ delta(overlay.seconds) }} s · {{ t("治疗量","Healing") }} {{ delta(overlay.heals) }} {{ overlay.partial?t(" · 部分数据"," · Partial"):"" }}</summary>
      <table>
        <thead><tr><th>{{ t("干员","Operator") }}</th><th>A</th><th>B</th><th>Δ {{ t("伤害","Damage") }}</th><th>Δ DPS</th><th>{{ t("配置差异","Build changes") }}</th></tr></thead>
        <tbody><tr v-for="row in overlay.rows" :key="row.id">
          <td>{{ view.name(row.id) }}</td><td>{{ row.first.toLocaleString(preferences.locale) }}</td><td>{{ row.second.toLocaleString(preferences.locale) }}</td>
          <td>{{ delta(row.delta) }}</td><td>{{ delta(row.dps) }}</td>
          <td>{{ row.only?row.only+" · "+t("独有","Only"):row.changes.map(k=>changeLabels[k]).join(" · ") }} {{ row.moved?t("布阵","Plan"):"" }}</td>
        </tr></tbody>
      </table>
    </details>
    <div id="compare" v-if="records.length" :class="{paired:!!pair[1]}">
      <section v-for="(m,index) in pair" :key="index">
        <b v-if="pair[1]">{{index?"B":"A"}} </b>
        <select :aria-label="index?t('对比场次','Compare'):t('查看场次','Record')" :value="m?.time??''" @change="select(index,$event)">
          <option v-if="index" value="">{{ t("＋ 选择对比场次","+ Compare a battle") }}</option>
          <option v-for="item in choices.filter(c=>c.time===m?.time || (c.search.includes(filter.toLowerCase()) && (!index||!sameStage||c.stage===pair[0]?.stage)))" :key="item.time" :value="item.time" :disabled="index===1&&item.time===first">{{ item.label }}</option>
        </select>
        <template v-if="m">
          <button :disabled="selected[index]?.time!==m.time" class="retry" @click="view.restore(m)">{{ t("恢复作战配置","Restore setup") }}</button>
          <small v-if="m.preset">{{ t("预设编队","Preset squad") }}</small>
          <small v-if="m.plan">{{ t("布阵","Plan") }} ×{{ Object.keys(m.plan).length }}</small>
          <small v-if="m.partial">{{ t(" · 部分数据"," · Partial") }}</small>
          <div class="members">
            <span v-for="r in m.squad.members" :key="r.id">{{ view.name(r.id) }} · E{{ r.elite }} Lv.{{ r.level }} P{{ r.potential }} S{{ r.skill }}/{{ r.skillLevel }}{{ r.module?" · "+view.module(r.id,r.module)+" "+r.moduleLevel:"" }}{{ r.trust!=null?" · "+r.trust+"%":"" }}{{ placement(m,r.id) }}</span>
          </div>
          <details v-if="m.plan&&Object.keys(m.plan).length" class="observations">
            <summary>{{ t("计划与实测","Plan and observations") }}</summary>
            <table><thead><tr><th>{{ t("干员","Operator") }}</th><th>{{ t("计划时间","Planned") }}</th><th>{{ t("当秒费用","DP that second") }}</th><th>{{ t("首次伤害","First damage") }}</th></tr></thead>
              <tbody><tr v-for="r in observations(m)" :key="r.id"><td>{{ view.name(r.id) }}</td><td>{{ r.at==null?"—":r.at+"s" }}</td><td>{{ r.dp }}</td><td>{{ r.hit==null?"—":r.hit+"s" }}</td></tr></tbody>
            </table>
          </details>
          <Damage :view="view" :m="m"/>
        </template>
      </section>
    </div>
  </template>
</template>
<style scoped>
.observations table{width:100%;text-align:left;font-size:13px;margin-top:8px}
.observations,.runDiff{margin:12px 0;background:#141f29;padding:12px;overflow:auto}
.observations summary,.runDiff summary{cursor:pointer}
.runDiff table{width:100%;margin-top:8px;text-align:right;font-variant-numeric:tabular-nums}
.runDiff :is(th,td){padding:5px 8px;border-bottom:1px solid var(--line)}
.runDiff :is(th,td):is(:first-child,:last-child){text-align:left}
.pairedPlot b{color:#63e6cf}.pairedPlot strong{color:#ffc36c}
#compare section select{max-width:90%}
</style>
