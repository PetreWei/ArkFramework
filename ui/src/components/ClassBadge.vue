<script setup lang="ts">
import {computed,type ObjectDirective} from "vue"
import {roster} from "../operation/squad/roster"
const props=defineProps<{category:string}>()
const name=computed(()=>roster.value.classes[props.category] || props.category)
const vClassIcon:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) { roster.value.image(el,"class_"+value.toLowerCase(),true) }
}
</script>
<template>
  <span class="classBadge" role="img" :title="name" :aria-label="name">
    <img :key="category" v-class-icon="category" draggable="false" alt="" @load="($event.target as HTMLImageElement).classList.add('ready')">
    <span>{{ name.slice(0,2) }}</span>
  </span>
</template>
<style scoped>
.classBadge{position:absolute;top:0;left:0;display:grid;place-items:center;width:25px;height:25px;padding:2px;background:#09111dea;color:white;font:bold 11px sans-serif;border-bottom-right-radius:4px}
.classBadge img{display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain}
.classBadge img:not(.ready),.classBadge img.ready+span{display:none}
</style>
