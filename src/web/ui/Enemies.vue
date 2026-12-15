<script setup lang="ts">
import type {ObjectDirective} from "vue"
import type {Intel} from "./intel"
import type {Tactics} from "./tactics"
import {roster,t} from "./roster"
const {data,ui}=defineProps<{data:Intel;ui:Tactics}>()
const vEnemy:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) {roster.value.image(el,value,true)}
}
function choose(index:number) {
  ui.filter=ui.filter===index?-1:index
  ui.group="*"
  ui.selected=data.events.findIndex(e=>ui.filter<0 || e.enemy===ui.filter)
  ui.route=true
}
</script>
<template>
  <div id="enemies">
    <div class="table">
      <div class="line labels">
        <button id="all" :class="{on:ui.filter<0}" :aria-pressed="ui.filter<0" @click="choose(-1)">{{ t("全部敌人","All enemies") }}</button>
        <span>{{ t("生命","HP") }}</span><span>{{ t("攻击","ATK") }}</span>
        <span>{{ t("防御","DEF") }}</span><span>{{ t("数量","Qty") }}</span>
      </div>
      <p v-if="!data.enemies.length">{{ t("无敌人数据","No enemy data") }}</p>
      <button v-for="(e,i) in data.enemies" :key="e.id" class="line" :class="{on:i===ui.filter}"
        :aria-pressed="i===ui.filter" @click="choose(i)"
        :title="e.id+' · RES '+e.resist+' · '+t('分支','Branch')+' '+e.branchCount">
        <span class="flex"><img v-enemy="e.id" alt=""><span>{{ e.name || e.id }}
          <small v-if="ui.filter===i" class="enemyMeta">{{ t("法抗","RES") }} {{ e.resist }} · {{ t("移速","Speed") }} {{ e.speed }}</small>
        </span></span>
        <span>{{ e.hp }}</span><span>{{ e.attack }}</span><span>{{ e.defense }}</span>
        <b>{{ e.count }}{{ e.branchCount?" +"+e.branchCount:"" }}</b>
      </button>
    </div>
  </div>
</template>
<style>
.enemyMeta {display:block;color:var(--soft);margin-top:4px}
#enemies .line.on {background-color:#63e6cf0d}
</style>
