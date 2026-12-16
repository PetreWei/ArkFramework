<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from "vue"
import {routeSegments,routePosition,type Point} from "./intel"
const props=defineProps<{lines:Point[][];speed:number}>()
const path=computed(()=>routeSegments(props.lines))
const distance=ref(0)
const point=computed(()=>routePosition(path.value,distance.value))
let frame=0,previous=0
function tick(now:number){
  if(previous)distance.value+=Math.min(now-previous,100)*props.speed*.05
  previous=now
  frame=requestAnimationFrame(tick)
}
watch(path,()=>{distance.value=0})
watch(()=>props.speed,speed=>{
  cancelAnimationFrame(frame)
  previous=0
  if(speed>0)frame=requestAnimationFrame(tick)
},{immediate:true})
onUnmounted(()=>cancelAnimationFrame(frame))
</script>
<template>
  <g pointer-events="none">
    <path v-for="(s,i) in path.segments" :key="i" d="M-4 -5L2 0L-4 5" stroke="#ffda81" fill="none" stroke-width="2.5"
      :transform="'translate('+(s.a+s.dx/2)+' '+(s.b+s.dy/2)+') rotate('+Math.atan2(s.dy,s.dx)*180/Math.PI+')'"/>
    <foreignObject v-if="point && (speed||distance)" class="routeCursor" :x="point[0]-14" :y="point[1]-14" width="28" height="28"><slot/></foreignObject>
  </g>
</template>
