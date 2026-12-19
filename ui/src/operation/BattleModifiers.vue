<script setup lang="ts">
import {computed,inject,ref,type Ref,watch} from "vue"
import {catalog,session} from "../app/stores"
import {t,roles} from "../i18n/i18n"
import {api,apiBase,headers} from "../api/api"
import ClassBadge from "../components/ClassBadge.vue"
import {battleBar} from "./battle"
import {squadRestriction} from "./stage/rules"

const {stage}=defineProps<{stage:string}>()
const defaults=inject<Ref<Record<string,number>|undefined>>("stageDefaults")
const modal=ref<HTMLDialogElement>()
const draft=ref<Record<string,number>>({})
const canReplace=computed(()=>!!catalog.current?.presetRoster?.length&&!catalog.current.trainingCamp)
const key="trial-v1:"+stage
const fields=computed(()=>[
  {id:"initialCost",label:t("初始费用","Initial DP"),min:0,max:999},
  {id:"maxCost",label:t("费用上限","DP cap"),min:1,max:999},
  {id:"costIncreaseTime",label:t("费用回复间隔","DP interval")+" (s)",min:0.1,max:60},
  {id:"maxLifePoint",label:t("目标生命值","Life points"),min:1,max:999},
  {id:"characterLimit",label:t("部署上限","Deployment limit"),min:1,max:32}
])
const rates=computed(()=>[
  {id:"dpRate",label:t("费用回复倍率","DP recovery")},
  {id:"move_speed",label:t("敌人移速","Enemy speed")}
])
function fresh(){
  return {teamLimit:32,banned:0,max_hp:100,atk:100,def:100,dpRate:100,move_speed:100,...defaults?.value}
}
const enemyFields=computed(()=>[
  {id:"max_hp",label:t("生命上限","Max HP")},
  {id:"atk",label:t("攻击","ATK")},
  {id:"def",label:t("防御","DEF")}
])
function scale(percent:number){
  for(const {id} of enemyFields.value)draft.value[id]=percent
}
const editable=computed(()=>!catalog.current?.preset||draft.value.customSquad===1)
const warning=computed(()=>editable.value?squadRestriction(draft.value):"")
const active=computed(()=>Object.keys(session.overrides[stage]||{}).length>0)
const conflict=computed(()=>draft.value.initialCost>draft.value.maxCost)
function changes(values:Record<string,number>){
  const result:Record<string,number>={}
  for(const {id,min,max} of fields.value){
    const value=values[id]
    if(value===defaults?.value?.[id]||value===undefined)continue
    if(!Number.isFinite(value)||value<min||value>max||(id!=="costIncreaseTime"&&!Number.isInteger(value)))throw Error()
    result[id]=value
  }
  for(const {id} of enemyFields.value){
    const n=values[id]??100
    if(!Number.isInteger(n)||n<10||n>1000)throw Error()
    if(n!==100)result[id]=n
  }
  for(const {id} of rates.value){
    const n=values[id]??100
    if(!Number.isInteger(n)||n<10||n>500)throw Error()
    if(n!==100)result[id]=n
  }
  if(values.initialSp!=null&&String(values.initialSp)!==""){
    if(!Number.isInteger(values.initialSp)||values.initialSp<0||values.initialSp>999)throw Error()
    result.initialSp=values.initialSp
  }
  if(canReplace.value&&values.customSquad===1)result.customSquad=1
  if(!catalog.current?.preset||result.customSquad){
    if(Number.isInteger(values.teamLimit)&&values.teamLimit>=1&&values.teamLimit<32)result.teamLimit=values.teamLimit
    if(Number.isInteger(values.banned)&&values.banned>0&&values.banned<=255)result.banned=values.banned
  }
  return result
}
watch(()=>defaults?.value,base=>{
  if(!base||session.overrides[stage])return
  try{
    const saved=changes(JSON.parse(sessionStorage.getItem(key)||"{}"))
    const merged={...base,...saved}
    if(merged.initialCost<=merged.maxCost)session.overrides={...session.overrides,[stage]:saved}
  }catch{sessionStorage.removeItem(key)}
},{immediate:true})
type Preset={name:string;values:Record<string,number>}
const presets=ref<Preset[]>([])
const chosen=ref("")
const busy=ref(false)
const error=ref("")
let revision="",path=""
async function storage(next?:Preset[]){
  if(busy.value)return
  busy.value=true
  error.value=""
  try{
    if(!path){
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("ark:trial-presets:v1"))
      path="plans/"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")
    }
    if(next){
      const body=JSON.stringify({version:1,presets:next})
      if(new Blob([body]).size>16384){error.value=t("方案空间已满","Plan storage full");return}
      const response=await fetch(apiBase+path,{method:"POST",headers:{...headers,"If-Match":revision,"Content-Type":"application/json"},body,signal:AbortSignal.timeout(8000)})
      if(response.status===412){revision="";error.value=t("方案已更改，请重新打开","Plans changed. Reopen to refresh.");return}
      if(!response.ok)throw Error()
      revision=response.headers.get("ETag")||""
      presets.value=next
    }else{
      const response=await api(path)
      const doc=await response.json()
      if(doc!==null&&(doc.version!==1||!Array.isArray(doc.presets)))throw Error()
      presets.value=doc?.presets||[]
      revision=response.headers.get("ETag")||""
    }
    chosen.value=""
  }catch{error.value=next?t("保存失败","Save failed"):t("读取失败","Read failed")}
  finally{busy.value=false}
}
function remember(){
  if(!modal.value?.querySelector("form")?.reportValidity()||conflict.value)return
  const name=prompt(t("参数方案","Settings preset"),chosen.value)?.trim().slice(0,48)
  if(!name)return
  const next=presets.value.filter(p=>p.name!==name)
  if(next.length!==presets.value.length&&!confirm(t("覆盖方案？","Overwrite preset?")))return
  void storage([...next,{name,values:changes(draft.value)}])
}
function applyPreset(){
  const item=presets.value.find(p=>p.name===chosen.value)
  if(item)draft.value={...fresh(),...changes(item.values)}
}
function forget(){
  if(chosen.value&&confirm(t("删除方案？","Delete preset?")))void storage(presets.value.filter(p=>p.name!==chosen.value))
}
function show(){
  if(!busy.value){revision="";void storage()}
  draft.value={...fresh(),...session.overrides[stage]}
  modal.value?.showModal()
}
function save(){
  if(conflict.value)return
  const next=changes(draft.value)
  session.overrides={...session.overrides,[stage]:next}
  sessionStorage.setItem(key,JSON.stringify(next))
  battleBar()
  modal.value?.close()
}
</script>
<template>
  <button v-if="defaults && fields.every(f=>Number.isFinite(defaults?.[f.id]))" id="trialSettings" :aria-label="t('作战参数','Battle settings')" :title="t('作战参数','Battle settings')" :class="{modified:active}" @click="show">⚙</button>
  <dialog ref="modal" aria-labelledby="settingsTitle" class="trialDialog">
    <form v-if="defaults" @submit.prevent="save">
      <header><h2 id="settingsTitle">{{ t("作战参数","Battle settings") }}</h2><button type="button" :aria-label="t('关闭','Close')" @click="modal?.close()">×</button></header>
      <div class="presets">
        <select v-model="chosen" :disabled="busy" :aria-label="t('参数方案','Settings preset')" @change="applyPreset">
          <option disabled value="">{{ t("参数方案","Settings preset") }}</option>
          <option v-for="p in presets" :key="p.name">{{ p.name }}</option>
        </select>
        <button type="button" :disabled="busy||!revision||conflict" @click="remember">{{ t("另存为","Save as") }}</button>
        <button type="button" :disabled="busy||!revision||!chosen" @click="forget">{{ t("删除","Delete") }}</button>
      </div>
      <p v-if="error" role="alert">{{error}}</p>
      <label v-for="f in fields" :key="f.id" :class="{modified:draft[f.id]!==defaults[f.id]}">
        {{ f.label }}
        <input v-model.number="draft[f.id]" type="number" :name="f.id" required :min="draft[f.id]===defaults[f.id]?Math.min(f.min,defaults[f.id]):f.min" :max="draft[f.id]===defaults[f.id]?Math.max(f.max,defaults[f.id]):f.max" :step="f.id==='costIncreaseTime'?'any':1"/>
        <button type="button" :disabled="draft[f.id]===defaults[f.id]" :title="t('重置','Reset')+' · '+defaults[f.id]" :aria-label="t('重置','Reset')+' '+f.label" @click="draft[f.id]=defaults[f.id]">↺</button>
      </label>
      <label :class="{modified:draft.initialSp!=null&&String(draft.initialSp)!==''}">
        {{t("初始技力","Initial SP")}}
        <input type="number" name="initialSp" min="0" max="999" step="1" :placeholder="t('原值','Default')" v-model.number="draft.initialSp"/>
        <button type="button" :aria-label="t('重置','Reset')+' '+t('初始技力','Initial SP')" :disabled="draft.initialSp==null" @click="delete draft.initialSp">↺</button>
      </label>
      <label v-for="f in rates" :key="f.id" :class="{modified:draft[f.id]!==100}">
        {{f.label}} %
        <input type="number" required min="10" max="500" step="1" :name="f.id" v-model.number="draft[f.id]"/>
        <button type="button" :aria-label="t('重置','Reset')+' '+f.label" :disabled="draft[f.id]===100" @click="draft[f.id]=100">↺</button>
      </label>
      <fieldset>
        <legend>{{ t("敌方属性倍率","Enemy multipliers") }}</legend>
        <div class="scales">
          <button v-for="v in [75,100,125,150,200]" :key="v" type="button"
            :aria-pressed="enemyFields.every(f=>draft[f.id]===v)" @click="scale(v)">{{ v }}%</button>
        </div>
        <div class="factors">
          <label v-for="f in enemyFields" :key="f.id" :class="{modified:draft[f.id]!==100}">
            <span>{{ f.label }} %</span>
            <input type="number" required min="10" max="1000" step="1" :name="f.id" v-model.number="draft[f.id]"/>
            <button type="button" :aria-label="t('重置','Reset')+' '+f.label" :disabled="draft[f.id]===100" @click="draft[f.id]=100">↺</button>
          </label>
        </div>
      </fieldset>
      <label v-if="canReplace">{{ t("自由编队","Custom squad") }}
        <input type="checkbox" name="customSquad" v-model="draft.customSquad" :true-value="1" :false-value="0"/>
      </label>
      <template v-if="editable">
        <label :class="{modified:draft.teamLimit!==32}">{{ t("编队人数上限","Squad limit") }}
          <input v-model.number="draft.teamLimit" name="teamLimit" type="number" required min="1" max="32"/>
          <button type="button" :disabled="draft.teamLimit===32" :aria-label="t('重置','Reset')" @click="draft.teamLimit=32">↺</button>
        </label>
        <small>{{ t("禁用职业","Banned classes") }}</small>
        <div class="classes">
          <button v-for="(role,i) in Object.keys(roles)" :key="role" type="button" :aria-pressed="!!(draft.banned & (1<<i))" @click="draft.banned ^= (1<<i)"><ClassBadge :category="role"/></button>
        </div>
        <p v-if="warning" role="status">{{ warning }}</p>
      </template>
      <p v-if="conflict" role="alert">{{ t("初始费用不能超过上限","Initial DP exceeds the cap") }}</p>
      <footer><button type="button" @click="draft=fresh()">{{ t("重置","Reset") }}</button>
        <button type="submit" class="primary" :disabled="conflict">{{ t("保存","Save") }}</button></footer>
    </form>
  </dialog>
</template>
<style scoped>
.presets{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px;margin-top:12px}
.presets select{min-width:0}
fieldset{border:1px solid var(--line);padding:10px;min-width:0;margin:12px 0}
.scales,.factors{display:grid;gap:6px;grid-template-columns:repeat(5,minmax(0,1fr))}
.factors{grid-template-columns:repeat(3,minmax(0,1fr))}
.factors label{grid-template-columns:minmax(0,1fr) auto;gap:2px;margin:10px 0 0;font-size:12px}
.factors span{grid-column:1/-1}
.factors input,.factors button,.scales button{padding:3px;min-width:0;font-size:13px}
.scales [aria-pressed=true]{color:var(--mint);border-color:currentColor}
#trialSettings{font-size:18px;line-height:1;padding:0 8px}
.modified{color:#ffc467;border-color:currentColor}
.trialDialog{max-height:94dvh;overflow:auto;width:min(420px,94vw);padding:18px;background:#151e27;border:1px solid var(--line);color:white;border-radius:10px;text-align:left;white-space:normal}
.trialDialog::backdrop{background:#02060bb0}
header,footer{display:flex;align-items:center;justify-content:space-between}
h2{font-size:16px;margin:0}
label{display:grid;grid-template-columns:1fr 90px auto;align-items:center;gap:8px;margin:7px 0}
input{width:100%;min-width:0}
.classes{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;margin:6px 0 14px}
.classes button{min-width:0;padding:2px;display:grid;place-items:center}
.classes :deep(.classBadge){position:static;background:none}
.classes button[aria-pressed=true]{border-color:#ff947c;background:#652927}
p{color:#ff947c}
</style>
