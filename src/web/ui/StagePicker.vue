<script setup lang="ts">
import {computed,ref,reactive,onMounted,onUnmounted,watch,nextTick} from "vue"
import {operationKey,fixedSquad,searchStages,type StageView,type Stage} from "./stages"
import {difficultyKey,roles,t} from "./i18n"
import {seasons} from "./contractSites"
import BattleControls from "./BattleControls.vue"
const {view,expanded,first}=defineProps<{first:boolean;view:StageView;expanded:boolean}>()
const emit=defineEmits<{expand:[boolean]}>()
const browser=ref<HTMLElement>()
const f=reactive({category:view.current.category,zone:view.current.zone||"",keywords:"",bookmarked:false})
const marked=reactive(new Set(view.starred))
const shortModes:Record<string,string>={
  SIDE:"S.S.", CLIMB_TOWER:"S.S.S.", ROGUELIKE:"I.S.", SANDBOX:"R.A.", HOLO:"H.C.M.",
  CRISIS:"C.C.", VECTOR:"V.B.", BOSS_RUSH:"T.N.", COOP:"I.G.", DUEL:"S.C.",
  AUTOCHESS:"S.P.", MUSEUM:"V.M."
}
function code(s:Stage){
  if((s.category==="CAMPAIGN" || s.category==="CRISIS") && s.name && s.name!=="—")return s.name
  return s.category==="DUEL"?s.code+" "+s.id.slice(-1).toUpperCase():s.code
}
function representatives(stages:Stage[]){
  const entries=new Map<string,Stage>()
  for(const s of stages){
    const key=operationKey(s), old=entries.get(key)
    if(!old || s.id===view.current.id || (old.id!==view.current.id && s.difficulty===view.current.difficulty))entries.set(key,s)
  }
  return [...entries.values()]
}
const nameOnly=(s:Stage)=>s.category==="ROGUELIKE" || s.category==="SANDBOX"
const stageLabel=(s:Stage)=>code(s)===s.name ? s.name : [code(s),s.name].filter(Boolean).join(" ")
const stageHelp=computed(()=>t("点击关卡编号切换关卡，按 Alt + ↑ / ↓ 跨章节切换。","Use the stage menu to switch within a chapter. Alt + ↑ / ↓ moves across chapters."))
const terminalHelp=computed(()=>t("选择模式或章节会打开最后一关。按 Ctrl + K 搜索所有关卡。","Choose a mode or chapter to open its last stage. Press Ctrl + K to search all stages."))
const seasonId=ref(view.current.zone)
function zoneRows(stages:Stage[],category:string,zone?:string){
  const rows=stages.filter(s=>(!category || s.category===category) &&
    (!zone || s.zone===zone || s.memberships?.some(m=>m.id===zone)))
  if(category==="CRISIS" && zone){
    const rank=(s:Stage)=>s.memberships?.find(m=>m.id===zone)?.order ?? 99
    rows.sort((a,b)=>rank(a)-rank(b))
  }
  return rows
}
const isAsset=(s:Stage)=>s.kind==="asset"
const assets=ref(isAsset(view.current))
const hasAssets=computed(()=>view.catalog.some(isAsset))
const chapter=computed(()=>representatives(zoneRows(view.catalog.filter(s=>isAsset(s)===isAsset(view.current)),view.current.category,
  view.current.memberships?.some(m=>m.id===seasonId.value) ? seasonId.value : view.current.zone)))
type SquadFilter="custom"|"preset"
const squadFilter=ref<SquadFilter>()
const matchesSquad=(s:Stage)=>!squadFilter.value || fixedSquad(s)===(squadFilter.value==="preset")
const eligible=computed(()=>view.catalog.filter(s=>isAsset(s)===assets.value && matchesSquad(s) && (!f.bookmarked || marked.has(s.id))))
const families=computed(()=>representatives(eligible.value))
const counts=computed(()=>{
  const map=new Map<string,number>()
  for(const s of families.value)map.set(s.category,(map.get(s.category)||0)+1)
  return map
})
const archiveOrder=[...Object.keys(roles).map(role=>"memory_"+role),"memory_","training_camp"]
const areas=computed(()=>{
  const zones=new Map<string,string>()
  for(const s of families.value){
    if(f.category!==s.category)continue
    if(s.memberships)for(const m of s.memberships)zones.set(m.id,m.title)
    else if(s.zone && !zones.has(s.zone))zones.set(s.zone,s.area||s.path)
  }
  const entries=[...zones]
  if(f.category==="CRISIS"){
    const order=seasons.map(s=>s.id)
    entries.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b))
  }
  if(f.category==="ARCHIVES")entries.sort(([a],[b])=>archiveOrder.indexOf(a)-archiveOrder.indexOf(b))
  return entries
})
const visited=ref(expanded),limit=ref(80)
const difficulty=ref<ReturnType<typeof difficultyKey>>()
const scope=computed(()=>{
  if(f.keywords.trim())return searchStages(eligible.value,f.keywords)
  return zoneRows(eligible.value,f.category,f.zone)
})
const difficulties=computed(()=>{
  if(!f.zone || f.keywords.trim())return []
  const labels=new Map(scope.value.map(s=>[difficultyKey(s),s.difficulty]))
  if(f.category==="ROGUELIKE" && labels.has("normal"))labels.set("normal",t("普通","Normal"))
  const keys=(["normal","emergencySupply","challenge","adverse","hazard","sixStar","extreme","orientation","spectacular","ultimate","beginner","advanced","expert","training"] as const).filter(k=>labels.has(k))
  return keys.length>1 ? keys.map(key=>({key,label:labels.get(key)})) : []
})
const rows=computed(()=>difficulty.value ? scope.value.filter(s=>difficultyKey(s)===difficulty.value) : scope.value)
function filterDifficulty(key:ReturnType<typeof difficultyKey>){
  difficulty.value=difficulty.value===key ? undefined : key
  resetList()
}
watch(difficulties,choices=>{
  if(difficulty.value && !choices.some(c=>c.key===difficulty.value))difficulty.value=undefined
})
const hint=computed(()=>{
  const count=new Set(rows.value.map(operationKey)).size
  return t("搜索 {n} 个关卡",count===1?"Search {n} stage":"Search {n} stages").replace("{n}",String(count))
})
const visible=computed(()=>rows.value.slice(0,limit.value))
const results=ref<HTMLElement>()
function resetList(){
  limit.value=80
  if(results.value)results.value.scrollTop=0
}
async function reveal(){
  const index=rows.value.findIndex(s=>s.id===view.current.id)
  limit.value=Math.max(80,index+1)
  await nextTick()
  for(const button of Array.from(browser.value?.querySelectorAll<HTMLElement>('[aria-current=true]')??[])){
    const list=button.closest<HTMLElement>("#categories,#areas,#matches")
    if(!list)continue
    const bounds=list.getBoundingClientRect(), rect=button.getBoundingClientRect()
    if(rect.top<bounds.top || rect.bottom>bounds.bottom)list.scrollTop+=rect.top-bounds.top-8
  }
}
function toggleAssets(){
  assets.value=!assets.value
  difficulty.value=undefined
  squadFilter.value=undefined
  f.bookmarked=false
  f.keywords=""
  const current=view.current
  if(assets.value===isAsset(current))follow(current)
  else {
    f.category=counts.value.get(current.category)?current.category:eligible.value[0]?.category||""
    f.zone=areas.value.find(([zone])=>zone===current.zone)?.[0]||areas.value[0]?.[0]||""
  }
  resetList()
}
function follow(s:Stage,include=true){
  assets.value=isAsset(s)
  if(f.category!==s.category || f.zone!==s.zone || difficulty.value!==difficultyKey(s))difficulty.value=undefined
  f.category=s.category
  if(!s.memberships?.some(m=>m.id===f.zone))f.zone=s.zone||""
  seasonId.value=f.zone
  f.keywords=""
  if(include){
    if(!matchesSquad(s))squadFilter.value=undefined
    if(!marked.has(s.id))f.bookmarked=false
  }
  if(expanded)reveal()
}
function choose(id:string){
  if(id===view.current.id)follow(view.current)
  else if(id)view.select(id)
}
function browse(category:string,zone=""){
  difficulty.value=undefined
  f.keywords=""
  f.category=category
  f.zone=zone || areas.value.filter(([id])=>id!=="crisis_extra").at(-1)?.[0] || areas.value.at(-1)?.[0] || ""
  resetList()
  const last=category==="CRISIS" ? rows.value[0] : rows.value.at(-1)
  if(last){
    const key=operationKey(last)
    const family=rows.value.filter(s=>operationKey(s)===key)
    choose((family.find(s=>s.difficulty===t("普通","Normal") || (s.category==="CLIMB_TOWER" && difficultyKey(s)==="normal")) ?? family[0]).id)
  }
}
function toggleSquad(filter:SquadFilter){
  squadFilter.value=squadFilter.value===filter ? undefined : filter
  difficulty.value=undefined
  resetList()
  if(!f.keywords && !rows.value.length && f.category && counts.value.get(f.category))browse(f.category)
}
function bookmarks(){
  difficulty.value=undefined
  f.bookmarked=!f.bookmarked
  if(f.bookmarked){
    f.category=f.zone=""
    resetList()
  }else if(!f.keywords)follow(view.current,false)
}
function mark(id:string){
  if(marked.has(id))marked.delete(id)
  else marked.add(id)
  view.mark(id)
}
watch(()=>expanded,value=>{
  if(value){
    visited.value=true
    if(!f.keywords)reveal()
  }
})
watch(()=>view.current.id,()=>follow(view.current))
function shortcut(e:KeyboardEvent){
  if(e.isComposing || document.querySelector("dialog[open]"))return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();emit("expand",true)}
  if(e.altKey && ["ArrowDown","ArrowUp"].includes(e.key) && !(e.target as Element)?.closest("input,select,textarea")){
    const target=view.adjacent[Number(e.key==="ArrowDown")]
    if(target){e.preventDefault();choose(target.id)}
  }
}
onMounted(()=>window.addEventListener("keydown",shortcut))
onUnmounted(()=>window.removeEventListener("keydown",shortcut))
</script>
<template>
  <section ref="browser" id="stageCatalog" v-show="expanded" aria-labelledby="browseTitle">
    <template v-if="visited">
      <div class="head operationBar">
        <button v-if="hasAssets" id="mapAssets" :aria-pressed="assets" @click="toggleAssets">{{ t("地图素材","Map assets") }}</button>
        <h2 id="browseTitle">{{ t("终端","Terminal") }}<sup tabindex="0" :aria-label="terminalHelp">ⓘ</sup></h2>
        <button id="closeTerminal" @click="emit('expand',false)">{{ t("关闭","Close") }} ›</button>
      </div>
      <div class="helpText" role="tooltip">{{ terminalHelp }}</div>
      <div class="filters">
        <input id="search" type="search" v-model="f.keywords" :aria-label="t('搜索关卡','Search stages')"
          :placeholder="hint" :title="hint" @input="difficulty=undefined;resetList()" @keydown.enter="!$event.isComposing && rows[0] && choose(rows[0].id)">
        <button id="custom" :aria-pressed="squadFilter==='custom'" @click="toggleSquad('custom')">{{ t("自由编队","Custom") }}</button>
        <button id="preset" :aria-pressed="squadFilter==='preset'" @click="toggleSquad('preset')">{{ t("预设编队","Preset") }}</button>
        <button id="bookmarked" :aria-pressed="f.bookmarked" @click="bookmarks">{{ t("已收藏","Bookmarked") }}</button>
      </div>
      <div class="browser">
        <div id="categories">
          <button v-for="(name,id) in view.categories" :data-category="id" :title="name" :key="id" :disabled="!counts.get(id)" :aria-current="!f.keywords && f.category===id" @click="browse(id)">{{ (view.english && shortModes[id]) || name }} <small>({{ counts.get(id)||0 }})</small></button>
        </div>
        <div id="areas" v-if="areas.length && !f.keywords">
          <button v-for="[id,area] in areas" :data-zone="id" :key="id" :aria-current="!f.keywords && f.zone===id" @click="browse(f.category,id)">{{ area }}</button>
        </div>
        <div class="stageColumn">
          <div v-if="difficulties.length" class="difficultyBar">
            <button v-for="choice in difficulties" :key="choice.key" :data-difficulty="choice.key"
              :aria-pressed="difficulty===choice.key" @click="filterDifficulty(choice.key)">{{ choice.label }}</button>
          </div>
          <div id="matches" ref="results" @scroll="results && results.scrollTop+results.clientHeight>=results.scrollHeight-60 && (limit+=80)">
            <div class="result" v-for="s in visible" :key="s.id">
              <button :data-stage="s.id" :title="s.name" :aria-label="stageLabel(s)+' '+s.difficulty" :aria-current="s.id===view.current.id" @click="choose(s.id)">
                <b>{{ nameOnly(s) && s.name && s.name!=='—' ? s.name : code(s) }}</b>
                <small v-if="difficultyKey(s)!=='normal' || s.category==='BOSS_RUSH' || (s.category==='ROGUELIKE' && s.difficulty!==t('普通','Normal'))">{{ s.difficulty }}</small>
                <span class="stagePath" v-if="!f.zone || f.keywords">{{ nameOnly(s) || code(s)===s.name ? "" : s.name }} <small>{{ s.path }}</small></span>
              </button>
              <button :aria-pressed="marked.has(s.id)" :aria-label="t('收藏当前关卡','Bookmark stage')+' '+stageLabel(s)" @click="mark(s.id)">
                <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" :fill="marked.has(s.id)?'currentColor':'none'"><path d="M5 3H15V17L10 13L5 17Z"/></svg>
              </button>
            </div>
            <p v-if="!rows.length" role="status">{{ t("没有匹配的关卡","No matching stages") }}</p>
            <button v-if="limit<rows.length" @click="limit+=80">＋ {{ rows.length-limit }}</button>
          </div>
        </div>
      </div>
    </template>
  </section>
  <section class="stage">
  <div class="head operationBar">
    <div class="quickControls">
      <button id="selectStage" aria-controls="stageCatalog" :aria-expanded="expanded" :title="t('选择关卡','Select stage')+' · Ctrl K'" @click="emit('expand',!first)">
        <span aria-hidden="true">‹</span> {{ t("选择","Select") }}
      </button>
      <label class="quickStage" :title="stageLabel(view.current)">
        <span :class="{campaign:['CAMPAIGN','CRISIS'].includes(view.current.category)}">{{ code(view.current) }} ▾</span>
        <select id="quest" :aria-label="t('关卡','Stage')" :value="view.current.id" @change="choose(($event.target as HTMLSelectElement).value)">
          <option v-for="s in chapter" :key="s.id" :value="s.id">{{ stageLabel(s) }}</option>
        </select>
      </label>
    </div>
    <h2>{{ t("关卡","Stage") }}<sup tabindex="0" :aria-label="stageHelp">ⓘ</sup></h2>
    <BattleControls/>
  </div>
  <div class="helpText" role="tooltip">{{ stageHelp }}</div>
  <slot/>
  </section>
</template>
<style scoped>
.stage,#stageCatalog{position:relative;display:flex;flex-direction:column;min-height:0;min-width:0}
.stage{grid-area:stage}
#stageCatalog{grid-area:catalog}
.quickStage{position:relative;display:flex;align-items:center;gap:6px;padding:0 10px;min-height:34px;background:#202a35;border:1px solid #354653;border-radius:5px;color:var(--mint);font-weight:600}
.quickStage .campaign{white-space:normal;overflow-wrap:anywhere;max-width:clamp(75px,9vw,180px);font-size:13px;line-height:1.1}
.quickStage:focus-within,.quickStage:hover{border-color:var(--mint)}
#quest{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
#mapAssets{grid-column:1;justify-self:start}
#mapAssets[aria-pressed=true]{color:var(--mint);border-color:currentColor}
#closeTerminal{grid-column:3;justify-self:end}
#search{flex:1;min-width:80px;padding-inline:8px}
.filters{display:flex;align-items:center;gap:8px;padding:10px 14px;overflow:auto;flex:none}
.filters>*{font-size:13px;height:34px}
.filters button{padding:0 9px;white-space:nowrap}
.filters button[aria-pressed=true]{background:#193238;color:var(--mint);border-color:var(--mint)}
#stageCatalog{container-type:inline-size}
@container (max-width:475px){
  .filters{padding-inline:6px;gap:4px}
  .filters button{font-size:12px;padding-inline:4px}
}
#matches p{padding:8px;color:var(--soft)}
.browser{display:flex;min-height:0;flex:1;border-top:1px solid var(--line)}
.browser>div{overflow:auto;width:28%;padding:6px;border-right:1px solid var(--line)}
#areas{width:36%}
.browser>.stageColumn{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden;padding:0;background:var(--bg)}
#matches{flex:1;overflow:auto;padding:6px}
.difficultyBar{display:flex;flex-wrap:wrap;gap:4px;padding:6px;border-bottom:1px solid var(--line)}
.browser .difficultyBar button{flex:1;width:auto;white-space:nowrap;text-align:center;padding:6px 5px;font-size:13px;border:1px solid var(--line);border-radius:4px}
.browser .difficultyBar:has([data-difficulty=training]) button,
.browser .difficultyBar:has([data-difficulty=ultimate]) button{flex-basis:45%}
.browser .difficultyBar:has([data-difficulty=emergencySupply]) button{flex-basis:45%;white-space:normal;overflow-wrap:normal}
.browser .difficultyBar button[aria-pressed=true]{color:var(--mint);border-color:var(--mint);background:#193238}
.browser button{background:none;display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;border:0;padding:10px 12px}
.browser button:hover{background:#253340}
.browser button[aria-current=true]{background:#193238;color:var(--mint);box-shadow:inset 3px 0 var(--mint)}
.result{display:flex;border-bottom:1px solid var(--line)}
.result button+button{width:38px;flex:none}
.result b{color:var(--mint)}
.stagePath{display:block;margin-top:3px}
.result button:first-child{min-width:0;padding-inline:8px}
.result small{margin-left:6px}
@media(max-width:960px){.quickStage{padding-inline:5px;font-size:13px}}
@media(max-width:670px){.browser{flex-direction:column}.browser>div,#areas{width:100%;height:22%}.browser>.stageColumn{width:100%}.head{flex-wrap:nowrap}}
</style>
