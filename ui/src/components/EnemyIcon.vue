<script setup lang="ts">
import {t} from "../i18n/i18n"
import {image} from "./images"
import type {Enemy} from "../operation/intelligence/intel"
defineProps<{enemy?:Enemy;index:number}>()
const vPortrait={mounted(el:HTMLImageElement,{value}:{value:string}){image(el,value,true)}}
</script>
<template>
  <span class="enemyIcon" role="img" :aria-label="enemy?.name||enemy?.id" :title="enemy?[enemy.name,'HP '+enemy.hp,'ATK '+enemy.attack,'DEF '+enemy.defense,t('法抗','RES')+' '+enemy.resist,t('移速','Speed')+' '+enemy.speed].join(' · '):undefined">
    <span aria-hidden="true">{{ index+1 }}</span>
    <img v-if="enemy?.id" :key="enemy.id" v-portrait="enemy.id" alt="" draggable="false" @error="($event.target as HTMLImageElement).hidden=true">
  </span>
</template>
<style scoped>
.enemyIcon{display:inline-grid;place-items:center;width:28px;height:28px;flex:none;box-sizing:border-box;border:1px solid #ffa47e;border-radius:5px;background:#211e1e;color:white;overflow:hidden;font:11px monospace;vertical-align:middle}
.enemyIcon>*{grid-area:1/1}
.enemyIcon img{width:100%;height:100%;min-height:0;min-width:0;object-fit:cover;background:#211e1e}
.enemyIcon img:not([src]),.enemyIcon img[hidden]{display:none}
.enemyIcon.selected{border:2px solid #ffda81}
</style>
