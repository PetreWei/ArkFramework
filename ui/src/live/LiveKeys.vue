<script setup lang="ts">
import {computed,onMounted,onUnmounted,ref,watch} from "vue"
import {controls} from "../app/controls"
import {session} from "../app/stores"
import {t} from "../i18n/i18n"

const props=defineProps<{speed:number;token:number}>()
const emit=defineEmits<{control:[command:string]}>()
const speeds=["0.25","0.5","1","2","3","4"]
const labels=computed(()=>[t("暂停或继续","Pause / resume"),t("下一帧","Step"),...speeds.map(s=>s+"×"),t("重试","Retry"),t("结束并返回","End & return")])
const defaults=["P","N","1","2","3","4","5","6","Shift+R","End"]
const storageKey="live.keys.v2"
const keys=ref([...defaults])
try{
  const current=localStorage.getItem(storageKey)
  const saved=JSON.parse(current??localStorage.getItem("live.keys.v1")??"null")
  if(Array.isArray(saved)&&saved.length===defaults.length&&
    saved.every(k=>typeof k==="string"&&/^(?:(?:Shift\+)?(?:[A-Z0-9]|End))?$/.test(k))&&
    new Set(saved.filter(Boolean)).size===saved.filter(Boolean).length){
    if(current===null){
      if(saved[8]==="R")saved[8]="Shift+R"
      if(saved[9]==="X")saved[9]="End"
    }
    keys.value=saved
    if(current===null)save()
  }
}catch{}
function binding(e:KeyboardEvent){
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.repeat)return ""
  const key=e.key==="End"?"End":/^Digit[0-9]$/.test(e.code)?e.code.slice(-1):e.key.toUpperCase()
  if(key!=="End"&&!/^[A-Z0-9]$/.test(key))return ""
  return (e.shiftKey?"Shift+":"")+key
}
function save(){
  try{localStorage.setItem(storageKey,JSON.stringify(keys.value))}catch{}
}
function assign(i:number,e:KeyboardEvent){
  if(e.key==="Tab"||e.key==="Escape")return
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.repeat)return
  e.preventDefault()
  const key=binding(e)
  if(e.key==="Delete"||e.key==="Backspace")keys.value[i]=""
  else if(key){
    const old=keys.value.indexOf(key)
    if(old>=0)keys.value[old]=keys.value[i]
    keys.value[i]=key
  }else return
  save()
}
let previous="1"
watch(()=>[props.token,props.speed],([token,speed],old)=>{
  if(token!==old?.[0])previous="1"
  if(speeds.includes(String(speed)))previous=String(speed)
},{immediate:true})
function shortcut(e:KeyboardEvent){
  const c=controls.value
  if(!c||!c.canEnd||c.sending||session.sending||session.uncertain||session.live?.suspended||
    e.defaultPrevented||
    document.querySelector("dialog[open],:popover-open")||
    (e.target instanceof Element&&e.target.closest("input,textarea,select,[contenteditable]")))return
  const key=binding(e)
  if(!key)return
  const i=keys.value.indexOf(key)
  if(i<0)return
  e.preventDefault()
  if(i===0)emit("control",props.speed===0?previous:"0")
  else if(i===1){if(props.speed===0)emit("control","step")}
  else if(i<8)emit("control",speeds[i-2])
  else if(i===8&&c.canRetry&&confirm(t("确认重试？","Retry this battle?")))c.retry()
  else if(i===9&&confirm(t("确认结束？","End this battle?")))c.send("end")
}
onMounted(()=>window.addEventListener("keydown",shortcut))
onUnmounted(()=>window.removeEventListener("keydown",shortcut))
</script>
<template>
  <button popovertarget="liveKeys" :title="t('快捷键','Shortcuts')" :aria-label="t('快捷键','Shortcuts')">⌨</button>
  <div id="liveKeys" popover>
    <label v-for="(name,i) in labels" :key="i">{{name}}<input readonly :value="keys[i]" @keydown="assign(i,$event)"/></label>
    <button @click="keys=[...defaults];save()">{{t("重置","Reset")}}</button>
  </div>
</template>
<style scoped>
#liveKeys{padding:14px;background:#17232d;border:1px solid var(--line);border-radius:8px;color:white;min-width:230px}
label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:5px}
input{width:112px;text-align:center;padding:4px}
</style>
