<script setup lang="ts">
import { computed, ref, reactive, watch, onMounted, onUnmounted, nextTick } from "vue"
import { operationKey as family, latestOperation, searchStages, type StageView } from "./stages"
const { view } = defineProps<{view: StageView}>()
import {t} from "./i18n"
const f = reactive({...view.filters})
const open = ref(false), limit = ref(60)
const input = ref<HTMLInputElement>(), toggle = ref<HTMLButtonElement>(), results = ref<HTMLElement>()
const starred = reactive(new Set(view.starred))
const operations=computed(()=>{
  const seen=new Set<string>()
  return view.catalog.filter(s=>{
    const key=family(s)
    if(seen.has(key))return false
    seen.add(key)
    return true
  })
})
const counts=computed(()=>Object.entries(view.categories).map(([id,name])=>{
  const count=operations.value.filter(s=>s.category===id).length
  return {id,title:name+" ("+count+")",empty:!count}
}))
const areas=computed(()=>{
  const zones=new Map<string,{name:string;count:number}>()
  for(const s of operations.value) {
    if(!s.zone || (f.category && f.category!==s.category))continue
    const row=zones.get(s.zone) ?? {name:f.category ? s.area || s.path : s.path,count:0}
    row.count++
    zones.set(s.zone,row)
  }
  return [...zones]
})
function browse(category:string,zone="") {
  Object.assign(f,{category,zone,keywords:"",variant:"",restriction:"",scope:"",followStage:false})
  if(!category && !zone)return
  const choices=view.catalog.filter(s=>(!category||s.category===category)&&(!zone||s.zone===zone))
  const lastZone=zone||areas.value.at(-1)?.[0]
  const last=latestOperation(choices.filter(s=>s.zone===lastZone))
  if(last)choose(last.id)
}
const variants = computed(() => [...new Set(view.catalog.map(s => s.difficulty))])
const hasRules = computed(() => view.catalog.some(s => s.preset !== undefined))
const rows = computed(()=>searchStages({...view,starred},f))
const quests=computed(()=>{
  const distinct=new Map<string,typeof view.current>()
  for(const s of rows.value) {
    const key=family(s),old=distinct.get(key)
    if(!old || s.id===view.current.id || (old.id!==view.current.id && old.difficulty!==view.current.difficulty && s.difficulty===view.current.difficulty))distinct.set(key,s)
  }
  return Array.from(distinct.values())
})
function operationCode(stage:StageView["current"]) {
  return stage.category==="DUEL" ? stage.code+" "+stage.id.slice(-1).toUpperCase() : stage.code
}
const modes=computed(()=>view.catalog.filter(s=>family(s)===family(view.current)))
watch(f, () => {
  view.change({...f})
  limit.value = 60
  if (results.value) results.value.scrollTop = 0
}, {flush:"sync"})
const selected = computed(()=>rows.value.some(s=>s.id===view.current.id) ? view.current.id : "")
function choose(id:string) {
  if (id) view.select(id)
  open.value=false
}
function shortcut(e:KeyboardEvent) {
  if (!e.isComposing && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
      (e.key==="ArrowUp"||e.key==="ArrowDown") && !(e.target as Element)?.closest("input,select,textarea,[contenteditable]")) {
    const target=view.adjacent[e.key==="ArrowDown"?1:0]
    if(target){e.preventDefault();choose(target.id)}
    return
  }
  if (e.defaultPrevented || e.isComposing || e.altKey) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k") {
    e.preventDefault()
    open.value=true
    nextTick(()=>input.value?.select())
  }
}
onMounted(()=>window.addEventListener("keydown",shortcut))
onUnmounted(()=>window.removeEventListener("keydown",shortcut))
function search(value:string) {
  open.value=true
  if (f.followStage && value.trim()) {
    f.followStage = false
    f.category = f.zone = ""
  }
  f.keywords = value
}
function reset() {
  Object.assign(f,{category:"",zone:"",variant:"",restriction:"",scope:"",keywords:"",followStage:false})
  open.value = false
}
function mark(id:string) {
  if (starred.has(id)) starred.delete(id)
  else starred.add(id)
  view.mark(id)
}
function more() {
  const el = results.value
  if (el && el.scrollTop+el.clientHeight >= el.scrollHeight-40) limit.value += 60
}
function close(e:KeyboardEvent) {
  if (open.value && !e.isComposing) {
    e.preventDefault()
    open.value = false
    toggle.value?.focus()
  }
}
function first(e:KeyboardEvent) {
  if (!e.isComposing && rows.value.length) view.select(rows.value[0].id)
}
</script>
<template>
  <div id="picker" @keydown.esc="close">
    <div id="facets">
      <label>{{ t("分类","Category") }}
        <select id="categories" :value="f.category" :aria-label="t('关卡分类','Stage category')" @change="browse(($event.target as HTMLSelectElement).value)">
          <option value="">{{ t("全部","All") }}</option>
          <option v-for="c in counts" :key="c.id" :value="c.id" :disabled="c.empty">{{ c.title }}</option>
        </select>
      </label>
      <label>{{ t("章节与活动","Chapter / event") }}
        <select id="area" :disabled="!areas.length" v-model="f.zone" :aria-label="t('全部章节与活动','All chapters and events')" @change="($event.target as HTMLSelectElement).value && browse(f.category,($event.target as HTMLSelectElement).value)">
          <option value="">{{ t("全部章节与活动","All chapters and events") }}</option>
          <option v-for="[id,area] in areas" :key="id" :value="id">{{ area.name }} ({{ area.count }})</option>
        </select>
      </label>
      <div class="questNav">{{ t("关卡","Operation") }}
        <span>
          <select id="quest" :title="selected?view.current.name:undefined" :aria-label="t('选择关卡','Select stage')" :value="selected" @change="choose(($event.target as HTMLSelectElement).value)">
            <option v-if="!selected" value="" disabled>{{ t('无匹配','No matches') }}</option>
            <option v-for="s in quests" :key="s.id" :value="s.id">{{ operationCode(s) }} {{ s.name }}{{ !f.zone && s.area?' / '+s.area:'' }}</option>
          </select>
          <button v-for="(s,i) in view.adjacent" :key="i" :disabled="!s" :aria-label="i?t('下一关','Next stage'):t('上一关','Previous stage')"
            :aria-keyshortcuts="i?'Alt+ArrowDown':'Alt+ArrowUp'" :title="s ? [s.area,operationCode(s),s.name,s.difficulty].join(' · ') : ''" @click="s && choose(s.id)">
            <svg aria-hidden="true" viewBox="0 0 20 20"><path :d="i?'M7 4L13 10L7 16':'M13 4L7 10L13 16'"/></svg>
          </button>
        </span>
      </div>
      <label>{{ t("难度","Difficulty") }}
        <select id="difficulty" :disabled="modes.length<2||!selected" :value="view.current.id" @change="choose(($event.target as HTMLSelectElement).value)">
          <option v-for="s in modes" :value="s.id" :key="s.id">{{ s.difficulty }}</option>
        </select>
      </label>
      <div class="stageActions">
        <div class="stageTools">
          <button class="favorite" :aria-pressed="starred.has(view.current.id)" :title="t('收藏当前关卡','Bookmark stage')" @click="mark(view.current.id)">
            <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3H15V17L10 13L5 17Z"/></svg>
          </button>
          <button id="toggleResults" :aria-label="t('搜索关卡','Search stages')" :class="{activeFilter:f.variant||f.restriction||f.scope||open}" ref="toggle" aria-controls="matches" :aria-expanded="open"
            @click="open=!open;if(open)nextTick(()=>input?.focus())" :title="t('搜索关卡','Search stages')+' · Ctrl K'">
            <svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8" cy="8" r="5.5"/><path d="M12 12L17 17"/></svg>
          </button>
          <slot/>
        </div>
        <slot name="battle"/>
      </div>
    </div>
    <div id="matches" v-show="open">
      <div class="filters">
      <input id="search" ref="input" type="search" :value="f.keywords" :aria-label="t('搜索关卡','Search stages')"
        :placeholder="t('关卡编号、名称或 ID','Stage code, name or ID')" aria-keyshortcuts="Control+k Meta+k"
        @input="search(($event.target as HTMLInputElement).value)" @keydown.enter="first">
      <select id="variant" v-model="f.variant" :aria-label="t('全部难度','All difficulties')">
        <option value="">{{ t("全部难度","All difficulties") }}</option>
        <option v-for="v in variants" :key="v">{{ v }}</option>
      </select>
      <select v-if="hasRules" id="restriction" v-model="f.restriction" :aria-label="t('编队限制','Squad rules')">
        <option value="">{{ t("编队限制","Squad rules") }}</option>
        <option value="free">{{ t("自由编队","Custom") }}</option>
        <option value="preset">{{ t("预设编队","Preset") }}</option>
      </select>
      <select id="scope" v-model="f.scope" :aria-label="t('所有关卡','All stages')">
        <option value="">{{ t("所有关卡","All stages") }}</option>
        <option value="star">{{ t("收藏","Starred") }}</option>
        <option value="recent">{{ t("最近选择","Recent") }}</option>
      </select>
      <button id="reset" @click="reset">{{ t("重置","Reset") }}</button>
      </div>
      <div id="hits" role="status">{{ rows.length }} / {{ view.catalog.length }} {{ t("个关卡","stages") }}</div>
      <div v-if="open" id="results" ref="results" @scroll="more">
        <div class="stageChoice" v-for="s in rows.slice(0,limit)" :key="s.id">
          <button class="result" :class="{on:view.current.id===s.id}" :title="s.path+' / '+s.code+' '+s.name+' · '+s.id" @click="view.select(s.id)">
            <b>{{ operationCode(s) }}</b><span>{{ s.name }}<small>{{ s.path }}</small></span>
            <small>{{ s.difficulty }}{{ s.preset ? t(" · 预设"," · Preset") : "" }}</small>
          </button>
          <button :aria-pressed="starred.has(s.id)" :aria-label="t('收藏 ','Bookmark ')+s.code+' '+s.difficulty" @click="mark(s.id)"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3H15V17L10 13L5 17Z"/></svg></button>
        </div>
        <span v-if="!rows.length">{{ t("没有匹配项，请重置筛选。","No matches. Reset filters to search again.") }}</span>
      </div>
    </div>
  </div>
</template>
<style scoped>
#facets {display:grid;grid-template-columns:minmax(115px,1fr) minmax(130px,1.35fr) minmax(226px,2.2fr) minmax(100px,.78fr) auto;align-items:end;gap:8px;padding-top:12px}
#facets label,.questNav{display:grid;min-width:0;gap:6px;font-size:12px;color:var(--soft);font-weight:550}
#facets select,#facets button{width:100%;height:39px;font-size:14px;background:#17212b;border:1px solid #35434e;border-radius:5px;min-width:0}
#facets button{display:flex;align-items:center;justify-content:center;gap:5px}
#facets button:hover,#facets select:hover{border-color:var(--mint)}
.questNav span,.filters{display:flex;gap:5px}
#facets .questNav button{width:36px;flex:none;padding:0}
#facets #quest{color:var(--mint);font-weight:650;flex:1}
.stageActions,.stageTools{display:flex;align-items:center;gap:6px}
#facets .stageTools>button{width:36px;padding:0}
#facets .questNav button:first-of-type{border-radius:5px 0 0 5px}
#facets .questNav button:last-child{margin-left:-6px;border-radius:0 5px 5px 0}
#facets .questNav button:is(:hover,:focus-visible){z-index:1}
#picker svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#picker [aria-pressed=true] svg{fill:currentColor;color:var(--mint)}
#facets .activeFilter{color:var(--mint);border-color:#406f70}
.filters{flex-wrap:wrap;margin-top:12px}
#search{min-width:0;flex:1 1 220px}
@media(max-width:1080px){
  #facets{grid-template-columns:1fr 1.2fr 2fr}
  .stageActions{grid-column:2/-1;justify-content:flex-end}
}
@media(max-width:700px){
  #facets{grid-template-columns:repeat(2,minmax(0,1fr))}
  .questNav{grid-column:1/-1}
  .stageActions{display:contents}
  .stageTools{justify-self:end}
  #facets :deep(#battle){grid-column:1/-1}
}
</style>
