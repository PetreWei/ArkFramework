<script setup lang="ts">
import BattleControls from "./BattleControls.vue"
import {computed,ref,watch,type ObjectDirective} from "vue"
import {roster as r,filters as f,t,nameOf,categories} from "./roster"
import ModuleBadge from "./ModuleBadge.vue"
import ClassBadge from "./ClassBadge.vue"
import SkillBadge from "./SkillBadge.vue"
import {byRelease,internalOrder} from "./roster"
import Training from "./Training.vue"
import {preferences} from "./stores"
const order=ref(sessionStorage.operatorOrderV2 || "release")
const showTeam=ref(true)
watch(order,v=>{sessionStorage.operatorOrderV2=v;f.page=0;cards.value?.scrollTo(0,0)})
const collator=computed(()=>new Intl.Collator(preferences.locale,{numeric:true}))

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
  mounted(el,{value}) { r.value.image(el,value,false) }
}
const keys = ["position","factions"] as const
const titles = computed(()=>({position:t("部署位置","Position"),factions:t("全部阵营","All factions")}))
const labels = computed<Record<string,string>>(()=>({MELEE:t("近战","Melee"),RANGED:t("远程","Ranged"),ALL:t("不限","Any tile")}))
const pool = computed(()=>r.value.ops.filter(o=>!f.role || o.category===f.role))
const branches=computed(()=>{
  const items=new Map<string,string>()
  if(f.role)for(const op of pool.value){
    const data=r.value.training[op.id]
    if(data?.branch)items.set(data.branchId || data.branch,data.branch)
  }
  return [...items].sort((a,b)=>collator.value.compare(a[1],b[1]))
})
const vBranch:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) { r.value.image(el,"branch_"+value,true) }
}
const options = computed(()=>keys.map(key=>{
  const all = pool.value.flatMap(o=>r.value.training[o.id]?.[key] || [])
  return {key, choices:[...new Set(all)].sort((a,b)=>collator.value.compare(a,b))}
}))
const filterCount = computed(()=>keys.filter(k=>f[k]).length)
watch(()=>f.role,()=>{
  f.branch=""
  for (const {key,choices} of options.value) if (!choices.includes(f[key])) f[key]=""
})
function reset() { Object.assign(f,{query:"",role:"",stars:"",branch:"",position:"",factions:"",page:0}) }
const matches = computed(()=>{
  const query=f.query.trim().toLowerCase()
  const found=pool.value.filter(o=>(!f.stars || o.rarity===Number(f.stars)) &&
    r.value.matchMeta(r.value.training[o.id],f) &&
    [o.id,o.name,o.code].some(x=>x?.toLowerCase().includes(query)))
  const compare=collator.value.compare
  const position=(id:string)=>r.value.team.indexOf(id)+1||Infinity
  return found.sort((a,b)=>{
    if(order.value==="release" || order.value==="oldest")return byRelease(a.id,b.id,order.value==="oldest")
    if(order.value==="id")return internalOrder(a.id,b.id)
    if(order.value==="squad") {
      const group=position(a.id)-position(b.id)
      if(group)return group
    }
    if(order.value==="class"){
      const group=compare(r.value.classes[a.category]||a.category,r.value.classes[b.category]||b.category)
      if(group)return group
    }
    if(order.value!=="name" && a.rarity!==b.rarity)return order.value==="ascending"?a.rarity-b.rarity:b.rarity-a.rarity
    return compare(a.name,b.name)||compare(a.id,b.id)
  })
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
  <div class="title teamTitle">
    <h1>{{ r.title }}</h1>
    <div class="flex">
      <button id="import" @click="file?.click()">{{ t("导入","Import") }}</button>
      <input ref="file" hidden id="file" type="file" accept=".json" @change="readFile">
      <button id="export" @click="r.exportTeam">{{ t("导出","Export") }}</button>
    </div>
    <BattleControls/>
  </div>
  <div class="squadGrid">
  <section class="lineup">
    <div class="head teamBar">
      <h2>{{ t("编队","Squad") }} <small id="total" aria-live="polite">{{ r.team.length }}/12</small></h2>
      <template v-if="r.presets.length">
      <select id="squadSlot" :title="current?.name || current?.label" :aria-label="t('编队槽','Squad slot')" :value="r.slotIndex" @change="r.selectSlot(+($event.target as HTMLSelectElement).value)">
        <option v-for="{p,i} in choices" :key="i" :value="i">{{ p?.name || t("编队 ","Squad ")+(i+1) }}</option>
      </select>
      <button id="newSlot" :aria-label="t('新槽位','New slot')" :title="t('另存为新编队','Save as new squad')" :disabled="!r.canSave||r.savingSlot||r.presets.length>=256" @click="r.storeTeam({...note,name:''},true)">＋</button>
      <button id="recall" :disabled="!r.presets[r.slotIndex]||r.savingSlot" @click="r.recallTeam">{{ t("切换","Load") }}</button>
      <button id="storeTeam" :disabled="!r.canSave||r.savingSlot" @click="r.storeTeam(note)">{{ t("保存","Save") }}</button>
      </template>
      <button id="teamMenu" popovertarget="teamOptions" :title="t('排序','Sort')+' · '+t('编队','Squad')" :aria-label="t('排序','Sort')+' · '+t('编队','Squad')">⋯</button>
      <button id="clear" :disabled="!r.team.length" @click="r.clear">{{ t("清空","Clear") }}</button>
      <button class="collapse" :aria-label="t('编队','Squad')" :aria-expanded="showTeam" @click="showTeam=!showTeam">{{ showTeam?"−":"＋" }}</button>
    </div>
    <div id="teamOptions" popover="auto">
      <strong>{{ t("排序","Sort") }}</strong>
      <div>
      <button popovertarget="teamOptions" popovertargetaction="hide" id="sortTeam" :disabled="r.team.length<2" @click="r.sortTeam(byRelease)">{{ t("实装时间","Release date") }} ↓</button>
      <button popovertarget="teamOptions" popovertargetaction="hide" id="sortTeamId" :disabled="r.team.length<2" @click="r.sortTeam(internalOrder)">{{ t("内部编号","Internal ID") }} ↑</button>
      </div>
      <p>{{ t('拖拽或按 Alt + ← / → 调整顺序','Drag or press Alt + ← / → to reorder') }}</p>
      <div v-if="r.presets.length" class="slotFields">
        <input type="search" v-model.trim="filter" :placeholder="t('筛选上方列表','Filter list above')" :aria-label="t('搜索编队','Search squads')">
        <input v-for="key in (['name','tags','notes'] as const)" :key="key" :maxlength="key==='notes'?200:48"
          :aria-label="t(({name:'名称',tags:'标签',notes:'备注'})[key],key)" :placeholder="t(({name:'名称',tags:'标签',notes:'备注'})[key],key)" v-model.trim="note[key]">
        <label><input type="checkbox" v-model="note.favorite">{{ t("收藏","Star") }}</label>
        <button :disabled="!r.canSave||r.savingSlot||r.presets.length>=256" popovertarget="teamOptions" popovertargetaction="hide" @click="r.storeTeam(note,true)">{{ t("另存为新编队","Save as new squad") }}</button>
      </div>
    </div>
    <div v-show="showTeam">
    <div class="slots" id="slots">
      <div v-for="(_,i) in 12" :key="r.team[i] || i" class="slot" :class="{filled:r.team[i],over:r.chosen===i || over===i,editing:r.team[i]===r.member?.id && !!r.member}"
        :title="r.team[i]?nameOf(r.team[i]):undefined" role="button" tabindex="0" :aria-label="(i+1)+' '+(r.team[i]?nameOf(r.team[i]):t('空位','Empty'))"
        :aria-pressed="r.chosen===i" :draggable="!!r.team[i]" @click="r.chooseSlot(i)"
        @keydown.enter.self.prevent="r.chooseSlot(i)" @keydown.space.self.prevent="r.chooseSlot(i)"
        @keydown.alt.left.self.prevent="shift(i,-1)" @keydown.alt.right.self.prevent="shift(i,1)"
        @dragstart="start($event,r.team[i])" @dragend="end"
        @dragover.prevent="drag && (over=i)" @dragleave="over=-1" @drop.prevent="drop(i)">
        <template v-if="r.team[i]">
          <img v-portrait="r.team[i]" draggable="false" alt="">
          <ClassBadge :category="categories.get(r.team[i]) || ''"/>
          <span class="loadout"><SkillBadge :id="r.team[i]"/><ModuleBadge :id="r.team[i]"/></span>
          <button :aria-label="t('移除 ','Remove ')+nameOf(r.team[i])" @click.stop="r.removeMember(i)">×</button>
        </template>
        <template v-else>+</template>
      </div>
    </div>
    <Training/>
    </div>
  </section>
  <section class="library">
  <div class="head"><h2>{{ t("干员","Operators") }} <small>{{ matches.length }}</small></h2>
    <input id="query" type="search" v-model="f.query" :aria-label="t('搜索干员','Search operators')" :placeholder="t('搜索干员、编号或 ID','Operator name, code or ID')">
    <select id="operatorSort" v-model="order" :aria-label="t('干员排序','Sort operators')">
      <option value="release">{{ t("实装时间","Release date") }} ↓</option>
      <option value="oldest">{{ t("实装时间","Release date") }} ↑</option>
      <option value="id">{{ t("内部编号","Internal ID") }}</option>
      <option value="rarity">{{ t("稀有度降序","Rarity ↓") }}</option>
      <option value="ascending">{{ t("稀有度升序","Rarity ↑") }}</option>
      <option value="name">{{ t("名称","Name") }}</option>
      <option value="class">{{ t("职业","Class") }}</option>
      <option value="squad">{{ t("已入队优先","In squad first") }}</option>
    </select>
    <div class="controls">
      <button id="prev" :aria-label="t('上一页','Previous page')" :disabled="!f.page" @click="f.page--">‹</button>
      <span id="pages" role="status">{{ pageCount?f.page+1:0 }} / {{ pageCount }}</span>
      <button id="next" :aria-label="t('下一页','Next page')" :disabled="f.page+1>=pageCount" @click="f.page++">›</button>
    </div>
  </div>
  <div class="quickFilters">
  <div class="chips" id="role" role="group" :aria-label="t('职业','Class')">
    <button v-for="(name,id) in r.classes" :key="id" :title="name" :aria-label="name" :aria-pressed="f.role===id" @click="f.role=f.role===id?'':id"><ClassBadge :category="id"/></button>
  </div>
  <div class="chips" id="stars" role="group" :aria-label="t('星级','Rarity')">
    <button v-for="n in 6" :key="n" :style="{'--rank':rank[n]}" :aria-pressed="f.stars===String(n)" @click="f.stars=f.stars===String(n)?'':String(n)">R{{ n }}</button>
  </div>
  <button class="reset" :aria-label="t('重置筛选','Reset filters')" :title="t('重置筛选','Reset filters')" @click="reset">↺</button>
  </div>
  <div v-if="branches.length" id="branches" class="chips" role="group" :aria-label="t('分支','Branch')">
    <button v-for="[key,name] in branches" :key="key" :title="name" :aria-label="name"
      :aria-pressed="f.branch===key" @click="f.branch=f.branch===key?'':key">
      <img v-if="/^[a-z]+$/.test(key)" v-branch="key" alt="" draggable="false" @load="($event.target as HTMLImageElement).classList.add('ready')">
      <span>{{ name }}</span>
    </button>
  </div>
  <details v-if="options.some(x=>x.choices.length)" class="opFilters" :open="!!filterCount">
    <summary>{{ t("更多筛选","More filters") }}{{ filterCount?" · "+filterCount:"" }}</summary>
    <div>
      <select v-for="{key,choices} in options" :key="key" v-model="f[key]" :aria-label="titles[key]">
        <option value="">{{ titles[key] }}</option>
        <option v-for="v in choices" :key="v" :value="v">{{ labels[v]||v }}</option>
      </select>
    </div>
  </details>
  <div class="cards" id="cards" ref="cards">
    <button v-for="o in matches.slice(f.page*24,f.page*24+24)" :key="o.id" class="card"
      :class="{on:r.team.includes(o.id)}" :aria-pressed="r.team.includes(o.id)" :style="{'--rank':rank[o.rarity]}"
      :data-id="o.id" :title="[o.name,r.classes[o.category],r.training[o.id]?.branch,o.code,o.id].filter(Boolean).join(' · ')" draggable="true" @dragstart="start($event,o.id)" @dragend="end" @click="toggle(o.id)">
      <div class="photo"><img v-portrait="o.id" draggable="false" alt=""><ClassBadge :category="o.category"/><em :aria-label="t('稀有度','Rarity')+' '+o.rarity">R{{ o.rarity }}</em></div>
      <b v-if="r.team.includes(o.id)" class="assigned">✓ {{ r.team.indexOf(o.id)+1 }}</b>
      <label><span class="cardName">{{ o.name }}<SkillBadge v-if="r.team.includes(o.id)" :id="o.id"/></span></label>
    </button>
    <button v-if="!matches.length" @click="reset">{{ t("没有匹配项 · 重置筛选","No matches · Reset filters") }}</button>
  </div>
  </section>
  </div>
</template>
<style>
.slot.editing {border:1px solid var(--mint)}
.slot:focus-visible {outline:2px solid white;outline-offset:2px}
.slot.over {box-shadow:0 0 0 2px var(--mint)}
</style>
<style scoped>
#teamOptions{width:min(380px,90vw);padding:16px;color:white;background:var(--card);border:1px solid var(--line);border-radius:8px;box-shadow:0 12px 36px #0009}
#teamOptions::backdrop{background:#0005}
#teamOptions div{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}
#teamOptions p{color:var(--soft);font-size:13px}
.slotFields{border-top:1px solid var(--line);padding-top:12px}
.slotFields input:not([type=checkbox]){width:100%}
.slotFields button{margin-left:auto}
.squadGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.lineup{grid-column:2;grid-row:1;min-width:0}
.library{grid-column:1;grid-row:1;padding:0 14px 14px;min-width:0}
.squadGrid .head{display:flex;align-items:center;gap:6px;flex-wrap:wrap;height:auto;min-height:54px;padding:9px 0}
.squadGrid .teamBar{padding-inline:12px}
.head h2{white-space:nowrap;gap:6px;font-size:15px}
.library .head small{color:var(--soft);font-weight:400}
.head :is(button,input,select){height:34px;font-size:13px;min-width:0}
.head button{padding:0 8px}
.head select{padding-right:25px}
#query,#squadSlot{flex:1 1 100px;width:0;min-width:90px;padding-left:9px}
#operatorSort{max-width:138px}
.controls{gap:4px;white-space:nowrap;font-size:12px}
.controls button{min-width:27px}
#teamMenu{margin-left:auto;font-size:18px}
.quickFilters{display:grid;grid-template-columns:minmax(224px,8fr) minmax(168px,6fr) 28px;gap:8px;margin-top:8px;overflow-x:auto}
.chips{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px}
.chips button,.quickFilters .reset{display:grid;place-items:center;min-width:0;height:32px;font-size:12px;padding:0;color:var(--rank,var(--soft));background:#101923}
#role :deep(.classBadge){position:static;background:none;width:24px;height:24px}
.chips button[aria-pressed=true]{background:#16403e;color:white;border-color:var(--mint)}
.quickFilters .reset{font-size:18px}
#branches{display:flex;gap:4px;margin-top:6px;overflow-x:auto}
#branches button{min-width:32px;flex:none;padding:0 5px}
#branches img{width:24px;height:24px;object-fit:contain}
#branches img:not(.ready),#branches img.ready+span{display:none}
#branches button:hover{border-color:var(--mint)}
.quickFilters button:hover{border-color:var(--mint)}
.squadGrid .opFilters{margin:4px 0 0;min-height:26px}
.opFilters summary,.opFilters>div{pointer-events:auto;width:fit-content}
.opFilters summary{padding:6px 0}
#cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));grid-auto-rows:max-content;gap:8px;margin-top:4px}
#cards .card{border:1px solid #354653;border-radius:5px;display:flex;flex-direction:column;aspect-ratio:auto;min-width:0;background:#202d38;text-align:left}
#cards .card .photo{position:relative;width:100%}
#cards .card .photo>img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain}
#cards .card label{position:static;display:block;width:100%;padding:4px 6px 6px;line-height:1.4;font-size:13px;font-weight:600;background:#151f29;white-space:normal;overflow-wrap:anywhere;border-top:2px solid var(--rank)}
.card em{position:absolute;right:0;bottom:0;padding:2px 5px;border-radius:4px 0 0;background:#09111de6;color:var(--rank);font:600 12px Consolas,monospace}
#cards .card.on label{background:#123733;border-color:var(--mint)}
#cards .card .assigned{left:auto;right:0;border-radius:0 0 0 6px;padding:2px 7px}
#cards .card:hover{border-color:var(--mint);box-shadow:0 3px 14px #0006}
#slots{grid-template-columns:repeat(6,minmax(0,1fr));padding:12px;gap:6px}
#slots .slot{aspect-ratio:auto;display:flex;flex-direction:column;min-height:72px;align-items:center;gap:0}
#slots .slot.filled{justify-content:flex-start;background:#1b2833}
#slots .slot>img{width:100%;height:auto;aspect-ratio:1;object-fit:contain}
.cardName{display:flex;align-items:center;justify-content:space-between;gap:3px;overflow-wrap:anywhere}
.loadout{display:flex;align-items:center;justify-content:center;gap:4px;width:100%;background:#101a23;padding:3px;min-height:28px}
.loadout :deep(.skillBadge),.cardName :deep(.skillBadge){position:relative;inset:auto;width:22px;flex:none}
.loadout :deep(.moduleBadge){width:min(48%,32px);height:24px;aspect-ratio:auto}
#slots .slot>img{max-height:clamp(56px,10vh,108px)}
#total{font:600 13px monospace;color:var(--mint)}
.collapse{color:var(--mint)}
.lineup :deep(#training select){width:100%;min-width:0}
.lineup :deep(#training label){min-width:0}
#cards .card{justify-content:flex-start;padding:0}
#cards .card label{flex:1 0 auto}
#cards .card .photo{flex:none}
@media(min-width:901px){
 .squadGrid{grid-template-columns:repeat(2,minmax(0,1fr));height:max(500px,calc(100dvh - 146px));align-items:stretch;padding-bottom:12px}
 .squadGrid .lineup,.squadGrid .library{overflow:auto;max-height:none;min-height:0;position:static}
 .library{display:flex;flex-direction:column}
 .library>*{flex-shrink:0}
 #cards{flex:1 1 auto;min-height:170px;overflow:auto;align-content:start;padding-right:4px}

 #slots{padding-block:8px}
 .lineup .head{position:sticky;top:0;background:var(--card);z-index:3}
}
@media(min-width:1100px) and (min-height:850px){.lineup{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}}
@media(min-width:901px) and (max-height:820px){
 #slots{padding-block:5px;gap:4px}
 #slots .slot>img{max-height:clamp(52px,calc(20vh - 80px),84px)}
 .loadout{min-height:24px;padding:1px}
}
@media(max-width:900px){.squadGrid{grid-template-columns:minmax(0,1fr)}.lineup,.library{grid-column:1;grid-row:auto}#slots{grid-template-columns:repeat(auto-fit,minmax(50px,1fr))}}
@media(max-width:600px){.controls{margin-left:auto}#cards{grid-template-columns:repeat(3,minmax(0,1fr))}#slots{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>
