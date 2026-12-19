<script setup lang="ts">
import {computed,type ObjectDirective} from "vue"
import {roster,type Member} from "../operation/squad/roster"
const props=defineProps<{id:string;fixed?:Member}>()
const member=computed(()=>props.fixed ?? roster.value.builds[props.id])
const mod=computed(()=>roster.value.training[props.id]?.modules.find(x=>x.id===member.value?.module))
const symbol=computed(()=>mod.value?.code.split("-").pop()?.slice(-1))
const key=computed(()=>mod.value?.code.toLowerCase())
const vModuleIcon:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) { roster.value.image(el,"module_"+value,true) }
}
</script>
<template>
  <span v-if="mod && key" class="moduleBadge" role="img" :data-type="symbol"
    :title="mod.code+' · '+mod.name+' · Lv.'+member.moduleLevel" :aria-label="mod.code+' '+mod.name">
    <img :key="key" v-module-icon="key" draggable="false" alt="" @load="($event.target as HTMLImageElement).classList.add('ready')">
    <svg viewBox="0 0 32 32" aria-hidden="true">
    <path d="M16 2 29 9v14l-13 7L3 23V9Z" fill="#10212e" stroke="currentColor" stroke-width="2"/>
    <text x="16" y="19" text-anchor="middle" fill="currentColor" font-size="16" font-weight="bold">{{ symbol }}</text>
    <circle v-for="n in member.moduleLevel" :key="n" :cx="16+(n-(member.moduleLevel+1)/2)*4" cy="23" r="1.4" fill="currentColor"/>
    </svg>
  </span>
</template>
<style scoped>
.moduleBadge{display:grid;place-items:center;aspect-ratio:1;width:34px;flex:none;color:#71e9d5}
.moduleBadge img,.moduleBadge svg{grid-area:1 / 1;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain}
.moduleBadge img:not(.ready),.moduleBadge img.ready+svg{display:none}
.moduleBadge[data-type=Y]{color:#ffd68a}
.moduleBadge[data-type=Z]{color:#d9b6ff}
</style>
