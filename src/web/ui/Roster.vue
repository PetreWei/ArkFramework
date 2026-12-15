<script setup lang="ts">
import BattleControls from "./BattleControls.vue"
import {computed,ref,watch,type ObjectDirective} from "vue"
import {roster as r,filters as f,t,nameOf} from "./roster"
import SkillBadge from "./SkillBadge.vue"
import {byRelease,internalOrder} from "./roster"
import Training from "./Training.vue"
import {preferences} from "./stores"
const order=ref(sessionStorage.operatorOrderV2 || "release")
const showTeam=ref(true),showHelp=ref(false)
const showTraining=ref(true)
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
const keys = ["branch","position","factions"] as const
const titles = computed(()=>({branch:t("全部分支","All branches"),position:t("部署位置","Position"),factions:t("全部阵营","All factions")}))
const labels = computed<Record<string,string>>(()=>({MELEE:t("近战","Melee"),RANGED:t("远程","Ranged"),ALL:t("不限","Any tile")}))
const pool = computed(()=>r.value.ops.filter(o=>!f.role || o.category===f.role))
const options = computed(()=>keys.map(key=>{
  const all = pool.value.flatMap(o=>r.value.training[o.id]?.[key] || [])
  return {key, choices:[...new Set(all)].sort((a,b)=>collator.value.compare(a,b))}
}))
const filterCount = computed(()=>keys.filter(k=>f[k]).length)
watch(()=>f.role,()=>{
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
    <div class="head">
      <strong>{{ t("当前编队","Current squad") }}</strong>
      <h2 id="total" aria-live="polite">{{ r.team.length }} / 12</h2>
      <button class="help" :title="t('拖拽或按 Alt + ← / → 调整顺序','Drag or press Alt + ← / → to reorder')" @click="showHelp=!showHelp" :aria-expanded="showHelp">?</button>
      <button id="sortTeam" :disabled="r.team.length<2" @click="r.sortTeam(byRelease)">{{ t("实装时间","Release date") }} ↓</button>
      <button id="sortTeamId" :disabled="r.team.length<2" @click="r.sortTeam(internalOrder)">{{ t("内部编号","Internal ID") }} ↑</button>
      <button id="clear" :disabled="!r.team.length" @click="r.clear">{{ t("清空","Clear") }}</button>
      <button class="collapse" :aria-label="t('当前编队','Current squad')" :aria-expanded="showTeam" @click="showTeam=!showTeam">{{ showTeam?"−":"＋" }}</button>
    </div>
    <div v-show="showTeam">
    <p v-if="showHelp" class="hint">{{ t('拖拽或按 Alt + ← / → 调整顺序','Drag or press Alt + ← / → to reorder') }}</p>
    <div v-if="r.presets.length" id="profiles">
      <select id="squadSlot" :title="current?.name || current?.label" :aria-label="t('编队槽','Squad slot')" :value="r.slotIndex" @change="r.selectSlot(+($event.target as HTMLSelectElement).value)">
        <option v-for="{p,i} in choices" :key="i" :value="i">{{ p?.favorite?"◆ ":"" }}{{ p?.name || t("编队 ","Squad ")+(i+1) }} / {{ p?.members?.length ? p.members.length+"/12" : t("空","Empty") }}</option>
      </select>
      <button id="newSlot" :title="t('另存为新编队','Save as new squad')" :disabled="!r.canSave||r.savingSlot||r.presets.length>=256" @click="r.storeTeam({...note,name:''},true)">＋ {{ t("新槽位","New slot") }}</button>
      <button id="recall" :disabled="!r.presets[r.slotIndex]||r.savingSlot" @click="r.recallTeam">{{ t("切换","Load") }}</button>
      <button id="storeTeam" :disabled="!r.canSave||r.savingSlot" @click="r.storeTeam(note)">{{ t("保存编队","Save squad") }}</button>
    </div>
    <details v-if="r.presets.length" class="squadInfo">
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
        :title="r.team[i]?nameOf(r.team[i]):undefined" role="button" tabindex="0" :aria-label="(i+1)+' '+(r.team[i]?nameOf(r.team[i]):t('空位','Empty'))"
        :aria-pressed="r.chosen===i" :draggable="!!r.team[i]" @click="r.chooseSlot(i)"
        @keydown.enter.self.prevent="r.chooseSlot(i)" @keydown.space.self.prevent="r.chooseSlot(i)"
        @keydown.alt.left.self.prevent="shift(i,-1)" @keydown.alt.right.self.prevent="shift(i,1)"
        @dragstart="start($event,r.team[i])" @dragend="end"
        @dragover.prevent="drag && (over=i)" @dragleave="over=-1" @drop.prevent="drop(i)">
        <template v-if="r.team[i]">
          <img v-portrait="r.team[i]" draggable="false" alt=""><span class="slotName"><span>{{ nameOf(r.team[i]) }}</span><SkillBadge :id="r.team[i]"/></span>
          <b>{{ String(i+1).padStart(2,"0") }}</b>
          <button :aria-label="t('移除 ','Remove ')+nameOf(r.team[i])" @click.stop="r.removeMember(i)">×</button>
        </template>
        <template v-else>+</template>
      </div>
    </div>
    <button v-if="r.member" class="trainingToggle" :aria-expanded="showTraining" @click="showTraining=!showTraining">
      <span>{{ nameOf(r.member.id) }}</span>
      <small>E{{ r.member.elite }} · Lv.{{ r.member.level }} · P{{ r.member.potential }}{{ r.member.skill?" · S"+r.member.skill:"" }}</small>
      {{ showTraining?"−":"＋" }}
    </button>
    <Training v-if="showTraining"/>
    </div>
  </section>
  <section class="library">
  <div class="head"><h2>{{ t("干员","Operators") }} <small>{{ matches.length }}</small></h2>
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
  </div>
  <div class="bar">
    <input id="query" type="search" v-model="f.query" :aria-label="t('搜索干员','Search operators')" :placeholder="t('搜索干员、编号或 ID','Operator name, code or ID')">
    <div class="controls">
      <button id="prev" :aria-label="t('上一页','Previous page')" :disabled="!f.page" @click="f.page--">‹</button>
      <span id="pages" role="status">{{ matches.length }} · {{ pageCount?f.page+1:0 }} / {{ pageCount }}</span>
      <button id="next" :aria-label="t('下一页','Next page')" :disabled="f.page+1>=pageCount" @click="f.page++">›</button>
    </div>
  </div>
  <div class="chips" id="role" role="group" :aria-label="t('职业','Class')">
    <button v-for="(name,id) in r.classes" :key="id" :aria-pressed="f.role===id" @click="f.role=f.role===id?'':id">{{ name }}</button>
  </div>
  <div class="chips" id="stars" role="group" :aria-label="t('星级','Rarity')">
    <button v-for="n in 6" :key="n" :style="{'--rank':rank[n]}" :aria-pressed="f.stars===String(n)" @click="f.stars=f.stars===String(n)?'':String(n)">R{{ n }}</button>
    <button class="reset" @click="reset">{{ t("重置筛选","Reset filters") }}</button>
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
      <div class="photo"><img v-portrait="o.id" draggable="false" alt=""></div>
      <b v-if="r.team.includes(o.id)" class="assigned">✓ {{ r.team.indexOf(o.id)+1 }}</b>
      <label><small><span>{{ r.classes[o.category]||o.category }}</span><em :aria-label="t('稀有度','Rarity')+' '+o.rarity">R{{ o.rarity }}</em></small><span class="cardName">{{ o.name }}<SkillBadge v-if="r.team.includes(o.id)" :id="o.id"/></span></label>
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
.squadInfo{margin:10px 0;color:var(--soft);font-size:13px}
.squadInfo summary{cursor:pointer}
.squadInfo div{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:8px}
.squadInfo input:not([type=checkbox]){flex:1 1 135px;min-width:0}
</style>

<style scoped>
.squadGrid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(365px,1fr);gap:16px;align-items:start}
.lineup{grid-column:2;grid-row:1;min-width:0}
.library{grid-column:1;grid-row:1;padding:0 14px 14px;min-width:0}
.library .head{padding-inline:0;justify-content:space-between}
.library .head small,.trainingToggle small,.hint{color:var(--soft);font-weight:400}
.squadGrid .bar{display:grid;grid-template-columns:minmax(100px,1fr) auto;gap:8px;margin:0}
.bar select,.bar input{min-width:0;width:100%;max-width:100%}
.controls{justify-content:flex-end}
.chips{display:flex;gap:4px;flex-wrap:wrap;margin-top:7px}
.chips button{font-size:12px;padding:5px 8px;color:var(--rank,var(--soft));background:#101923}
#role button{flex:auto}
.chips button[aria-pressed=true]{background:#16403e;color:white;border-color:var(--mint)}
.chips .reset{margin-left:auto}
.squadGrid .opFilters{margin:4px 0 0;min-height:26px}
.opFilters summary,.opFilters>div{pointer-events:auto;width:fit-content}
.opFilters summary{padding:6px 0}
#cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));grid-auto-rows:max-content;gap:8px;margin-top:4px}
#cards .card{border:1px solid #354653;border-radius:5px;display:flex;flex-direction:column;aspect-ratio:auto;min-width:0;background:#202d38;text-align:left}
#cards .card .photo{position:relative;width:100%}
#cards .card .photo>img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain}
#cards .card label{position:static;display:block;width:100%;padding:4px 6px 6px;line-height:1.4;font-size:13px;font-weight:600;background:#151f29;white-space:normal;overflow-wrap:anywhere;border-top:2px solid var(--rank)}
#cards .card small{display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#abbcc9;font-weight:400;gap:3px;margin-bottom:1px}
.card small span{overflow-wrap:anywhere}
.card em{color:var(--rank);font:600 12px Consolas,monospace}
#cards .card.on label{background:#123733;border-color:var(--mint)}
#cards .card .assigned{border-radius:0 0 6px 0;padding:2px 7px}
#cards .card:hover{border-color:var(--mint);box-shadow:0 3px 14px #0006}
#slots{grid-template-columns:repeat(6,minmax(0,1fr));padding:12px;gap:6px}
#slots .slot{aspect-ratio:auto;display:flex;flex-direction:column;min-height:72px;align-items:center}
#slots .slot.filled{justify-content:flex-start;background:#1b2833}
#slots .slot>img{width:100%;height:auto;aspect-ratio:1;object-fit:contain}
.slotName,.cardName{display:flex;align-items:center;justify-content:space-between;gap:3px;overflow-wrap:anywhere}
.slotName{width:100%;flex:1 0 auto;background:#101a23;padding:3px;color:white;font-size:11px;line-height:1.25}
.slotName :deep(.skillBadge),.cardName :deep(.skillBadge){position:relative;inset:auto;width:21px;flex:none}
#slots{container-type:inline-size}
@container (max-width:500px){.slotName{flex-direction:column;text-align:center}}
#slots .slot button{line-height:20px;padding:0;width:20px}
#slots .slot b{font-size:10px;padding:0 4px}
.lineup .head{gap:8px;flex-wrap:wrap}
.trainingToggle{display:flex;align-items:center;gap:9px;background:transparent;border:none;font-weight:600}
.trainingToggle{width:100%;background:#20303b;padding:12px 16px}
.trainingToggle small{margin-left:auto}
#total{font:600 14px monospace;color:var(--mint)}
#total:before{display:none}
#sortTeam{margin-left:auto}
.lineup .head button{padding:5px 8px}
.lineup .head strong{font-size:15px;letter-spacing:0}
.collapse{color:var(--mint)}
.help{border-radius:50%}
.squadInfo,.hint{margin:0 14px;font-size:13px}
.lineup :deep(#training:not([hidden])){grid-template-columns:repeat(3,minmax(0,1fr));padding:12px;gap:9px}
.lineup :deep(#training select){width:100%;min-width:0}
.lineup :deep(#training label){min-width:0}
.lineup :deep(#trainingTools details){margin-left:0;flex-basis:100%}
.lineup :deep(#trainingTools details button){max-width:100%;white-space:normal}
#profiles:not([hidden]){padding:8px 12px;display:flex;flex-wrap:wrap;gap:6px}
#profiles #squadSlot{min-width:110px;flex:1}
#profiles button{padding:6px 9px}
#cards .card{justify-content:flex-start;padding:0}
#cards .card label{flex:1 0 auto}
#cards .card .photo{flex:none}
@media(min-width:901px){
 .squadGrid{grid-template-columns:minmax(0,1.3fr) minmax(435px,1fr);height:max(500px,calc(100dvh - 146px));align-items:stretch;padding-bottom:12px}
 .squadGrid .lineup,.squadGrid .library{overflow:auto;max-height:none;min-height:0;position:static}
 .library{display:flex;flex-direction:column}
 .library>*{flex-shrink:0}
 #cards{flex:1 1 auto;min-height:170px;overflow:auto;align-content:start;padding-right:4px}

 #slots{padding-block:8px}
 .lineup .head{position:sticky;top:0;background:var(--card);z-index:3;gap:4px;padding:8px}
}
@media(min-width:1100px) and (min-height:850px){.lineup{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto}}
@media(max-width:900px){.squadGrid{grid-template-columns:minmax(0,1fr)}.lineup,.library{grid-column:1;grid-row:auto}#slots{grid-template-columns:repeat(auto-fit,minmax(50px,1fr))}}
@media(max-width:600px){.squadGrid .bar{grid-template-columns:1fr 1fr}.bar input{grid-column:1/-1}#cards{grid-template-columns:repeat(3,minmax(0,1fr))}.lineup :deep(#training:not([hidden])){grid-template-columns:repeat(2,minmax(0,1fr))}#slots{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>
