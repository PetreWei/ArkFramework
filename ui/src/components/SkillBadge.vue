<script setup lang="ts">
import {computed,type ObjectDirective} from "vue"
import {roster,t} from "../operation/squad/roster"
const props=defineProps<{id:string;fixedSkill?:number}>()
const skill=computed(()=>props.fixedSkill ?? roster.value.builds[props.id]?.skill ?? 0)
const selected=computed(()=>roster.value.training[props.id]?.skills[skill.value-1])
const icon=computed(()=>selected.value?.icon)
const vIcon:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) {roster.value.image(el,value,true)}
}
</script>
<template>
  <span v-if="skill" class="skillBadge" role="img" :aria-label="selected?.name || t('技能','Skill')+skill" :title="selected?.name || t('技能','Skill')+skill">
    S{{ skill }}<img v-if="icon" :key="icon" v-icon="icon" alt="" draggable="false">
  </span>
</template>
<style scoped>
.skillBadge{position:absolute;right:3px;bottom:3px;display:grid;place-items:center;width:clamp(22px,32%,34px);aspect-ratio:1;background:#101923;color:white;font:bold 11px monospace;border:1px solid #e6f2ffab;border-radius:4px;overflow:hidden;box-shadow:0 1px 4px #0009}
.skillBadge img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
</style>
