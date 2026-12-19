<script setup lang="ts">
import {ref,onMounted} from "vue"
import {type RecordEntry,total} from "../live/metrics"
import type {StageView} from "../operation/stage/stageCatalog"
import {json} from "../api/api"
import {nameOf} from "../operation/squad/roster"
import {t} from "../i18n/i18n"
import {preferences} from "../app/stores"
const {view}=defineProps<{view:StageView}>()
const records=ref<RecordEntry[]>(),failed=ref(false)
onMounted(async()=>{
  if(!view.history){records.value=[];return}
  try{records.value=await json("history?stage="+encodeURIComponent(view.current.id))}
  catch{failed.value=true}
})
</script>
<template>
  <div class="records">
    <button id="stageRecords" v-if="view.history" @click="view.history">{{ t("战斗记录","Battle records") }} ↗</button>
    <p v-if="failed">{{ t("无法读取记录","Could not load records") }}</p>
    <p v-else-if="!records">{{ t("加载中…","Loading…") }}</p>
    <p v-else-if="!records.length">{{ t("暂无记录","No records") }}</p>
    <div class="entry" v-for="row in records" :key="row.time">
      <time>{{ new Date(row.time).toLocaleString(preferences.locale) }}</time>
      <span>{{ row.preset?t("预设编队","Preset squad"):row.squad.members.map(m=>nameOf(m.id)).join(" · ") }}</span>
      <b>{{ total(row).toLocaleString(preferences.locale) }} {{ t("伤害","Damage") }}</b>
    </div>
  </div>
</template>
<style scoped>
.records{padding:16px;overflow:auto}
.entry{display:flex;gap:20px;align-items:center;border-bottom:1px solid var(--line);padding:12px 0}
.entry span{flex:1;color:var(--soft)}
</style>
