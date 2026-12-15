<script lang="ts">
const chosen:{first:number|null;second:number|null}={first:null,second:null}
</script>
<script setup lang="ts">
import {computed, onMounted, ref, shallowRef} from "vue"
import {type AnalysisView,type RecordEntry,selection,total,plot} from "./metrics"
import {monitor} from "./api"
import {flash} from "./pages"
import Damage from "./Damage.vue"
import BattleControls from "./BattleControls.vue"
const {view}=defineProps<{view:AnalysisView}>()
import {t} from "./i18n"
import {preferences} from "./stores"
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
  if(sameStage.value && pair.value[1] && pair.value[0]?.stage!==pair.value[1].stage) {
    chosen.second=second.value=null
  }
}
const pair=computed(()=>[first.value,second.value].map(id=>records.value.find(r=>r.time===id)))
const choices=computed(()=>records.value.map(r=>{
  const locale=preferences.locale
  return {time:r.time,stage:r.stage,search:[r.code,r.stage,...r.squad.members.map(m=>view.name(m.id))].join(" ").toLowerCase(),label:[r.code,new Date(r.time).toLocaleString(locale),
    total(r).toLocaleString(locale,{maximumFractionDigits:2})].join(" · ")}
}))
const overlay=computed(()=>{
  const [a,b]=pair.value
  if(!a||!b)return
  const duration=Math.max(a.elapsed,b.elapsed)
  return {a:plot(a,duration),b:plot(b,duration),duration,delta:total(a)-total(b)}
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
    <div id="compare" v-if="records.length" :class="{paired:!!pair[1]}">
      <section v-for="(m,index) in pair" :key="index">
        <b v-if="pair[1]">{{index?"B":"A"}} </b>
        <select :aria-label="index?t('对比场次','Compare'):t('查看场次','Record')" :value="m?.time??''" @change="select(index,$event)">
          <option v-if="index" value="">{{ t("＋ 选择对比场次","+ Compare a battle") }}</option>
          <option v-for="item in choices.filter(c=>c.time===m?.time || (c.search.includes(filter.toLowerCase()) && (!index||!sameStage||c.stage===pair[0]?.stage)))" :key="item.time" :value="item.time" :disabled="index===1&&item.time===first">{{ item.label }}</option>
        </select>
        <template v-if="m">
          <button @click="view.restore(m.squad)">{{ t("载入编队","Load squad") }}</button>
          <small v-if="m.partial">{{ t(" · 部分数据"," · Partial") }}</small>
          <div class="members">
            <span v-for="r in m.squad.members" :key="r.id">{{ view.name(r.id) }} · E{{ r.elite }} Lv.{{ r.level }} P{{ r.potential }} S{{ r.skill }}/{{ r.skillLevel }}{{ r.module?" · "+view.module(r.id,r.module)+" "+r.moduleLevel:"" }}</span>
          </div>
          <Damage :view="view" :m="m"/>
        </template>
      </section>
    </div>
  </template>
</template>
<style scoped>
.pairedPlot b{color:#63e6cf}.pairedPlot strong{color:#ffc36c}
#compare section select{max-width:90%}
</style>
