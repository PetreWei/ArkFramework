<script setup lang="ts">
import BattleControls from "./BattleControls.vue"
import {computed,ref,watch,type ObjectDirective} from "vue"
import {roster as r,filters as f,t,nameOf} from "./roster"
import Training from "./Training.vue"
const {dock=false} = defineProps<{dock?:boolean}>()
const file = ref<HTMLInputElement>(), cards = ref<HTMLElement>()
const drag = ref(""), over = ref(-1)
const note = ref({name:"",tags:"",notes:"",favorite:false})
const filter = ref("")
const current = computed(()=>r.value.presets[r.value.slotIndex])
watch(current, p=>{note.value={name:p?.name||"",tags:p?.tags||"",notes:p?.notes||"",favorite:!!p?.favorite}}, {immediate:true})
const choices = computed(()=>r.value.presets.map((p,i)=>({p,i})).filter(({p,i}) =>
  i===r.value.slotIndex || !filter.value || [p?.name,p?.label,p?.tags,p?.notes,p?.stage,...(p?.members||[]).map(m=>nameOf(m.id))]
    .join(" ").toLowerCase().includes(filter.value.toLowerCase())).sort((a,b)=>Number(!!b.p?.favorite)-Number(!!a.p?.favorite)))
const rank = ["","#ccc","#a6df72","#61bbfa","#ceacff","#ffcf73","#ff9756"]
const vPortrait:ObjectDirective<HTMLImageElement,string> = {
  mounted(el,{value}) { r.value.image(el,value,el.hasAttribute("data-large")) }
}
const keys = ["branch","position","factions"] as const
const titles = computed(()=>({branch:t("全部分支","All branches"),position:t("部署位置","Position"),factions:t("全部阵营","All factions")}))
const labels = computed<Record<string,string>>(()=>({MELEE:t("近战","Melee"),RANGED:t("远程","Ranged"),ALL:t("不限","Any tile")}))
const pool = computed(()=>r.value.ops.filter(o=>!f.role || o.category===f.role))
const options = computed(()=>keys.map(key=>{
  const all = pool.value.flatMap(o=>r.value.training[o.id]?.[key] || [])
  return {key, choices:[...new Set(all)].sort((a,b)=>a.localeCompare(b,"zh"))}
}))
const filterCount = computed(()=>keys.filter(k=>f[k]).length)
watch(()=>f.role,()=>{
  for (const {key,choices} of options.value) if (!choices.includes(f[key])) f[key]=""
})
function reset() { Object.assign(f,{query:"",role:"",stars:"",branch:"",position:"",factions:"",page:0}) }
const matches = computed(()=>{
  const query=f.query.trim().toLowerCase()
  return pool.value.filter(o=>(!f.stars || o.rarity===Number(f.stars)) &&
    r.value.matchMeta(r.value.training[o.id],f) &&
    [o.id,o.name,o.code].some(x=>x?.toLowerCase().includes(query)))
})
const pageCount = computed(()=>Math.ceil(matches.value.length/24))
watch(()=>[f.query,f.stars,f.role,f.branch,f.position,f.factions],()=>{f.page=0})
watch(f,()=>{if(cards.value)cards.value.scrollTop=0})
function toggle(id:string) {
  const i=r.value.team.indexOf(id)
  if(i<0) r.value.move(id,r.value.team.length)
  else r.value.removeMember(i)
}
function start(e:DragEvent,id:string) {
  if(!id || !e.dataTransfer) return
  drag.value=id
  e.dataTransfer.setData("text/plain",id)
  e.dataTransfer.effectAllowed="move"
}
function end() {drag.value="";over.value=-1}
function drop(index:number) {
  if(drag.value) r.value.move(drag.value,index)
  end()
}
function shift(i:number,delta:number) {
  const dest=i+delta
  if(r.value.team[i] && dest>=0 && dest<r.value.team.length) r.value.move(r.value.team[i],dest)
}
function readFile() {
  const selected=file.value?.files?.[0]
  if(selected) r.value.importTeam(selected)
  if(file.value) file.value.value=""
}
</script>
<template>
  <div v-if="!dock" class="title teamTitle">
    <h1>{{ r.title }}</h1>
    <div class="flex">
      <button id="import" @click="file?.click()">{{ t("导入","Import") }}</button>
      <input ref="file" hidden id="file" type="file" accept=".json" @change="readFile">
      <button id="export" @click="r.exportTeam">{{ t("导出","Export") }}</button>
    </div>
    <BattleControls/>
  </div>
  <section>
    <div v-if="!dock" class="head">
      <h2 id="total" aria-live="polite">{{ r.team.length }} / 12</h2>
      <small>{{ t("点击或拖入干员 · 拖拽、依次点选两格或按 Alt + ← / → 排序","Click or drag to add · Reorder by dragging, selecting two slots or Alt + ← / →") }}</small>
      <button id="clear" :disabled="!r.team.length" @click="r.clear">{{ t("清空","Clear") }}</button>
    </div>
    <div v-if="r.presets.length" id="profiles">
      <select id="squadSlot" :aria-label="t('编队槽','Squad slot')" :value="r.slotIndex" @change="r.selectSlot(+($event.target as HTMLSelectElement).value)">
        <option v-for="{p,i} in choices" :key="i" :value="i">{{ p?.favorite?"★ ":"" }}{{ p?.name || t("编队 ","Squad ")+(i+1) }} / {{ p?.members?.length ? p.label+" · "+nameOf(p.members[0].id)+" ×"+p.members.length : t("空","Empty") }}</option>
      </select>
      <button id="recall" :disabled="!r.presets[r.slotIndex]||r.savingSlot" @click="r.recallTeam">{{ t("切换","Load") }}</button>
      <button id="storeTeam" :disabled="!r.canSave||r.savingSlot" @click="r.storeTeam(note)">{{ t("保存编队","Save squad") }}</button>
    </div>
    <details v-if="!dock && r.presets.length" class="squadInfo">
      <summary>{{ t("管理编队 · 另存为","Manage squads · Save as") }}</summary>
      <div>
        <input type="search" v-model.trim="filter" :placeholder="t('筛选上方列表','Filter list above')" :aria-label="t('搜索编队','Search squads')">
        <input v-for="key in (['name','tags','notes'] as const)" :key="key" :maxlength="key==='notes'?200:48"
          :aria-label="t(({name:'名称',tags:'标签',notes:'备注'})[key],key)" :placeholder="t(({name:'名称',tags:'标签',notes:'备注'})[key],key)" v-model.trim="note[key]">
        <label><input type="checkbox" v-model="note.favorite">{{ t("收藏","Star") }}</label>
        <button :disabled="!r.canSave||r.savingSlot||r.presets.length>=256" @click="r.storeTeam(note,true)">{{ t("另存为新编队","Save as new squad") }}</button>
      </div>
    </details>
    <div class="slots" id="slots">
      <div v-for="(_,i) in 12" :key="r.team[i] || i" class="slot" :class="{filled:r.team[i],over:r.chosen===i || over===i,editing:r.team[i]===r.member?.id && !!r.member}"
        role="button" tabindex="0" :aria-label="(i+1)+' '+(r.team[i]?nameOf(r.team[i]):t('空位','Empty'))"
        :aria-pressed="r.chosen===i" :draggable="!!r.team[i]" @click="r.chooseSlot(i)"
        @keydown.enter.self.prevent="r.chooseSlot(i)" @keydown.space.self.prevent="r.chooseSlot(i)"
        @keydown.alt.left.self.prevent="shift(i,-1)" @keydown.alt.right.self.prevent="shift(i,1)"
        @dragstart="start($event,r.team[i])" @dragend="end"
        @dragover.prevent="drag && (over=i)" @dragleave="over=-1" @drop.prevent="drop(i)">
        <template v-if="r.team[i]">
          <img v-portrait="r.team[i]" draggable="false" alt=""><label>{{ nameOf(r.team[i]) }}</label>
          <b>{{ String(i+1).padStart(2,"0") }}</b>
          <button :aria-label="t('移除 ','Remove ')+nameOf(r.team[i])" @click.stop="r.removeMember(i)">×</button>
        </template>
        <template v-else>+</template>
      </div>
    </div>
    <Training/>
  </section>
  <div v-if="dock" id="quick">
    <button v-for="(name,id) in r.classes" :key="id" :aria-pressed="f.role===id" @click="f.role=f.role===id?'':id">{{ name }}</button>
  </div>
  <div class="bar">
    <input id="query" type="search" v-model="f.query" :aria-label="t('搜索干员','Search operators')" :placeholder="t('搜索干员、编号或 ID','Operator name, code or ID')">
    <select id="role" v-model="f.role" :aria-label="t('职业','Class')">
      <option value="">{{ t("全部职业","All classes") }}</option>
      <option v-for="(name,id) in r.classes" :key="id" :value="id">{{ name }}</option>
    </select>
    <select id="stars" v-model="f.stars" :aria-label="t('星级','Rarity')">
      <option value="">{{ t("全部星级","All rarities") }}</option>
      <option v-for="n in [6,5,4,3,2,1]" :key="n" :value="String(n)">{{ n }} ★</option>
    </select>
    <div class="controls">
      <button id="prev" :aria-label="t('上一页','Previous page')" :disabled="!f.page" @click="f.page--">‹</button>
      <span id="pages" role="status">{{ matches.length }} · {{ pageCount?f.page+1:0 }} / {{ pageCount }}</span>
      <button id="next" :aria-label="t('下一页','Next page')" :disabled="f.page+1>=pageCount" @click="f.page++">›</button>
    </div>
  </div>
  <details v-if="options.some(x=>x.choices.length)" class="opFilters" :open="!!filterCount">
    <summary>{{ t("更多筛选","More filters") }}{{ filterCount?" · "+filterCount:"" }}</summary>
    <div>
      <select v-for="{key,choices} in options" :key="key" v-model="f[key]" :aria-label="titles[key]">
        <option value="">{{ titles[key] }}</option>
        <option v-for="v in choices" :key="v" :value="v">{{ labels[v]||v }}</option>
      </select>
      <button @click="reset">{{ t("重置筛选","Reset filters") }}</button>
    </div>
  </details>
  <div class="cards" id="cards" ref="cards">
    <button v-for="o in matches.slice(f.page*24,f.page*24+24)" :key="o.id" class="card"
      :class="{on:r.team.includes(o.id)}" :aria-pressed="r.team.includes(o.id)" :style="{'--rank':rank[o.rarity]}"
      :title="o.id" draggable="true" @dragstart="start($event,o.id)" @dragend="end" @click="toggle(o.id)">
      <img v-portrait="o.id" :data-large="dock?undefined:''" draggable="false" alt="">
      <b>{{ r.team.includes(o.id) ? "✓ "+(r.team.indexOf(o.id)+1) : o.rarity+" ★" }}</b>
      <label>{{ o.name }}<small>{{ r.classes[o.category]||o.category }}</small></label>
    </button>
    <button v-if="!matches.length" @click="reset">{{ t("没有匹配项 · 重置筛选","No matches · Reset filters") }}</button>
  </div>
  <footer v-if="!dock">{{ t("点击队员调整练度。保存编队会记录关卡、顺序及练度。","Select a member to edit. Saved squads include stage, order and training.") }}</footer>
</template>
<style>
.slot.editing {border:1px solid var(--mint)}
.slot:focus-visible {outline:2px solid white;outline-offset:2px}
.slot.over {box-shadow:0 0 0 2px var(--mint)}
</style>
<style scoped>
.squadInfo{margin:10px 0;color:var(--soft);font-size:13px}
.squadInfo summary{cursor:pointer}
.squadInfo div{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:8px}
.squadInfo input:not([type=checkbox]){flex:1 1 135px;min-width:0}
</style>
