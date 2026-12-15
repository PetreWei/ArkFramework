<script setup lang="ts">
import { computed, ref, reactive, watch } from "vue"
import { searchStages, type StageView } from "./stages"
const { view } = defineProps<{view: StageView}>()
const t = (zh:string,en:string) => view.english ? en : zh
const f = reactive({...view.filters})
const open = ref(false), limit = ref(60)
const input = ref<HTMLInputElement>(), toggle = ref<HTMLButtonElement>(), results = ref<HTMLElement>()
const starred = reactive(new Set(view.starred))
const counts = computed(() => {
  const map = new Map<string,number>()
  for (const s of view.catalog) map.set(s.category,(map.get(s.category) ?? 0)+1)
  return [...new Set([...Object.keys(view.categories),...map.keys()])].filter(k => k && map.has(k))
    .map(k => ({id:k, title:(view.categories[k] || k)+" · "+map.get(k)}))
})
const areas = computed(() => {
  const zones = new Map<string,string>()
  for (const s of view.catalog)
    if (s.zone && (!f.category || f.category === s.category))
      zones.set(s.zone, f.category ? s.area || s.path : s.path)
  return [...zones].sort(([a],[b]) => a.localeCompare(b,"en",{numeric:true}))
})
const variants = computed(() => [...new Set(view.catalog.map(s => s.difficulty))])
const hasRules = computed(() => view.catalog.some(s => s.preset !== undefined))
const rows = computed(() => searchStages({...view,starred}, f))
watch(f, () => {
  view.change({...f})
  open.value = true
  limit.value = 60
  if (results.value) results.value.scrollTop = 0
}, {flush:"sync"})
function search(value:string) {
  if (f.followStage && value.trim()) {
    f.followStage = false
    f.category = f.zone = ""
  }
  f.keywords = value
}
function reset() {
  Object.assign(f,{category:"",zone:"",variant:"",restriction:"",scope:"",keywords:"",followStage:false})
  open.value = true
  input.value?.focus()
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
      <select id="categories" v-model="f.category" :aria-label="t('关卡分类','Stage category')" @change="f.zone='';f.followStage=false">
        <option value="">{{ t("全部","All") }} · {{ view.catalog.length }}</option>
        <option v-for="c in counts" :key="c.id" :value="c.id">{{ c.title }}</option>
      </select>
      <select v-if="areas.length" id="area" v-model="f.zone" :aria-label="t('全部章节与活动','All chapters and events')" @change="f.followStage=false">
        <option value="">{{ t("全部章节与活动","All chapters and events") }}</option>
        <option v-for="[id,name] in areas" :key="id" :value="id">{{ name }}</option>
      </select>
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
      <input id="search" ref="input" type="search" :value="f.keywords" :aria-label="t('搜索关卡','Search stages')"
        :placeholder="t('编号、名称、章节、活动或 ID','Code, name, chapter, event or ID')"
        @focus="open=true" @input="search(($event.target as HTMLInputElement).value)" @keydown.enter="first">
      <button id="reset" @click="reset">{{ t("重置","Reset") }}</button>
      <button id="toggleResults" ref="toggle" aria-controls="matches" :aria-expanded="open" @click="open=!open">
        {{ open ? t("收起 ▴","Hide ▴") : t("关卡 ▾","Stages ▾") }}
      </button>
    </div>
    <div id="matches" v-if="open">
      <div id="hits" role="status">{{ rows.length }} / {{ view.catalog.length }} {{ t("个关卡","stages") }}</div>
      <div id="results" ref="results" @scroll="more">
        <div class="stageChoice" v-for="s in rows.slice(0,limit)" :key="s.id">
          <button class="result" :class="{on:view.current.id===s.id}" :title="s.path+' / '+s.code+' '+s.name+' · '+s.id" @click="view.select(s.id)">
            <b>{{ s.code }}</b><span>{{ s.name }}<small>{{ s.path }}</small></span>
            <small>{{ s.difficulty }}{{ s.preset ? t(" · 预设"," · Preset") : "" }}</small>
          </button>
          <button :aria-pressed="starred.has(s.id)" :aria-label="t('收藏 ','Star ')+s.code+' '+s.difficulty" @click="mark(s.id)">{{ starred.has(s.id) ? "★" : "☆" }}</button>
        </div>
        <span v-if="!rows.length">{{ t("没有匹配项，请重置筛选。","No matches. Reset filters to search again.") }}</span>
      </div>
    </div>
  </div>
</template>
