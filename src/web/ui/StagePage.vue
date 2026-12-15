<script setup lang="ts">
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
    <div class="stats" v-if="view.details">
      <span>{{ t("波次","Waves") }}<b>{{ view.details.waves }}</b></span>
      <span>{{ t("常规出兵","Main spawns") }}<b>{{ view.details.total }}</b></span>
      <span>{{ t("分支出兵","Branch spawns") }}<b>{{ view.details.branchCount }}</b></span>
    </div>
    <button v-if="view.history" id="stageRecords" @click="view.history">{{ t("本关记录","Stage records") }}</button>
    <BattleControls/>
  </div>
  <template v-if="view.details">
    <div class="layout" :class="{wide:folded}">
      <TacticalMap ref="map" :data="view.details" :ui="ui"/>
      <aside>
        <section class="miniSquad">
          <div class="head">
            <h2>{{ t("编队","Squad") }} <small>{{ roster.team.length }} / 12</small></h2>
            <button id="showSquad" @click="preferences.mode='team'">{{ t("编辑编队","Edit squad") }} ↗</button>
          </div>
          <div class="faces" v-if="roster.team.length">
            <button v-for="id in roster.team" :key="id" :title="nameOf(id)" @click="roster.edit(id);preferences.mode='team'">
              <img v-face="id" alt=""><span>{{ nameOf(id) }}</span>
            </button>
          </div>
          <button class="empty" v-else @click="preferences.mode='team'">＋ {{ t("添加干员","Add operators") }}</button>
        </section>
        <section id="side">
          <button id="showEnemies" class="fold" :aria-expanded="!folded" @click="fold">
            {{ t("敌人情报","Enemies") }} · {{ view.details.enemies.length }}<span>{{ folded?"＋":"−" }}</span>
          </button>
          <Enemies v-show="!folded" :data="view.details" :ui="ui"/>
        </section>
      </aside>
    </div>
    <button class="fold time" :aria-expanded="timeline" @click="toggleTimeline">{{ t("出兵时间轴","Spawn timeline") }}<span>{{ timeline?"−":"＋" }}</span></button>
    <Timeline v-show="timeline" :data="view.details" :ui="ui" @reveal="map?.reveal()"/>
  </template>
  <p v-else role="status">{{ view.details === null ? t("加载中…","Loading…") : t("此关卡详情不可用，请检查本地关卡数据和提供程序。","Stage detail unavailable. Check local data and provider.") }}</p>
</template>
<style scoped>
.stageTitle{flex-wrap:wrap;gap:14px}
.stageTitle .stats{margin-right:auto}
.layout{grid-template-columns:minmax(0,1.75fr) minmax(340px,1fr);align-items:start;gap:16px}
.layout.wide{grid-template-columns:minmax(0,3fr) minmax(265px,1fr)}
aside{display:grid;gap:14px;min-width:0}
.miniSquad .head{justify-content:space-between}
.miniSquad small{color:var(--soft);font-weight:400;margin-left:6px}
.faces{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;padding:0 14px 14px}
.faces button{display:grid;min-width:0;padding:0;background:#202d38;overflow:hidden}
.faces img{width:100%;aspect-ratio:1;object-fit:cover}
.faces span{font-size:11px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;padding:3px}
.empty{margin:0 14px 14px;width:calc(100% - 28px);color:var(--mint)}
.fold{width:100%;display:flex;align-items:center;justify-content:space-between;font-weight:650;padding:14px 16px;border:none;background:#19242e;text-align:left}
.fold span{color:var(--mint)}
.time{margin-top:16px}
#side{min-height:0}
#side :deep(.table){height:auto;max-height:365px}
@media(max-width:940px){.layout,.layout.wide{grid-template-columns:minmax(0,1fr)}.faces{grid-template-columns:repeat(auto-fill,minmax(54px,1fr))}}
</style>
