<script setup lang="ts">
import BattleControls from "./BattleControls.vue"
import { ref } from "vue"
import Roster from "./Roster.vue"
import { roster } from "./roster"
import StagePicker from "./StagePicker.vue"
import type { StageView } from "./stages"
const {view} = defineProps<{view:StageView}>()
const t = (zh:string,en:string) => view.english ? en : zh
const squad = ref(view.squad)
const step = (i:number) => i ? t("下一关","Next stage") : t("上一关","Previous stage")
const legend = [
  ["#ff7565",t("入口","Entry")], ["#61adff",t("目标点","Goal")],
  ["#8899aa",t("高台","High ground")], ["#ffd071",t("检查点连线","Checkpoints")],
]
function panel(value:boolean) {
  squad.value = value
  view.panel(value)
}
</script>
<template>
  <StagePicker :view="view"/>
  <div class="title stageTitle">
    <div class="stepper">
      <button v-for="(s,i) in view.adjacent" :key="i" :disabled="!s" :aria-label="step(i)"
        :title="s ? step(i)+' · '+s.code+' '+s.name : step(i)" @click="s && view.select(s.id)">{{ i ? "›" : "‹" }}</button>
    </div>
    <div>
      <div class="stagePath">{{ view.current.path }}</div>
      <h1 class="pick"><b>{{ view.current.code }}</b>{{ view.current.name }}<small>{{ view.current.difficulty }}</small></h1>
    </div>
    <div class="stats" v-if="view.details">
      <span>{{ t("波次","Waves") }}<b>{{ view.details.waves }}</b></span>
      <span>{{ t("主线声明","Main spawns") }}<b>{{ view.details.total }}</b></span>
      <span>{{ t("分支声明","Branch spawns") }}<b>{{ view.details.branchCount }}</b></span>
    </div>
    <BattleControls/>
  </div>
  <template v-if="view.details">
    <div class="layout">
      <section>
        <div class="head">
          <h2>{{ t("战术地图","Tactical map") }}</h2>
          <div class="controls">
            <button id="coords"></button><button id="route"></button>
            <button id="minus" :aria-label="t('缩小','Zoom out')">−</button>
            <button id="fit" :title="t('重置缩放','Reset zoom')"></button>
            <button id="plus" :aria-label="t('放大','Zoom in')">+</button>
          </div>
        </div>
        <div id="field"></div>
        <div class="legend">
          <span v-for="[color,name] in legend" :key="color"><i :style="{background:color}"></i>{{ name }}</span>
          <span id="coord"></span>
        </div>
      </section>
      <section id="side">
        <div id="switches">
          <button id="showEnemies" :aria-pressed="!squad" @click="panel(false)">{{ t("敌人情报","Enemies") }} · {{ view.details.enemies.length }}</button>
          <button id="showSquad" :aria-pressed="squad" @click="panel(true)">{{ t("编队","Squad") }} <span id="badge">{{ roster.team.length }}/12</span></button>
        </div>
        <div id="enemies" :hidden="squad"></div><div id="dock" v-if="squad"><Roster dock /></div>
      </section>
    </div>
    <section id="timeline"></section>
  </template>
  <p v-else role="status">{{ view.details === null ? t("加载中…","Loading…") : t("此关卡详情不可用，请检查本地关卡数据和提供程序。","Stage detail unavailable. Check local data and provider.") }}</p>
</template>
