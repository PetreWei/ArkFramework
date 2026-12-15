<script setup lang="ts">
import ClassBadge from "./ClassBadge.vue"
import SkillBadge from "./SkillBadge.vue"
import TacticalMap from "./TacticalMap.vue"
import Enemies from "./Enemies.vue"
import Timeline from "./Timeline.vue"
import {tactics} from "./tactics"
import BattleControls from "./BattleControls.vue"
import { computed, ref } from "vue"
import {preferences} from "./stores"
import { roster, nameOf, categories } from "./roster"
import StagePicker from "./StagePicker.vue"
import type { StageView } from "./stages"
const {view} = defineProps<{view:StageView}>()
import {t} from "./i18n"
const panes = ["squad", "enemies", "timeline"] as const
type Pane = typeof panes[number]
const labels = computed(()=>({
  squad:t("编队","Squad"), enemies:t("敌人情报","Enemies"), timeline:t("时间轴","Timeline")
}))
const saved = sessionStorage.stagePane as Pane
const active = ref<Pane>(panes.includes(saved) ? saved : "squad")
function selectPane(pane:Pane) {
  active.value=pane
  sessionStorage.stagePane=pane
}
function navigate(e:KeyboardEvent) {
  const index=panes.indexOf(active.value)
  const next=({Home:0, End:panes.length-1, ArrowLeft:(index+panes.length-1)%panes.length,
    ArrowRight:(index+1)%panes.length} as Record<string,number>)[e.key]
  if(next===undefined)return
  e.preventDefault()
  selectPane(panes[next])
  document.getElementById("tab-"+active.value)?.focus()
}
const ui=tactics(view.selection)
const map=ref<InstanceType<typeof TacticalMap>>()
const vFace={mounted(img:HTMLImageElement,{value}:{value:string}){roster.value.image(img,value,false)}}
</script>
<template>
  <StagePicker :view="view"/>
  <div class="title stageTitle">
    <div>
      <div class="stagePath" v-if="!view.filters.followStage">{{ view.current.path }}</div>
      <h1 class="pick"><b>{{ view.current.code }}</b>{{ view.current.name }}<small>{{ view.current.difficulty }}</small></h1>
    </div>
    <button v-if="view.history" id="stageRecords" @click="view.history">{{ t("本关记录","Stage records") }}</button>
    <BattleControls/>
  </div>
  <template v-if="view.details">
    <div class="layout">
      <TacticalMap ref="map" :data="view.details" :ui="ui"/>
      <aside class="intelPanel">
        <div class="paneTabs" role="tablist" :aria-label="t('关卡','Stage')" @keydown="navigate">
          <button v-for="pane in panes" :key="pane" role="tab" :id="'tab-'+pane"
            :aria-controls="'panel-'+pane" :aria-selected="active===pane"
            :tabindex="active===pane?0:-1" @click="selectPane(pane)">
            {{ labels[pane] }}
            <small v-if="pane==='squad'">{{ roster.team.length }}/12</small>
            <small v-if="pane==='enemies'">{{ view.details.enemies.length }}</small>
          </button>
        </div>
        <section id="panel-squad" v-show="active==='squad'" role="tabpanel" aria-labelledby="tab-squad">
          <div class="squadHead">
            <h2>{{ t("编队","Squad") }}</h2>
            <button id="showSquad" @click="preferences.mode='team'">{{ t("编辑编队","Edit squad") }} ↗</button>
          </div>
          <div class="faces" :class="{full:roster.team.length>6}">
            <button v-for="id in roster.team" :key="id" class="member" :title="nameOf(id)"
              @click="roster.edit(id);preferences.mode='team'">
              <img v-face="id" class="portrait" alt="">
              <ClassBadge :category="categories.get(id) || ''"/>
              <span class="caption"><span>{{ nameOf(id) }}</span><SkillBadge :id="id"/></span>
            </button>
            <button v-if="roster.team.length<12" class="add" @click="preferences.mode='team'">
              <span aria-hidden="true">＋</span>{{ t("添加干员","Add operators") }}
            </button>
          </div>
        </section>
        <section id="panel-enemies" v-show="active==='enemies'" role="tabpanel" aria-labelledby="tab-enemies">
          <Enemies :data="view.details" :ui="ui"/>
        </section>
        <section id="panel-timeline" v-show="active==='timeline'" role="tabpanel" aria-labelledby="tab-timeline">
          <div class="counts">
            <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
            <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
            <span v-if="view.details.branchCount">{{ t("分支出兵","Branch spawns") }} <b>{{ view.details.branchCount }}</b></span>
          </div>
          <Timeline :data="view.details" :ui="ui" @reveal="map?.reveal()"/>
        </section>
      </aside>
    </div>
  </template>
  <p v-else role="status">{{ view.details === null ? t("加载中…","Loading…") : t("此关卡详情不可用，请检查本地关卡数据和提供程序。","Stage detail unavailable. Check local data and provider.") }}</p>
</template>
<style scoped>
.stageTitle{flex-wrap:wrap;gap:10px}
#stageRecords{margin-left:auto}
.layout{grid-template-columns:minmax(0,1.18fr) minmax(435px,1fr);gap:14px}
.intelPanel{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--card);overflow:hidden}
.paneTabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#111a23;border-bottom:1px solid var(--line)}
.paneTabs button{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;padding:14px 4px;border:0;border-radius:0;background:none;color:var(--soft);font-weight:600;white-space:normal}
.paneTabs button:hover{background:#1b2934;color:#fff}
.paneTabs button[aria-selected=true]{color:var(--mint);background:#173034;box-shadow:inset 0 -3px var(--mint)}
.paneTabs button:focus-visible{outline:2px solid var(--mint);outline-offset:-4px}
.paneTabs small{font:12px Consolas,monospace}
.intelPanel section{border:0;border-radius:0;flex:1;min-height:0;display:flex;flex-direction:column}
.squadHead,.counts{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;gap:10px}
.faces{container-type:size;flex:1;min-height:0;display:grid;grid-auto-rows:max-content;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-content:start;overflow:auto;padding:0 16px 16px}
.faces.full{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.faces button{min-width:0;padding:0;overflow:hidden;white-space:normal;background:#22303e;border:1px solid #364754;border-radius:6px}
.faces .member{position:relative;display:flex;flex-direction:column}
.portrait{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain;flex:none;background:linear-gradient(135deg,#344755,#141c26)}
.faces.full .portrait{height:clamp(72px,calc((100cqh - 16px) / 3 - 48px),160px)}
.faces.full .caption{font-size:12px;gap:4px;padding:4px 6px;min-height:40px}
.faces.full .caption :deep(.skillBadge){width:26px}
.caption{width:100%;display:flex;align-items:center;justify-content:space-between;gap:6px;background:#111b25;border-top:2px solid #3a5364;padding:7px 8px;flex:1 0 auto;text-align:left;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.caption :deep(.skillBadge){position:relative;inset:auto;flex:none;width:clamp(30px,2.5vw,42px)}
.faces.full .add{min-height:88px}
.faces .add{display:grid;align-content:center;gap:6px;border:1px dashed #425668;background:#111b24;color:var(--soft);min-height:120px}
.faces .add:only-child{grid-column:1/-1}
.add span{font-size:28px}
.faces button:hover{border-color:var(--mint);color:var(--mint);background:#1a3136}
.counts{flex-wrap:wrap;color:var(--soft);font-size:13px;border-bottom:1px solid var(--line)}
.counts b{color:white;margin-left:4px}
.intelPanel :deep(.line){padding:8px 12px}
.intelPanel :deep(.line .flex span){white-space:normal;overflow-wrap:anywhere}
.intelPanel :deep(#enemies),.intelPanel :deep(#timeline){flex:1;min-height:0}
.intelPanel :deep(.table),.intelPanel :deep(#events){max-height:none;height:100%;overflow:auto}
.intelPanel :deep(#events){flex:1}
.intelPanel :deep(.labels){position:sticky;top:0;z-index:1;background:var(--card)}
@media(min-width:961px){
 .layout{height:max(480px,calc(100dvh - 236px));margin-bottom:10px;grid-template-rows:minmax(0,1fr)}
 .layout>section{display:flex;flex-direction:column;min-height:0}
 .layout :deep(#field){height:auto;flex:1}
 .layout :deep(.legend){flex-wrap:wrap}
}
@media(max-width:960px){
 .layout{grid-template-columns:minmax(0,1fr)}
 .intelPanel{height:clamp(400px,70dvh,680px)}
}
@media(max-width:560px){
 .faces,.faces.full{grid-template-columns:repeat(2,minmax(0,1fr));padding-inline:10px;gap:8px}
 .paneTabs button{flex-wrap:wrap;gap:4px;font-size:13px}
}
</style>
