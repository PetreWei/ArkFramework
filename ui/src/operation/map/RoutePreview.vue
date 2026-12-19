<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from "vue"
import {routeSegments,positionAt,type trajectory,type Point} from "../intelligence/intel"
const props=defineProps<{radius?:number;lines:Point[][];speed:number;track:ReturnType<typeof trajectory>}>()
const path=computed(()=>routeSegments(props.lines))
const elapsed=ref(0)
const point=computed(()=>{
  const end=props.track.at(-1)?.end
  return end?positionAt(props.track,elapsed.value%end):undefined
})
let frame=0,previous=0
function tick(now:number){
  if(previous)elapsed.value+=Math.min(now-previous,100)*props.speed/1000
  previous=now
  frame=requestAnimationFrame(tick)
}
watch(()=>props.track,()=>{elapsed.value=0})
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
    <circle v-if="radius && point && (speed||elapsed)" class="enemyRadius" :cx="point[0]" :cy="point[1]" :r="radius"/>
    <foreignObject v-if="point && (speed||elapsed)" class="routeCursor" :x="point[0]-14" :y="point[1]-14" width="28" height="28"><slot/></foreignObject>
  </g>
</template>
