<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref} from "vue"
import {visiblePoll} from "../api/polling"
import {t} from "../i18n/i18n"
import type {Bridge} from "../app/main"
import {displayMessage,parseLog} from "./diagnostics"

const props=defineProps<{api:Bridge;pid?:number}>()
const labels:Record<string,string>={"0":"DEBUG","1":"INFO","2":"WARN","3":"ERROR"}
const currentOnly=ref(false)
const logFailed=ref(false)
const raw = ref(""), search = ref(""), severity = ref(""), pause = ref(false)
let stopPoll:(()=>void)|undefined
let reading = false
async function readLogs() {
  if (reading || document.hidden || pause.value) return
  reading = true
  try {
    const text = await props.api.logs()
    if (!pause.value) raw.value = text
    logFailed.value = false
  } catch { logFailed.value = true }
  finally { reading = false }
}
onMounted(() => { void readLogs(); stopPoll = visiblePoll(readLogs, () => 1500) })
onUnmounted(() => stopPoll?.())

const records=computed(()=>parseLog(raw.value))
const lines=computed(()=>{
  const query=search.value.trim().toLowerCase()
  return records.value.filter(row=>
    (!currentOnly.value || !props.pid || row.pid===props.pid) &&
    (!severity.value || row.level===severity.value) &&
    (!query || row.raw.toLowerCase().includes(query)))
})
const limit=ref(150)
const visible=computed(()=>lines.value.slice(-limit.value).reverse().map(row=>({...row,display:displayMessage(row)})))
function download() {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob(["\ufeff"+lines.value.map(row=>row.raw).join("\r\n")], {type:"text/plain;charset=utf-8"}))
  link.download = "ArkFramework-"+Date.now()+".log"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
}
</script>

<template>
    <section class="syslog">
      <div class="logbar">
        <h2>{{ t("运行日志","Runtime log") }}</h2>
        <input type="search" v-model="search" :placeholder="t('搜索日志','Search logs')" :aria-label="t('搜索日志','Search logs')">
        <select v-model="severity" :aria-label="t('日志级别','Severity')">
          <option value="">{{ t("全部级别","All levels") }}</option>
          <option value="0">Debug</option><option value="1">{{t("信息","Info")}}</option><option value="2">{{t("警告","Warning")}}</option><option value="3">{{t("错误","Error")}}</option>
        </select>
        <button v-if="pid" id="logPid" :aria-pressed="currentOnly" @click="currentOnly=!currentOnly">PID {{ pid }}</button>
        <button @click="pause=!pause; if(!pause)readLogs()">{{ pause?t("继续","Resume"):t("暂停","Pause") }}</button>
        <button @click="download" :disabled="!lines.length">{{ t("导出","Export") }} · {{ lines.length }}</button>
      </div>
      <p v-if="logFailed" class="launch-error" role="status">{{ t("无法刷新日志","Log refresh failed") }}</p>
      <div class="records" tabindex="0">
        <div v-for="(row,index) in visible" :key="index" class="entry" :data-level="row.level">
          <template v-if="row.time">
            <time :title="row.time">{{ row.time.slice(11) }}</time>
            <span>PID {{ row.pid }}</span>
            <b>{{ labels[row.level] || row.level }}</b>
          </template>
          <span class="message" :title="row.display===row.message?undefined:row.message">{{ row.display }}</span>
        </div>
        <button v-if="visible.length<lines.length" @click="limit+=150">{{ t("显示更多","Show more") }}</button>
        <small v-if="!visible.length">{{ t("暂无匹配记录","No matching entries") }}</small>
      </div>
      <small>{{ t("最近 96 KiB · 新记录在前 · 导出当前筛选结果","Latest 96 KiB · Newest first · Export filtered entries") }} · {{ visible.length }} / {{ lines.length }}</small>
    </section>
</template>

<style scoped>
.records {margin:12px 0;background:#0e141b;padding:8px 14px;height:clamp(185px,28vh,450px);overflow:auto;font:13px/1.6 Consolas,monospace;color:var(--soft)}
.entry {display:grid;grid-template-columns:13ch 10ch 6ch minmax(0,1fr);gap:10px;padding:5px 0;border-bottom:1px solid var(--line)}
.message {white-space:pre-wrap;overflow-wrap:anywhere;color:#dce6ee}
.message:first-child {grid-column:1/-1}
b {color:#8ec8ed}
[data-level="2"] b {color:#ffca74}
[data-level="3"] b {color:#ff9a89}
#logPid[aria-pressed=true] {border-color:var(--mint);color:var(--mint)}
@media(max-width:740px){
  .entry {grid-template-columns:repeat(3,auto);gap:2px 8px}
  .message {grid-column:1/-1}
}
</style>
