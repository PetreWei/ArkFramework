<script setup lang="ts">
import {computed,nextTick,ref} from "vue"
import {roster as r,t} from "./roster"

import {defaultSquadName} from "./squads"
import {squadLimit} from "./capacity"
const {manage=false}=defineProps<{manage?:boolean}>()
const menuId=computed(()=>manage?"manageChoices":"squadChoices")
const trigger=ref<HTMLButtonElement>()
const menu=ref<HTMLElement>()
const vMini={mounted(el:HTMLImageElement,{value}:{value:string}){r.value.image(el,value,false)}}
const editing=ref(-1)
const name=ref("")
const slots=computed(()=>r.value.presets.map((p,i)=>({i,favorite:!!p?.favorite}))
  .filter(({i})=>r.value.presets[i] || i===r.value.slotIndex)
  .sort((a,b)=>Number(b.favorite)-Number(a.favorite)))
const title=(i:number)=>i<0 ? t("未保存","Unsaved") : r.value.presets[i]?.name || defaultSquadName(i)

function position(){
  const box=trigger.value!.getBoundingClientRect()
  const panel=menu.value!
  const width=Math.min(Math.max(260,box.width),window.innerWidth-20)
  const up=window.innerHeight-box.bottom<250 && box.top>window.innerHeight-box.bottom
  Object.assign(panel.style,{
    width:width+"px",left:Math.max(10,Math.min(box.left,window.innerWidth-width-10))+"px",
    top:up?"auto":box.bottom+5+"px",bottom:up?window.innerHeight-box.top+5+"px":"auto",
    maxHeight:Math.min(390,(up?box.top:window.innerHeight-box.bottom)-16)+"px"
  })
}
function toggle(e:Event){
  editing.value=-1
  if((e as ToggleEvent).newState==="open"){
    position()
    const current=menu.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')
    current?.focus()
    current?.scrollIntoView({block:"nearest"})
  }
}
async function select(i:number){
  if(await r.value.selectSlot(i))menu.value?.hidePopover()
}
async function rename(i:number){
  name.value=r.value.presets[i]?.name || ""
  editing.value=i
  await nextTick()
  menu.value?.querySelector("input")?.select()
}
async function commit(i:number){
  if(await r.value.renameSlot(i,name.value.trim())){
    editing.value=-1
    await nextTick()
    menu.value?.querySelector<HTMLButtonElement>('[data-slot="'+i+'"]')?.focus()
  }
}
async function erase(i:number){
  if(!await r.value.deleteSlot(i))return
  await nextTick()
  const current=menu.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')
  current?.focus()
  current?.scrollIntoView({block:"nearest"})
}
async function create(){
  if(await r.value.newSlot())menu.value?.hidePopover()
}
function step(event:KeyboardEvent){
  if(editing.value>=0)return
  const rows=Array.from(menu.value!.querySelectorAll<HTMLButtonElement>("[data-slot],#newSlot:enabled"))
  const index=rows.indexOf(document.activeElement as HTMLButtonElement)
  rows[(index+(event.key==="ArrowDown"?1:-1)+rows.length)%rows.length]?.focus()
}
</script>
<template>
  <button ref="trigger" :id="manage?'manageSlot':'squadSlot'" class="squadSelect" :popovertarget="menuId" :value="r.slotIndex"
    :title="title(r.slotIndex)" :aria-label="t('编队槽','Squad slot')+' · '+title(r.slotIndex)" :disabled="r.savingSlot && !r.unsaved">
    <span style="white-space:nowrap;overflow:auto">{{ title(r.slotIndex) }}</span>
    <small v-if="r.unsaved && !r.savingSlot && r.slotIndex>=0" role="status">{{ t("未保存","Unsaved") }}</small>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
  </button>
  <div ref="menu" :id="menuId" class="choices" popover="auto" @toggle="toggle" @keydown.down.prevent="step" @keydown.up.prevent="step">
    <div class="rows">
      <div v-for="{i} in slots" :key="i" class="choice" :class="{quick:!manage}">
        <template v-if="editing===i">
          <input id="squadName" v-model="name" maxlength="48" :placeholder="defaultSquadName(i)"
            :aria-label="t('名称','Name')" @keydown.enter.prevent="commit(i)" @keydown.esc.prevent="editing=-1">
          <button :aria-label="t('保存','Save')" :title="t('保存','Save')" :disabled="r.savingSlot" @click="commit(i)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5 11-11"/></svg>
          </button>
        </template>
        <template v-else>
          <button :data-slot="i" :aria-current="r.slotIndex===i" :disabled="r.savingSlot && !r.unsaved" @click="select(i)">{{ title(i) }}
            <span v-if="!manage" class="preview">
              <img v-for="m in r.presets[i]?.members.slice(0,6)" :key="m.id" v-mini="m.id" alt="">
            </span>
          </button>
          <button v-if="manage" class="renameSlot" :aria-label="t('重命名编队','Rename squad')+' · '+title(i)"
            :title="t('重命名编队','Rename squad')" :disabled="r.savingSlot" @click="rename(i)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16 17 3l4 4-13 13-5 1zM14 6l4 4"/></svg>
          </button>
          <button v-if="manage" class="deleteSlot" :title="t('删除编队','Delete squad')+' · '+title(i)"
            :aria-label="t('删除编队','Delete squad')+' · '+title(i)" :disabled="r.savingSlot || !r.presets[i]" @click="erase(i)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
          </button>
        </template>
      </div>
    </div>
    <button v-if="manage" id="newSlot" :disabled="r.savingSlot||slots.filter(s=>s.i<squadLimit).length>=squadLimit" @click="create">＋ {{ t("新建编队","New squad") }}</button>
  </div>
</template>
<style scoped>
.squadSelect{max-width:clamp(72px,12vw,210px);display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:55px;height:34px;min-height:34px;padding:5px 9px;text-align:left;white-space:normal;overflow-wrap:anywhere}
small{color:#ffcf73;margin-left:auto;white-space:nowrap}
svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.choices{position:fixed;inset:auto;margin:0;padding:5px;background:#161f29;color:white;border:1px solid #405363;border-radius:7px;box-shadow:0 8px 24px #0008}
.choices:popover-open{display:flex;flex-direction:column}
.rows{overflow:auto;overscroll-behavior:contain}
.choice{display:grid;grid-template-columns:minmax(0,1fr) 34px 34px;align-items:center;gap:4px}
.choice.quick{grid-template-columns:1fr}
.quick button,.preview{display:flex;align-items:center;gap:2px;justify-content:space-between}
.preview img{width:26px;height:26px;border-radius:3px}
.choice button,#newSlot{font-size:13px;border:0;background:transparent;padding:8px;min-height:34px;text-align:left}
.choice button:first-child{white-space:normal;overflow-wrap:anywhere}
.choice button:not(:first-child){display:grid;place-items:center;color:var(--soft)}
.choice button:hover,.choice button[aria-current=true],#newSlot:hover{background:#243444;color:var(--mint)}
.choice .deleteSlot:enabled:hover,.choice .deleteSlot:focus-visible{color:#ff9289;background:#39242b}
#squadName{grid-column:span 2;min-width:0;padding:6px;font-size:13px}
#newSlot{flex:none;color:var(--mint);border-top:1px solid var(--line);margin-top:4px}
</style>
