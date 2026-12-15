<script setup lang="ts">
import SkillBadge from "./SkillBadge.vue"
import TacticalMap from "./TacticalMap.vue"
import Enemies from "./Enemies.vue"
import Timeline from "./Timeline.vue"
import {tactics} from "./tactics"
import BattleControls from "./BattleControls.vue"
import { ref } from "vue"
import {preferences} from "./stores"
import { roster, nameOf } from "./roster"
import StagePicker from "./StagePicker.vue"
import type { StageView } from "./stages"
const {view} = defineProps<{view:StageView}>()
import {t} from "./i18n"
const showTeam=ref(true)
const folded=ref(sessionStorage.intelFold==="1")
const timeline=ref(sessionStorage.timelineFold!=="1")
const ui=tactics(view.selection)
const map=ref<InstanceType<typeof TacticalMap>>()
function fold() {
  folded.value=!folded.value
  sessionStorage.intelFold=folded.value?"1":"0"
}
function toggleTimeline() {
  timeline.value=!timeline.value
  sessionStorage.timelineFold=timeline.value?"0":"1"
}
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
        <section class="miniSquad">
          <div class="head">
            <h2>{{ t("编队","Squad") }} <small>{{ roster.team.length }} / 12</small></h2>
            <button id="showSquad" @click="preferences.mode='team'">{{ t("编辑编队","Edit squad") }} ↗</button>
            <button class="foldTeam" :aria-label="t('编队','Squad')" :aria-expanded="showTeam" @click="showTeam=!showTeam">{{ showTeam?"−":"＋" }}</button>
          </div>
          <template v-if="showTeam">
          <div class="faces" v-if="roster.team.length">
            <button v-for="id in roster.team" :key="id" :title="nameOf(id)" @click="roster.edit(id);preferences.mode='team'">
              <img v-face="id" :alt="nameOf(id)"><SkillBadge :id="id"/>
            </button>
          </div>
          <button class="empty" v-else @click="preferences.mode='team'">＋ {{ t("添加干员","Add operators") }}</button>
        </template>
        </section>
        <section id="side" :class="{expanded:!folded}">
          <button id="showEnemies" class="fold" :aria-expanded="!folded" @click="fold">
            {{ t("敌人情报","Enemies") }} · {{ view.details.enemies.length }}<span>{{ folded?"＋":"−" }}</span>
          </button>
          <Enemies v-show="!folded" :data="view.details" :ui="ui"/>
        </section>
        <section class="timePanel" :class="{expanded:timeline}">
          <button class="fold time" :aria-expanded="timeline" @click="toggleTimeline">
            {{ t("出兵时间轴","Spawn timeline") }}
            <span class="counts">
              <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
              <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
              <span v-if="view.details.branchCount">{{ t("分支出兵","Branch spawns") }} <b>{{ view.details.branchCount }}</b></span>
            </span>
            <span>{{ timeline?"−":"＋" }}</span>
          </button>
          <Timeline v-show="timeline" :data="view.details" :ui="ui" @reveal="map?.reveal()"/>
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
.intelPanel section{border:0;border-radius:0;flex:none}
.intelPanel section+section{border-top:1px solid var(--line)}
.intelPanel .head{gap:8px;padding:8px 14px}
#showSquad{margin-left:auto}
.foldTeam{background:transparent;border:0;color:var(--mint)}
.miniSquad small{color:var(--soft);font-weight:400;margin-left:6px}
.faces{display:grid;grid-template-columns:repeat(auto-fill,minmax(clamp(49px,6.8vh,76px),1fr));gap:6px;padding:0 14px 10px}
.faces button{position:relative;padding:0;min-width:0;background:#202d38;overflow:hidden}
.faces img{display:block;width:100%;aspect-ratio:1;object-fit:cover}
.empty{margin:0 14px 10px;width:calc(100% - 28px);color:var(--mint)}
.fold{width:100%;display:flex;align-items:center;justify-content:space-between;font-weight:650;padding:9px 16px;border:none;background:#19242e;text-align:left;flex:none}
.fold span{color:var(--mint)}
.fold.time{flex-wrap:wrap;gap:6px}
.fold .counts{display:flex;flex-wrap:wrap;gap:12px;margin-left:auto;margin-right:8px}
.fold .counts span{color:var(--soft);font-size:12px;font-weight:400}
.counts b{color:white;margin-left:3px}
#side :deep(.table){height:auto;max-height:310px}
.intelPanel :deep(.line){padding:5px 12px}
.intelPanel :deep(.line .flex span){white-space:normal;overflow-wrap:anywhere}
@media(min-width:961px){
 .layout{height:max(480px,calc(100dvh - 236px));margin-bottom:10px;grid-template-rows:minmax(0,1fr)}
 .layout>section,.intelPanel .expanded,.intelPanel :deep(#timeline){display:flex;flex-direction:column;min-height:0}
 .layout :deep(#field){height:auto;flex:1}
 .layout :deep(.legend){flex-wrap:wrap}
 .intelPanel{overflow:auto}
 .intelPanel #side.expanded{flex:1 0 130px}
 .intelPanel .timePanel.expanded{flex:1.35 0 202px}
 .intelPanel :deep(#enemies),.intelPanel :deep(#timeline){flex:1;min-height:0}
 #side :deep(.table),.intelPanel :deep(#events){max-height:none;height:100%;overflow:auto}
 .intelPanel :deep(#events){flex:1}
 .intelPanel :deep(.labels){position:sticky;top:0;z-index:1;background:var(--card)}
}
@media(min-width:961px) and (max-height:800px){
 .intelPanel .head,.fold{padding-block:5px}
 .intelPanel :deep(.line){padding-block:3px}
 .intelPanel :deep(.line img){width:30px;height:30px}
 .faces{padding-bottom:6px}
}
@media(max-width:960px){.layout{grid-template-columns:minmax(0,1fr)}}
</style>
