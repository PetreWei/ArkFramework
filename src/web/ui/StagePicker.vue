<script setup lang="ts">
import {computed,ref,reactive,onMounted,onUnmounted,watch,nextTick} from "vue"
import {operationKey,searchStages,type StageView,type Stage} from "./stages"
import {t} from "./i18n"
import BattleControls from "./BattleControls.vue"
const {view,expanded}=defineProps<{view:StageView;expanded:boolean}>()
const emit=defineEmits<{expand:[boolean]}>()
const browser=ref<HTMLElement>(), input=ref<HTMLInputElement>()
const f=reactive({...view.filters,category:view.current.category,zone:view.current.zone||"",scope:"",keywords:"",restriction:"",variant:""})
const marked=reactive(new Set(view.starred))
const code=(s:Stage)=>s.category==="DUEL"?s.code+" "+s.id.slice(-1).toUpperCase():s.code
const families=computed(()=>{
  const entries=new Map<string,Stage>()
  for(const s of view.catalog){
    const key=operationKey(s), old=entries.get(key)
    if(!old || s.id===view.current.id || (old.id!==view.current.id && s.difficulty===view.current.difficulty))entries.set(key,s)
  }
  return [...entries.values()]
})
const chapter=computed(()=>families.value.filter(s=>s.category===view.current.category && s.zone===view.current.zone))
const counts=computed(()=>{
  const map=new Map<string,number>()
  for(const s of families.value)map.set(s.category,(map.get(s.category)||0)+1)
  return map
})
const areas=computed(()=>{
  const zones=new Map<string,{name:string;count:number}>()
  for(const s of families.value){
    if(f.category!==s.category || !s.zone)continue
    const zone=zones.get(s.zone)??{name:s.area||s.path,count:0}
    zone.count++
    zones.set(s.zone,zone)
  }
  return [...zones]
})
const variants=computed(()=>[...new Set(view.catalog.map(s=>s.difficulty))])
const visited=ref(false),limit=ref(80)
const rows=computed(()=>searchStages({...view,starred:marked},f))
const visible=computed(()=>rows.value.slice(0,limit.value))
const results=ref<HTMLElement>()
function resetList(){
  limit.value=80
  if(results.value)results.value.scrollTop=0
}
function browse(category:string,zone=""){
  Object.assign(f,{category,zone,scope:"",keywords:"",variant:"",restriction:""})
  if(category && !zone)f.zone=areas.value[0]?.[0]||""
  resetList()
}
function globalSearch(){
  f.category=f.zone=""
  resetList()
}
function mark(id:string){
  if(marked.has(id))marked.delete(id)
  else marked.add(id)
  view.mark(id)
}
function choose(id:string){
  if(id && id!==view.current.id)view.select(id)
}
watch(()=>expanded,async value=>{
  if(!value || visited.value)return
  visited.value=true
  browse(view.current.category,view.current.zone)
  limit.value=Math.max(80,rows.value.findIndex(s=>s.id===view.current.id)+1)
  await nextTick()
  browser.value?.querySelectorAll('[aria-current=true]').forEach(el=>el.scrollIntoView({block:"nearest"}))
})
watch(()=>view.current.id,()=>{
  if(!expanded && !f.keywords && !f.scope)browse(view.current.category,view.current.zone)
})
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
        <h2 id="browseTitle">{{ t("选择关卡","Select stage") }}</h2>
        <input id="search" ref="input" type="search" v-model="f.keywords" :aria-label="t('搜索关卡','Search stages')"
          :placeholder="t('关卡编号、名称或 ID','Stage code, name or ID')" @input="globalSearch" @keydown.enter="!$event.isComposing && rows[0] && choose(rows[0].id)">
      </div>
      <div class="filters">
        <select id="variant" v-model="f.variant" :aria-label="t('难度','Difficulty')" @change="resetList">
          <option value="">{{ t("全部难度","All difficulties") }}</option>
          <option v-for="v in variants" :key="v">{{ v }}</option>
        </select>
        <select id="restriction" v-model="f.restriction" :aria-label="t('编队限制','Squad rules')" @change="resetList">
          <option value="">{{ t("编队限制","Squad rules") }}</option>
          <option value="free">{{ t("自由编队","Custom") }}</option>
          <option value="preset">{{ t("预设编队","Preset") }}</option>
        </select>
        <select id="scope" v-model="f.scope" :aria-label="t('所有关卡','All stages')" @change="globalSearch">
          <option value="">{{ t("所有关卡","All stages") }}</option>
          <option value="star">{{ t("收藏","Starred") }}</option>
          <option value="recent">{{ t("最近选择","Recent") }}</option>
        </select>
        <button id="reset" @click="browse(view.current.category,view.current.zone)">{{ t("重置","Reset") }}</button>
      </div>
      <div class="browser">
        <div id="categories">
          <button v-for="(name,id) in view.categories" :data-category="id" :key="id" :disabled="!counts.get(id)" :aria-current="f.category===id" @click="browse(id)">{{ name }} <small>({{ counts.get(id)||0 }})</small></button>
        </div>
        <div id="areas" v-if="areas.length">
          <button v-for="[id,area] in areas" :data-zone="id" :key="id" :aria-current="f.zone===id" @click="browse(f.category,id)">{{ area.name }} <small>({{ area.count }})</small></button>
        </div>
        <div id="matches" ref="results" @scroll="results && results.scrollTop+results.clientHeight>=results.scrollHeight-60 && (limit+=80)">
          <div class="result" v-for="s in visible" :key="s.id">
            <button :data-stage="s.id" :aria-current="s.id===view.current.id" @click="choose(s.id)">
              <b>{{ code(s) }}</b> {{ s.name }} <small>{{ s.difficulty }}</small>
              <small v-if="!f.zone">{{ s.path }}</small>
            </button>
            <button :aria-pressed="marked.has(s.id)" :aria-label="t('收藏当前关卡','Bookmark stage')+' '+code(s)" @click="mark(s.id)">
              <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" :fill="marked.has(s.id)?'currentColor':'none'"><path d="M5 3H15V17L10 13L5 17Z"/></svg>
            </button>
          </div>
          <button v-if="!rows.length" @click="browse(view.current.category,view.current.zone)">{{ t("没有匹配项 · 重置筛选","No matches · Reset filters") }}</button>
          <button v-if="limit<rows.length" @click="limit+=80">＋ {{ rows.length-limit }}</button>
        </div>
      </div>
    </template>
  </section>
  <section class="stage">
  <div class="head operationBar">
    <div class="quickControls">
      <button id="selectStage" aria-controls="stageCatalog" :aria-expanded="expanded" :title="t('选择关卡','Select stage')+' · Ctrl K'" @click="emit('expand',!expanded)">
        <span aria-hidden="true">{{ expanded?'›':'‹' }}</span> {{ expanded?t("关闭","Close"):t("选择","Select") }}
      </button>
      <label class="quickStage" :title="view.current.difficulty">
        {{ code(view.current) }}<small v-if="view.current.difficulty!==t('普通','Normal')">{{ view.current.difficulty }}</small> ▾
        <select id="quest" :aria-label="t('关卡','Stage')" :value="view.current.id" @change="choose(($event.target as HTMLSelectElement).value)">
          <option v-for="s in chapter" :key="s.id" :value="s.id">{{ code(s) }} {{ s.name }}</option>
        </select>
      </label>
    </div>
    <h2>{{ t("关卡","Stage") }}</h2>
    <BattleControls/>
  </div>
  <slot/>
  </section>
</template>
<style scoped>
.stage,#stageCatalog{display:flex;flex-direction:column;min-height:0;min-width:0}
.stage{grid-area:stage}
#stageCatalog{grid-area:catalog}
.quickStage{position:relative;display:flex;align-items:center;gap:6px;padding:0 10px;min-height:34px;background:#202a35;border:1px solid #354653;border-radius:5px;color:var(--mint);font-weight:600}
.quickStage:focus-within,.quickStage:hover{border-color:var(--mint)}
#quest{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
#search{grid-area:1/1;width:100%;min-width:0;height:34px;font-size:13px;padding-inline:8px}
.filters{display:flex;gap:8px;padding:10px 14px;overflow:auto;flex:none}
.filters select{min-width:100px}
.browser{display:flex;min-height:0;flex:1;border-top:1px solid var(--line)}
.browser>div{overflow:auto;width:24%;padding:6px;border-right:1px solid var(--line)}
#areas{width:30%}
#matches{flex:1;background:var(--bg)}
.browser button{background:none;display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;border:0;padding:10px 12px}
.browser button:hover{background:#253340}
.browser button[aria-current=true]{background:#193238;color:var(--mint);box-shadow:inset 3px 0 var(--mint)}
.result{display:flex;border-bottom:1px solid var(--line)}
.result button+button{width:38px;flex:none}
.result b{display:inline-block;min-width:75px;color:var(--mint)}
.result small{margin-left:8px}
@media(max-width:960px){.quickStage{padding-inline:5px;font-size:13px}}
@media(max-width:670px){.browser{flex-direction:column}.browser>div,#areas{width:100%;height:22%}.head{flex-wrap:nowrap}}
</style>
