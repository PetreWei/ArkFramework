<script setup lang="ts">
import {regularSlots,visibleSlots} from "./capacity"
import {computed,ref,watch,type ObjectDirective} from "vue"
import {roster as r,filters as f,t,nameOf,categories,rank,rarityColors} from "./roster"
import ClassBadge from "../../components/ClassBadge.vue"
import SkillBadge from "../../components/SkillBadge.vue"
import {byName,byRarity,byRelease,internalOrder} from "./roster"
import SquadPicker from "./SquadPicker.vue"
import OperatorBuild from "./OperatorBuild.vue"
import {preferences} from "../../app/stores"
import type {Member} from "./roster"
const emit=defineEmits<{expand:[boolean]}>()
const {preset,builds,expanded=false,first=false}=defineProps<{first?:boolean;expanded?:boolean;preset?:string[];builds?:Member[]}>()
const selected=defineModel<number>("inspection",{default:0})
const sortOptions=[
  ["release","实装时间","Release time","↓"],["oldest","实装时间","Release time","↑"],
  ["name","名称","Name","↑"],["nameDesc","名称","Name","↓"],
  ["rarity","稀有度","Rarity","↓"],["ascending","稀有度","Rarity","↑"],
  ["id","内部编号","Internal ID","↑"],["idDesc","内部编号","Internal ID","↓"]
] as const
const savedOrder=sessionStorage.operatorOrderV2
const order=ref(sortOptions.find(([key])=>key===savedOrder)?.[0] ?? "release")
watch(order,v=>{sessionStorage.operatorOrderV2=v;f.page=0;cards.value?.scrollTo(0,0)})
const collator=computed(()=>new Intl.Collator(preferences.locale,{numeric:true}))

const file = ref<HTMLInputElement>(), cards = ref<HTMLElement>()
// Fit an integer number of rows, including the gaps between them.
watch(cards,(grid,_,cleanup)=>{
  if(!grid)return
  const observer=new ResizeObserver(([entry])=>{
    const {width,height}=entry.contentRect
    if(!width || !height)return
    const columns=Math.max(1,Math.floor((width+8)/96))
    const portrait=(width+8)/columns-8
    const rows=Math.max(1,Math.round((height+8)/(portrait+48)))
    grid.style.setProperty("--rows",String(rows))
  })
  observer.observe(grid)
  cleanup(()=>observer.disconnect())
})
const drag = ref(""), over = ref(-1)
const vPortrait:ObjectDirective<HTMLImageElement,string> = {
  mounted(el,{value}) { r.value.image(el,value,el.hasAttribute("data-bust")) }
}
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
watch(()=>f.role,()=>{f.branch=""})
function reset() { Object.assign(f,{query:"",role:"",stars:"",branch:"",position:"",factions:"",page:0}) }
const matches = computed(()=>{
  const query=f.query.trim().toLowerCase()
  const found=pool.value.filter(o=>(!f.stars || o.rarity===Number(f.stars)) &&
    r.value.matchMeta(r.value.training[o.id],f) &&
    [o.id,o.name,o.code].some(x=>x?.toLowerCase().includes(query)))
  const key=order.value
  return found.sort((a,b)=>{
    if(key==="release" || key==="oldest")return byRelease(a.id,b.id,key==="oldest")
    if(key==="id" || key==="idDesc")return internalOrder(a.id,b.id)*(key==="id"?1:-1)
    if(key==="rarity" || key==="ascending")return byRarity(a,b,key==="ascending")
    return byName(a,b,key==="nameDesc")
  })
})
const pageSize=50
const pageCount = computed(()=>Math.ceil(matches.value.length/pageSize))
watch(()=>[f.query,f.stars,f.role,f.branch,f.position,f.factions],()=>{f.page=0})
watch(f,()=>{if(cards.value)cards.value.scrollTop=0})
const searchHint=computed(()=>t("搜索 {n} 名干员",matches.value.length===1?"Search {n} operator":"Search {n} operators").replace("{n}",String(matches.value.length)))
const squadHelp=computed(()=>t("点击 + 添加，双击干员或点击 − 移除。拖动调整顺序。","Click + to add. Double-click a member or click − to remove. Drag to reorder."))
const operatorHelp=computed(()=>t("双击干员或点击 + 添加，点击 − 移除。也可在两个面板之间拖动。","Double-click an operator or click + to add. Click − to remove. You can also drag between panels."))
const visited=ref(expanded)
watch(()=>expanded,value=>{
  if(value)visited.value=true
  else empty.value=-1
})
const empty=ref(-1)
watch([()=>r.value.slotIndex,()=>r.value.team.join(),()=>r.value.member?.id],()=>{empty.value=-1})
function selectPosition(i:number){
  const id=r.value.team[i]
  empty.value=id ? -1 : i
  if(id)r.value.edit(id)
  else {
    emit("expand",true)
  }
}
function add(id:string){
  if(!r.value.team.includes(id))r.value.move(id,empty.value<0?r.value.team.length:empty.value)
}
function toggleMember(id:string){
  const index=r.value.team.indexOf(id)
  if(index<0)add(id)
  else r.value.removeMember(index)
}
const fromSquad=ref(false)
function start(e:DragEvent,id:string,member=false) {
  if(!id || !e.dataTransfer) return
  fromSquad.value=member
  drag.value=id
  e.dataTransfer.setData("text/plain",id)
  e.dataTransfer.effectAllowed="move"
}
function end() {drag.value="";over.value=-1;fromSquad.value=false}
function returnToLibrary(){
  const index=r.value.team.indexOf(drag.value)
  if(fromSquad.value && index>=0)r.value.removeMember(index)
  end()
}
function drop(index:number) {
  if(drag.value) r.value.move(drag.value,index)
  end()
}
function readFile() {
  const selected=file.value?.files?.[0]
  if(selected) r.value.importTeam(selected)
  if(file.value) file.value.value=""
}
</script>
<template>
  <section v-if="preset" id="panel-squad" class="lineup">
    <div class="head operationBar">
      <h2>{{ t("编队","Squad") }}</h2>
      <span class="presetLabel">{{ t("预设编队","Preset squad") }}</span>
    </div>
    <div class="formation">
      <div class="slots" id="slots" :class="{extended:preset.length>regularSlots}">
        <template v-for="(_,i) in Math.max(regularSlots,preset.length)" :key="i">
          <button v-if="preset[i]" class="slot filled member" :class="{editing:selected===i}"
            :style="{'--rank':rarityColors.get(preset[i])}" :title="nameOf(preset[i])"
            :aria-label="(i+1)+' '+nameOf(preset[i])" :aria-pressed="selected===i" @click="selected=i">
            <img data-bust v-portrait="preset[i]" draggable="false" alt="">
            <ClassBadge :category="categories.get(preset[i]) || ''"/>
            <SkillBadge :id="preset[i]" :fixed-skill="builds?.[i]?.skill ?? 0"/>
          </button>
          <div v-else class="slot vacant" aria-hidden="true"></div>
        </template>
      </div>
      <div v-if="builds" class="build">
        <OperatorBuild :fixed="builds[selected]" :preset="preset" :index="selected" @inspect="selected=$event"/>
      </div>
      <p v-else class="missing">{{ nameOf(preset[selected]) }} · {{ t("无预设练度资料","Preset training unavailable") }}</p>
    </div>
  </section>
  <section v-else class="lineup">
    <div class="head operationBar">
      <h2>{{ t("编队","Squad") }}<sup tabindex="0" :aria-label="squadHelp">ⓘ</sup></h2>
      <div class="quickControls formationActions">
        <button id="sortTeam" :title="t('稀有度','Rarity')+' ↓'" :aria-label="t('稀有度降序','Rarity descending')" :disabled="r.team.length<2" @click="r.sortTeam">
          {{ t("排序","Sort") }}
        </button>
        <button id="clear" :title="t('清空当前编队','Clear current squad')" :aria-label="t('清空当前编队','Clear current squad')" :disabled="!r.team.length || r.savingSlot" @click="r.clear">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 13 11M9 10l2-2 5 5-2 2zM9 10c-1 4-3 6-7 7 3 3 8 4 13 4l-1-6M8 20l2-3"/></svg>
        </button>
      </div>
      <div class="quickControls">
        <SquadPicker v-if="r.presets.length" :manage="expanded"/>
        <button id="selectSquad" aria-controls="operators" :aria-expanded="expanded" :title="t('选择干员','Select operators')" @click="emit('expand',!first)">
          {{ t("选择","Select") }} <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
    <div class="helpText" role="tooltip">{{ squadHelp }}</div>
    <div class="formation">
    <div class="slots" id="slots" :class="{extended:r.team.length>=regularSlots}">
      <div v-for="(_,i) in visibleSlots(r.team.length)" :key="r.team[i] || i" class="slot" :data-extra="i>=regularSlots || undefined" :style="{'--rank':rarityColors.get(r.team[i] || drag)}" :class="{filled:r.team[i],over:over===i || empty===i,editing:empty<0 && r.team[i]===r.member?.id && !!r.member}"
        :title="r.team[i]?nameOf(r.team[i]):undefined" role="button" tabindex="0" :aria-label="(i+1)+' '+(r.team[i]?nameOf(r.team[i]):t('空位','Empty'))"
        :aria-pressed="empty>=0 ? empty===i : !!r.team[i] && r.team[i]===r.member?.id" :draggable="!!r.team[i]" @click="selectPosition(i)"
        @dblclick.prevent="r.team[i] && r.removeMember(i)"
        @keydown.enter.self.prevent="selectPosition(i)" @keydown.space.self.prevent="selectPosition(i)"
        @dragstart="start($event,r.team[i],true)" @dragend="end"
        @dragover.prevent="drag && (over=i)" @dragleave="over=-1" @drop.prevent="drop(i)">
        <template v-if="r.team[i]">
          <img data-bust v-portrait="r.team[i]" draggable="false" alt="">
          <ClassBadge :category="categories.get(r.team[i]) || ''"/>
          <SkillBadge :id="r.team[i]"/>
          <button class="changeMember" :aria-label="t('移除 ','Remove ')+nameOf(r.team[i])" @click.stop="r.removeMember(i)" @dblclick.stop>−</button>
        </template>
        <span v-else class="changeMember" aria-hidden="true">+</span>
      </div>
    </div>
      <div class="build"><OperatorBuild/></div>
    </div>
  </section>
  <section v-if="!preset" v-show="expanded" id="operators" class="library" :class="{receiving:fromSquad}" @dragover="fromSquad && $event.preventDefault()" @drop.prevent="returnToLibrary" :aria-label="t('选择干员','Select operators')">
    <template v-if="visited">
    <div class="head operationBar teamBar">
      <button id="closeOperators" @click="emit('expand',false)">‹ {{ t("关闭","Close") }}</button>
      <h2>{{ t("干员","Operators") }}<sup tabindex="0" :aria-label="operatorHelp">ⓘ</sup></h2>
      <div class="quickControls">
        <div class="fileActions">
          <button id="import" :title="t('导入','Import')" :aria-label="t('导入','Import')" @click="file?.click()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
          </button>
          <input ref="file" hidden id="file" type="file" accept=".json" @change="readFile">
          <button id="export" :title="t('导出','Export')" :aria-label="t('导出','Export')" @click="r.exportTeam">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 15v5h16v-5"/></svg>
          </button>
        </div>
      </div>
    </div>
    <div class="helpText" role="tooltip">{{ operatorHelp }}</div>
  <div class="head searchBar">
    <input id="query" type="search" v-model="f.query" :aria-label="t('搜索干员','Search operators')" :placeholder="searchHint" :title="searchHint">
    <select id="operatorSort" v-model="order" :aria-label="t('干员排序','Sort operators')">
      <option v-for="[key,zh,en,arrow] in sortOptions" :key="key" :value="key">{{ t(zh,en) }} {{ arrow }}</option>
    </select>
    <div id="pages" role="group" :aria-label="t('干员分页','Operator pages')">
      <button id="prev" :aria-label="t('上一页','Previous page')" :disabled="!f.page" @click="f.page--">‹</button>
      <div class="pagePicker">
        <span role="status">{{ pageCount ? f.page+1 : 0 }} / {{ pageCount }}</span>
        <select v-if="pageCount>1" v-model.number="f.page" :aria-label="t('跳转到页','Go to page')" :title="t('跳转到页','Go to page')">
          <option v-for="page in pageCount" :key="page" :value="page-1">{{ page }}</option>
        </select>
      </div>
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
      <span v-if="key==='mechanizedrifleman'" aria-hidden="true">
        <svg class="rifleFallback" viewBox="0 0 64 64" fill="currentColor">
          <path d="M32 5 34 48H30Z M32 51 36 57H28Z"/>
          <path d="M6 18 26 16 2 39 13 22Z M58 18 38 16 62 39 51 22Z"/>
          <path d="M20 27H29L27 49 30 50 25 57H8L10 53V40H15L20 33Z
                   M44 27H35L37 49 34 50 39 57H56L54 53V40H49L44 33Z"/>
        </svg>
      </span>
      <span v-else>{{ name }}</span>
    </button>
  </div>
  <div class="cards" id="cards" ref="cards">
    <div v-for="o in matches.slice(f.page*pageSize,(f.page+1)*pageSize)" :key="o.id" class="card"
      :class="{on:r.team.includes(o.id)}" role="group" :style="{'--rank':rank[o.rarity]}"
      :aria-label="o.name" :data-rarity="o.rarity" :data-id="o.id" :title="[o.name,'R'+o.rarity,r.classes[o.category],r.training[o.id]?.branch,o.code,o.id].filter(Boolean).join(' · ')" draggable="true" @dragstart="start($event,o.id)" @dragend="end" @click="r.team.includes(o.id) && selectPosition(r.team.indexOf(o.id))"
      @dblclick.prevent="add(o.id)">
      <div class="photo">
        <img v-portrait="o.id" draggable="false" alt="">
        <ClassBadge :category="o.category"/>
        <button class="changeMember" :aria-label="(r.team.includes(o.id)?t('移除 ','Remove '):t('添加 ','Add '))+o.name"
          @click.stop="$event.detail < 2 && toggleMember(o.id)" @dblclick.stop>{{ r.team.includes(o.id)?'−':'+' }}</button>
      </div>
      <span class="operatorName">{{ o.name }}</span>
    </div>
    <button v-if="!matches.length" @click="reset">{{ t("没有匹配项 · 重置筛选","No matches · Reset filters") }}</button>
  </div>
    </template>
  </section>
</template>
<style scoped>
.presetLabel,.missing{color:var(--soft)}
.missing{padding-inline:12px}
#panel-squad #slots{overflow:auto;grid-auto-rows:minmax(108px,1fr)}
#panel-squad #slots .member{padding:0;display:flex}
#panel-squad #slots .vacant{pointer-events:none;opacity:.45}

.fileActions{display:flex}
#import{border-radius:5px 0 0 5px}
#export{border-radius:0 5px 5px 0;margin-left:-1px}
.operationBar svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#clear:enabled:hover{color:var(--mint);border-color:currentColor}
.library{container-type:inline-size;grid-area:operators;padding:0 14px 14px;min-width:0}
.lineup,.library{position:relative}
#closeOperators{justify-self:start}
.library.receiving{border-color:var(--mint)}
.library .searchBar{padding-inline:0;gap:8px;flex-wrap:nowrap}
.head :is(button,input,select){height:34px;font-size:13px;min-width:0}
.head button{padding:0 8px}
.head select{padding-right:25px}
#query{flex:1 1 100px;width:0;min-width:90px;padding-left:9px}
#operatorSort{max-width:138px}
#pages{display:flex;align-items:center;gap:4px;margin-left:auto;white-space:nowrap;font-size:13px;font-variant-numeric:tabular-nums}
.pagePicker{position:relative;display:grid;align-items:center;height:34px}
.pagePicker select{position:absolute;inset:0;width:100%;padding:0;opacity:0;cursor:pointer}
.pagePicker:has(select):hover,.pagePicker:focus-within{color:var(--mint)}
.pagePicker:focus-within{outline:2px solid var(--mint);outline-offset:2px;border-radius:3px}
#pages button{width:27px;padding:0;font-size:18px;line-height:1}
@container (max-width:490px){
  #query{flex-basis:0;min-width:0}
  #operatorSort{max-width:min(138px,calc(100% - 184px))}
}
.quickFilters,#branches{display:grid;grid-template-columns:repeat(15,minmax(27px,1fr));gap:3px;margin-top:6px;overflow-x:auto}
.quickFilters #role,.quickFilters #stars{display:contents}
.chips button,.chips button[aria-pressed=true],.quickFilters .reset{display:grid;place-items:center;min-width:0;height:32px;font-size:12px;padding:0;color:var(--rank,var(--soft));background:#101923}
#role :deep(.classBadge){position:static;background:none;width:24px;height:24px}
.quickFilters .chips button[aria-pressed=true],#branches button[aria-pressed=true]{border-color:var(--rank,var(--mint));outline:2px solid var(--rank,var(--mint));outline-offset:-2px}
.quickFilters .reset{font-size:18px}
#branches button{overflow:hidden}
#branches .rifleFallback{display:block;color:white}
#branches img,#branches .rifleFallback{width:20px;height:20px;object-fit:contain}
#branches img:not(.ready),#branches img.ready+span{display:none}
#branches button:hover{border-color:var(--mint)}
.quickFilters button:hover{border-color:var(--mint)}
#cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));grid-auto-rows:calc((100% + 8px)/var(--rows,1) - 8px);scroll-snap-type:y mandatory;gap:8px;margin-top:8px}
#cards .card{scroll-snap-align:start;min-height:0;border:1px solid #354653;border-radius:5px;display:flex;flex-direction:column;aspect-ratio:auto;min-width:0;background:#202d38;color:inherit;text-align:left}
#cards .card .photo{position:relative;width:100%;flex:1;min-height:0;background:linear-gradient(155deg,color-mix(in srgb,var(--rank) 44%,#263441),#15202c 82%)}
#cards .card .photo>img{display:block;width:100%;height:100%;object-fit:contain;object-position:center}
#cards .operatorName{width:100%;flex:none;min-height:42px;white-space:normal;overflow-wrap:anywhere;font-size:13px;line-height:1.2;padding:5px 6px;border-top:2px solid var(--rank);background:#141e28}
#cards .card:hover,#slots .slot.filled:hover{border-color:var(--rank)}
#cards .card:is(.on,:focus-visible),#slots .slot:is(.editing,.over,:focus-visible){
  border-color:var(--rank,var(--mint));outline:2px solid var(--rank,var(--mint));outline-offset:-2px
}
#slots{grid-template-columns:repeat(6,minmax(0,1fr));padding:12px;gap:6px}
#slots.extended{grid-template-columns:repeat(7,minmax(0,1fr))}
#slots.extended:has(>:nth-child(15)){grid-template-columns:repeat(8,minmax(0,1fr))}
#slots.extended:has(>:nth-child(17)){grid-template-rows:repeat(3,minmax(112px,1fr))}
#slots.extended:has(>:nth-child(25)){grid-template-rows:repeat(4,minmax(108px,1fr))}
@media(max-width:1200px){#panel-squad #slots.extended{grid-template-columns:repeat(auto-fit,minmax(76px,1fr))}}
#slots .slot[data-extra]:not(.filled){border-style:dashed;border-color:var(--mint);color:var(--mint)}
#slots .slot:not(.filled){cursor:pointer}
#slots .slot:not(.filled):is(:hover,[aria-pressed=true]){border-color:var(--mint);color:var(--mint)}
#slots .slot{aspect-ratio:1/2;max-height:clamp(128px,23vh,240px);width:100%;align-items:center;overflow:hidden}
#slots .slot.filled{background:linear-gradient(150deg,#394e5d,#141d26)}
#slots .slot>img{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
@media(hover:hover){#slots .slot:not(:hover):not(:focus-within) .changeMember{opacity:0}}
.lineup :deep(#training select){width:100%;min-width:0}
.lineup :deep(#training label){min-width:0}
#cards .card{justify-content:flex-start;padding:0}
.changeMember,#slots .slot .changeMember{position:absolute;right:3px;display:grid;place-items:center;width:25px;height:25px;padding:0;color:white;font:600 20px/1 sans-serif;background:#07121db5;border:1px solid #ffffff85;border-radius:4px}
.photo .changeMember{bottom:3px}
#slots .slot .changeMember{top:3px}
#slots .slot:is(:hover,:focus-within) .changeMember,.photo .changeMember:is(:hover,:focus-visible){background:#091722e6;border-color:var(--mint)}
#slots .slot:not(.filled)::before{content:"+"}
#slots .slot:not(.filled):is(:hover,:focus-within)::before{visibility:hidden}
.lineup{grid-area:squad}
.lineup,.library,.formation{display:flex;flex-direction:column;min-height:0}
.build{min-width:0;flex:none}
.formation{overflow:auto;flex:1}
.formation #slots{flex:1;grid-template-rows:repeat(2,minmax(108px,1fr));min-height:238px}
.formation #slots .slot{height:100%;max-height:none;aspect-ratio:auto}
.formation #slots .slot>img{object-fit:contain;object-position:center}
.library{flex:1;overflow:auto}
.library>*{flex-shrink:0}
#cards{flex:1 1 auto;min-height:140px;overflow:auto;align-content:start;padding-right:4px;scrollbar-gutter:stable}
@media(min-width:1070px){
  .presetLayout[data-drawer=stage] .formation{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center}
  .presetLayout[data-drawer=stage] .formation #slots{height:100%}
}
.teamBar{margin-inline:-14px}
.teamBar .quickControls{justify-self:end}
.operationBar button:has(svg){display:grid;place-items:center;width:34px;padding:0}


</style>
