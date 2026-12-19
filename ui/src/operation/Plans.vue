<script setup lang="ts">
import {onMounted,ref,computed} from "vue"
import {api,apiBase,headers} from "../api/api"
import {lookup} from "./stage/rules"
import {firstCharge,vanguardBonus,type TimingData,coordName} from "./intelligence/intel"
import {t,nameOf,type Member} from "./squad/roster"
import {schedule,parseUnits} from "./strategy"
import type {Placement} from "./map/tactics"
type Layout={name:string;units:Record<string,Placement>}
const {stage,plan,valid,stats,members,height,team,timingData}=defineProps<{team:string[];timingData?:TimingData;stats:Record<string,number>;members:Record<string,Member>;height:number;stage:string;plan:Layout["units"];valid:(units:Layout["units"])=>boolean}>()
const emit=defineEmits<{apply:[Layout["units"]];close:[]}>()
const steps=computed(()=>{
  const data=timingData
  const source=data&&team.includes(data.source)?members[data.source]:undefined
  const buff=data&&vanguardBonus(data,source)
  return schedule(plan,members,stats).map(step=>{
    const m=members[step.id]
    const skill=m&&data?.skills[m.id]?.[m.skill-1]?.[m.skillLevel-1]
    const bonus=buff&&lookup(step.id)?.category==="PIONEER"?buff[3]+(step.id===source?.id?buff[4]:0):0
    const charge=firstCharge(skill,step.balance!=null&&step.balance>=0?step.p.at:undefined,bonus,stats.initialSp)
    return {...step,charge}
  })
})
function chargeLabel(c:NonNullable<ReturnType<typeof firstCharge>>){
  if(c.ready!=null)return t("首次就绪","First ready")+" ≈"+c.ready+"s · F"+c.readyFrame
  if(!c.remaining)return t("部署即就绪","Ready on deployment")
  if(c.recovery==="INCREASE_WHEN_ATTACK")return t("攻击回复","Offensive recovery")
  if(c.recovery==="INCREASE_WHEN_TAKEN_DAMAGE")return t("受击回复","Defensive recovery")
  if(c.recovery==="INCREASE_WITH_TIME")return t("自动回复","Auto recovery")
  return t("条件","Cond.")
}
function timing(p:Placement,event:Event){
  const input=event.target as HTMLInputElement
  if(input.validity.valid)p.at=input.value===""?undefined:input.valueAsNumber
  else input.value=String(p.at??"")
}
const layouts=ref<Layout[]>([]),name=ref(""),busy=ref(true),error=ref(""),file=ref<HTMLInputElement>()
let path="",revision=""
function parse(value:any):Layout{
  if(typeof value?.name!=="string"||!value.name.trim()||value.name.length>48||
     !value.units||typeof value.units!=="object"||Array.isArray(value.units))throw Error()
  const units=parseUnits(value.units)
  if(!Object.keys(units).length)throw Error()
  return {name:value.name.trim(),units}
}
onMounted(async()=>{
  try{
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(stage))
    path="plans/"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")
    const response=await api(path)
    const doc=await response.json()
    if(doc!==null){
      if(doc.version!==1||doc.stage!==stage||!Array.isArray(doc.layouts))throw Error()
      layouts.value=doc.layouts.map(parse)
    }
    revision=response.headers.get("ETag")||""
  }catch{error.value=t("读取失败","Read failed")}
  finally{busy.value=false}
})
async function write(next:Layout[]){
  if(!revision||busy.value)return
  busy.value=true
  error.value=""
  try{
    const body=JSON.stringify({version:1,stage,layouts:next})
    if(new Blob([body]).size>16384){error.value=t("方案空间已满","Plan storage full");return}
    const response=await fetch(apiBase+path,{method:"POST",headers:{...headers,"If-Match":revision,"Content-Type":"application/json"},body,signal:AbortSignal.timeout(8000)})
    if(response.status===412){error.value=t("方案已更改，请重新打开","Plans changed. Reopen to refresh.");revision="";return}
    if(!response.ok)throw Error()
    revision=response.headers.get("ETag")||""
    layouts.value=next
    name.value=""
  }catch{error.value=t("保存失败","Save failed")}
  finally{busy.value=false}
}
function save(){
  const item=parse({name:name.value,units:plan})
  const index=layouts.value.findIndex(x=>x.name===item.name)
  if(index>=0&&!confirm(t("覆盖方案？","Overwrite plan?")+" "+item.name))return
  const next=layouts.value.slice()
  next[index<0?next.length:index]=item
  void write(next)
}
function remove(item:Layout){
  if(confirm(t("删除方案？","Delete plan?")+" "+item.name))void write(layouts.value.filter(x=>x!==item))
}
function apply(item:Layout){
  if(!valid(item.units)){error.value=t("编队或地形不匹配","Squad or terrain mismatch");return}
  if(Object.keys(plan).length&&!confirm(t("替换当前布阵？","Replace current placements?")))return
  emit("apply",parse(item).units)
  name.value=item.name
  error.value=""
}
function download(item:Layout){
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,stage,layout:item})],{type:"application/json"}))
  const a=document.createElement("a")
  a.href=url;a.download=stage+"-"+item.name+".json";a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
async function readFile(){
  const f=file.value?.files?.[0]
  if(!f)return
  file.value!.value=""
  try{
    if(f.size>16384)throw Error()
    const doc=JSON.parse(await f.text())
    if(doc.version!==1||doc.stage!==stage)throw Error()
    apply(parse(doc.layout))
  }catch{error.value=t("方案文件无效","Invalid plan file")}
}
</script>
<template>
  <aside class="shelf" @keydown.esc="$emit('close')">
    <template v-if="steps.length">
      <small>{{ t("部署时间（秒） · 预计剩余费用（仅自然回复）","Deploy at (s) · Estimated DP left (natural recovery only)") }}</small>
      <small v-if="timingData" class="spNote">{{ t("首次就绪仅估算自然回复与风笛加成","First charge estimates include natural recovery and Bagpipe only") }}</small>
      <label class="step" v-for="({id,p,cost,balance,earliest,charge},i) in steps" :key="id">
        <b>{{ i+1 }}</b><span>{{ nameOf(id) }}
          <small v-if="earliest!=null" class="earliest">{{t("最早","Earliest")}} {{Math.ceil(earliest*10-1e-8)/10}}s</small>
        </span>
        <span>{{ coordName(height-1-p.y,p.x) }} {{ ["→","↓","←","↑"][p.turn] }}</span>
        <input type="number" min="0" max="86400" step="0.1" placeholder="—" :aria-label="nameOf(id)" :value="p.at" @change="timing(p,$event)">
        <span>−{{ cost??"?" }} → <b :class="{short:balance!=null&&balance<0}">{{ balance??"—" }}</b></span>
        <small class="charge" v-if="charge">
          SP {{ charge.start }}/{{ charge.cost }}
          <span v-if="stats.initialSp!=null"> · {{ t("初始技力","Initial SP") }} {{ stats.initialSp }}</span>
          <span v-else-if="charge.bonus&&timingData"> · {{ nameOf(timingData.source) }} +{{ charge.bonus }}</span>
          · {{ chargeLabel(charge) }}
            <span v-if="charge.active"> · {{t("持续时间","Duration")}} {{charge.active}}s</span>
            <span v-if="charge.charges&&charge.charges>1"> · {{t("充能次数","Charges")}} ×{{charge.charges}}</span>
        </small>
      </label>
    </template>
    <form @submit.prevent="save">
      <input id="planName" v-model="name" maxlength="48" :placeholder="t('方案名称','Plan name')">
      <button id="savePlan" :disabled="busy||!revision||!name.trim()||!Object.keys(plan).length">{{ t("保存","Save") }}</button>
      <input ref="file" type="file" hidden accept=".json" @change="readFile">
      <button type="button" @click="file?.click()">{{ t("导入","Import") }}</button>
      <button type="button" :aria-label="t('关闭','Close')" @click="$emit('close')">×</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-for="item in layouts" :key="item.name" class="savedPlan">
      <button :disabled="busy" @click="apply(item)">{{ item.name }}</button>
      <button @click="download(item)">{{ t("导出","Export") }}</button>
      <button :disabled="busy||!revision" @click="remove(item)">{{ t("删除","Delete") }}</button>
    </div>
  </aside>
</template>
<style scoped>
.step{display:grid;grid-template-columns:18px minmax(65px,1fr) 46px 74px 80px;gap:5px;align-items:center;font-size:13px;margin:6px 0}
.spNote{display:block;color:var(--soft)}
.charge{grid-column:2/-1;color:var(--soft);font-size:12px}
.earliest{display:block;color:var(--mint)}
.step input{width:100%;padding:5px}
.step b{color:var(--mint)}
.step .short{color:#ff8074}
.shelf{position:absolute;bottom:70px;left:10px;width:min(420px,calc(100% - 20px));max-height:65%;overflow:auto;background:#141f29;border:1px solid var(--line);border-radius:7px;padding:10px;z-index:3;box-shadow:0 8px 28px #0007}
.shelf form,.savedPlan{display:flex;gap:6px}
.savedPlan{margin-top:6px}
.shelf input,.savedPlan button:first-child{flex:1;min-width:0;text-align:left;overflow-wrap:anywhere;white-space:normal}
.shelf button{font-size:13px;padding:5px 8px}
.shelf p{color:#ffbd74}
</style>
