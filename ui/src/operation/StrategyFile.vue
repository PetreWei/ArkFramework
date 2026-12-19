<script setup lang="ts">
import {ref} from "vue"
import {catalog,squad,session} from "../app/stores"
import {captureRun} from "../app/runContext"
import {fixedSquad} from "./stage/stageCatalog"
import {canPlace,parseUnits} from "./strategy"
import {restoreSetup} from "./intelligence/analysis"
import {checked,valid} from "./stage/rules"
import {levelData} from "./stage/selection"
import {json} from "../api/api"
import {flash} from "../app/pages"
import {t} from "../i18n/i18n"
import type {Member} from "./squad/roster"

const file=ref<HTMLInputElement>(),busy=ref(false)
function download(){
  const data=JSON.parse(captureRun())
  const url=URL.createObjectURL(new Blob([JSON.stringify({...data,format:"ark-strategy"})],{type:"application/json"}))
  const a=document.createElement("a")
  a.href=url
  a.download=data.stage+"-strategy.json"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
async function upload(){
  const f=file.value?.files?.[0]
  if(!f||busy.value)return
  file.value!.value=""
  busy.value=true
  try{
    if(f.size>32768)throw Error()
    const doc=JSON.parse(await f.text())
    const stage=catalog.stages.find(s=>s.id===doc.stage)
    if(doc.format!=="ark-strategy"||doc.version!==1||!stage||(fixedSquad(stage)&&!session.overrides[stage.id]?.customSquad)!==doc.preset)throw Error()
    const plan=parseUnits(doc.units)
    const members:Member[]=doc.preset?catalog.presetBuilds[stage.id]??[]:doc.members
    const ids=doc.preset&&stage.presetRoster?stage.presetRoster:members.map(m=>m.id)
    if(!doc.preset){
      if(!ids.length||!valid(ids))throw Error()
      checked(members,ids)
    }
    if(Object.keys(plan).length){
      const [data,info,ranges]=await Promise.all([levelData(stage),json("tactics/"+encodeURIComponent(stage.id)),json("tactics")])
      if(!data||info?.id!==stage.id||data.cells.length!==doc.height||
        info.stats.characterLimit>0&&Object.keys(plan).length>info.stats.characterLimit||
        Object.entries(plan).some(([id,p])=>!ids.includes(id)||!canPlace(data,info,ranges,plan,id,p.x,p.y)))throw Error()
    }
    if(!confirm(t("载入策略？","Load strategy?")+" "+stage.code+" "+stage.name))return
    await restoreSetup({stage:stage.id,preset:doc.preset,plan,squad:{stage:stage.id,label:stage.code,members}})
  }catch{flash(t("策略无效或与当前数据不兼容","Invalid or incompatible strategy"))}
  finally{busy.value=false}
}
</script>
<template>
  <div class="strategyFiles">
    <input type="file" accept=".json" hidden ref="file" @change="upload">
    <button id="importStrategy" :disabled="busy" @click="file?.click()">{{ t("导入策略","Import strategy") }}</button>
    <button id="exportStrategy" :disabled="busy||!catalog.current||(!fixedSquad(catalog.current)&&(!squad.team.length||!catalog.catalogReady))" @click="download">{{ t("导出策略","Export strategy") }}</button>
  </div>
</template>
<style scoped>
.strategyFiles{grid-area:1/3;justify-self:end;display:flex;gap:6px}
.strategyFiles button{font-size:13px;padding:4px 9px}
@media(max-width:760px){.strategyFiles{grid-area:2/1/3/-1;justify-self:center}}
</style>
