<script setup lang="ts">
import {computed} from "vue"
import {roster} from "./roster"
const props=defineProps<{id:string}>()
const member=computed(()=>roster.value.builds[props.id])
const mod=computed(()=>roster.value.training[props.id]?.modules.find(x=>x.id===member.value?.module))
const symbol=computed(()=>mod.value?.code.split("-").pop()?.slice(-1))
</script>
<template>
  <svg v-if="mod" class="moduleBadge" viewBox="0 0 32 32" role="img" :data-type="symbol" :aria-label="mod.name">
    <title>{{ mod.code }} · {{ mod.name }} · Lv.{{ member.moduleLevel }}</title>
    <path d="M16 2 29 9v14l-13 7L3 23V9Z" fill="#10212e" stroke="currentColor" stroke-width="2"/>
    <text x="16" y="19" text-anchor="middle" fill="currentColor" font-size="16" font-weight="bold">{{ symbol }}</text>
    <circle v-for="n in member.moduleLevel" :key="n" :cx="16+(n-(member.moduleLevel+1)/2)*4" cy="23" r="1.4" fill="currentColor"/>
  </svg>
</template>
<style scoped>
.moduleBadge{width:24px;flex:none;color:#71e9d5}
.moduleBadge[data-type=Y]{color:#ffd68a}
.moduleBadge[data-type=Z]{color:#d9b6ff}
</style>
