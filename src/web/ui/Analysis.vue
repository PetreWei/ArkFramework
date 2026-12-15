<script lang="ts">
const chosen:{first:number|null;second:number|null}={first:null,second:null}
</script>
<script setup lang="ts">
import {computed, onMounted, ref, shallowRef} from "vue"
import {type AnalysisView,type RecordEntry,selection,total} from "./metrics"
import Damage from "./Damage.vue"
import BattleControls from "./BattleControls.vue"
const {view}=defineProps<{view:AnalysisView}>()
const t=(zh:string,en:string)=>view.english?en:zh
const records=shallowRef<RecordEntry[]>([])
const loading=ref(false),failed=ref(false)
// Only explicit choices survive navigation. Otherwise default to the newest battle.
const first=ref<number|null>(chosen.first),second=ref<number|null>(chosen.second)
const pair=computed(()=>[first.value,second.value].map(id=>records.value.find(r=>r.time===id)))
const choices=computed(()=>records.value.map(r=>{
  const locale=view.english?"en-US":"zh-CN"
  return {time:r.time,label:[r.code,new Date(r.time).toLocaleString(locale),
    total(r).toLocaleString(locale,{maximumFractionDigits:2})].join(" · ")}
}))
async function refresh() {
  if(loading.value)return
  loading.value=true
  failed.value=false
  try {
    const next=await view.records()
    const [a,b]=selection(next,first.value,second.value)
    first.value=a
    second.value=b
    if (chosen.first!==a) chosen.first=null
    chosen.second=b
    records.value=next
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
  chosen.first=first.value
  chosen.second=second.value
}
onMounted(()=>{if(view.history)refresh()})
</script>
<template>
  <template v-if="!view.history">
    <div class="title">
      <h1 id="analysisTitle">{{ view.meter?.code||view.code }} / {{ view.meter?.ended?t("上次战斗","Last battle"):t("实时战斗","Live battle") }}{{ view.meter?.partial?t(" · 部分数据"," · Partial"):"" }}</h1>
      <BattleControls/>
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
      <button id="refreshHistory" @click="refresh" :disabled="loading">{{ loading?t("读取中…","Loading…"):t("刷新","Refresh") }}</button>
    </div>
    <p v-if="failed" role="alert">{{ t("无法读取记录","Could not load records") }}</p>
    <p v-else-if="!loading&&!records.length">{{ t("结束本地试验后，记录会显示在这里。","Records appear after a local trial.") }}</p>
    <div id="compare" v-if="records.length" :class="{paired:!!pair[1]}">
      <section v-for="(m,index) in pair" :key="index">
        <select :aria-label="index?t('对比场次','Compare'):t('查看场次','Record')" :value="m?.time??''" @change="select(index,$event)">
          <option v-if="index" value="">{{ t("＋ 选择对比场次","+ Compare a battle") }}</option>
          <option v-for="item in choices" :key="item.time" :value="item.time" :disabled="index===1&&item.time===first">{{ item.label }}</option>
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
