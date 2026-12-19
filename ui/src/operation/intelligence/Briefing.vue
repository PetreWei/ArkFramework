<script setup lang="ts">
import {computed,ref,shallowRef,watch} from "vue"
import {languages,t} from "../../i18n/i18n"
import {preferences} from "../../app/stores"
import {json} from "../../api/api"
import type {BriefingEntry} from "./intel"

type Line={parts:string[];speaker?:string;choice?:boolean;hint?:boolean;focus?:number[];circle?:boolean;anchor?:string}
const {entries,note,pits}=defineProps<{entries:BriefingEntry[];note?:string;pits:string[]}>()
defineEmits<{inspect:[label:string]}>()
const index=ref(entries.findIndex(e=>e.phase==="during"))
const entry=computed(()=>entries[index.value])
const selected=computed(()=>{
  const files=entry.value?.files
  if(!files)return
  const locale=preferences.locale
  return files[locale]?locale:files.en?"en":"zh-CN"
})
const lines=shallowRef<Line[]>()
const loading=ref(false)
const labels=computed(()=>({
  during:t("战中提示","In battle"),before:t("战前剧情","Before battle"),after:t("战后剧情","After battle")
}))
watch(()=>selected.value&&entry.value?.files[selected.value],async (file,_,cleanup)=>{
  lines.value=undefined
  loading.value=!!file
  if(!file)return
  let stale=false
  cleanup(()=>{stale=true})
  const doc=await json("tactics/"+encodeURIComponent(file)).catch(()=>null)
  if(stale)return
  loading.value=false
  lines.value=Array.isArray(doc?.lines)?doc.lines:undefined
},{immediate:true})
</script>
<template>
  <div class="brief">
    <p v-if="note" class="note">{{note}}</p>
    <div v-if="pits.length" class="pits">
      <small>{{t("地穴","Holes")}}</small>
      <button v-for="label in pits" :key="label" @click="$emit('inspect',label)">{{label}}</button>
    </div>
    <nav v-if="entries.length" :aria-label="t('简报','Briefing')">
      <button v-for="(item,i) in entries" :key="i" :aria-pressed="index===i" @click="index=index===i?-1:i">
        {{labels[item.phase]}}
        <small v-if="item.wave">W{{item.wave}} / F{{item.fragment}} +{{item.delay}}s</small>
        <small v-else-if="entries.filter(e=>e.phase===item.phase).length>1">{{entries.slice(0,i+1).filter(e=>e.phase===item.phase).length}}</small>
      </button>
    </nav>
    <div class="dialogue" :key="index" v-if="entry">
      <small v-if="selected&&selected!==preferences.locale">{{languages[selected as keyof typeof languages]}}</small>
      <p v-if="loading">{{t("加载中…","Loading…")}}</p>
      <p v-else-if="!lines">{{t("本地缺少剧情文本","Story text unavailable locally")}}</p>
      <article v-for="(line,i) in lines" :key="i" :class="{hint:line.hint}">
        <b>{{line.speaker||(line.choice?t("对话选项","Choices"):line.hint?t("教学提示","Tutorial"):"")}}</b>
        <div>
          <p><template v-for="(part,n) in line.parts" :key="n"><mark v-if="n%2">{{part}}</mark><template v-else>{{part}}</template></template></p>
          <small v-if="line.focus">{{line.circle?'◯':'▭'}} {{t("屏幕高亮","Screen focus")}} · {{line.anchor}} ({{line.focus[0]}}, {{line.focus[1]}}) · {{line.focus[2]}} × {{line.focus[3]}}</small>
        </div>
      </article>
    </div>
    <p v-else-if="!entries.length&&!note">{{t("本地缺少剧情文本","Story text unavailable locally")}}</p>
  </div>
</template>
<style scoped>
.brief{padding:16px 20px;overflow-wrap:anywhere;line-height:1.65}
p{margin:0;white-space:pre-line}
.note{max-width:86ch;margin-bottom:12px}
nav,.pits{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:12px}
button{padding:6px 10px;font-size:13px}
button[aria-pressed=true]{color:var(--mint);border-color:var(--mint)}
small{color:var(--soft);font-size:12px}
.dialogue{max-width:100ch}
article{display:grid;grid-template-columns:minmax(80px,18%) 1fr;gap:12px;border-top:1px solid var(--line);padding:12px 0}
article.hint{background:#101a24;border-left:3px solid var(--mint);padding:14px;margin-bottom:10px;border-radius:4px}
b{font-size:14px;color:var(--mint)}
mark{background:none;color:#67caff;font-weight:600}
@media(max-width:640px){article{grid-template-columns:1fr;gap:4px}.brief{padding:10px}}
</style>
