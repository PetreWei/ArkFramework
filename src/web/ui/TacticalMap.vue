<script setup lang="ts">
import {computed,ref} from "vue"
import {checkpoints,tiles,viewport,type Intel} from "./intel"
import type {Tactics} from "./tactics"
import {t} from "./roster"

const {data,ui}=defineProps<{name:string;data:Intel;ui:Tactics}>()
const field=ref<HTMLElement>(),svg=ref<SVGSVGElement>()
const width=computed(()=>(data.cells[0]?.length||0)*50)
const height=computed(()=>data.cells.length*50)
const grid=computed(()=>tiles(data.cells))
const path=computed(()=>checkpoints(data,ui.selected))
const hover=ref("")
const detail=computed(()=>grid.value.find(c=>c.label===(ui.locked||hover.value))?.description)
const transform=computed(()=>{
  const {x,y,zoom}=ui.pan
  return "translate("+(x+width.value*(1-zoom)/2)+" "+(y+height.value*(1-zoom)/2)+") scale("+zoom+")"
})
const legend=computed(()=>[
  ["#ff7565",t("入口","Entry")],["#61adff",t("目标点","Goal")],
  ["#8899aa",t("高台","High ground")],["#ffd071",t("检查点连线","Checkpoints")]
])
const canvas=ref<HTMLElement>()
function fullscreen(){
  if(document.fullscreenElement)document.exitFullscreen()
  else canvas.value?.requestFullscreen()
}
function fit() {ui.pan=viewport(width.value,height.value,1,0,0)}
function scale(delta:number,event?:WheelEvent) {
  const {x,y,zoom}=ui.pan
  const next=Math.min(4,Math.max(1,zoom+delta))
  const matrix=svg.value?.getScreenCTM()
  const anchor=event&&matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):null
  const move=(n:number,point:number)=>point+(n-point)*next/zoom
  ui.pan=viewport(width.value,height.value,next,move(x,anchor?anchor.x-width.value/2:0),
    move(y,anchor?anchor.y-height.value/2:0))
}
let drag:{id:number;startX:number;startY:number;x:number;y:number;tile:string;moved:boolean}|undefined
function tile(e:PointerEvent) {
  return (e.target as Element).closest(".tile")?.getAttribute("data-label")||""
}
function down(e:PointerEvent) {
  if(e.button!==0||!e.isPrimary)return
  drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:ui.pan.x,y:ui.pan.y,tile:tile(e),moved:false}
  field.value?.setPointerCapture(e.pointerId)
}
function move(e:PointerEvent) {
  if(!drag){hover.value=tile(e);return}
  if(drag.id!==e.pointerId)return
  const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
  if(!drag.moved&&Math.hypot(dx,dy)<5)return
  drag.moved=true
  hover.value=""
  const ratio=svg.value?.getScreenCTM()?.a||1
  ui.pan=viewport(width.value,height.value,ui.pan.zoom,drag.x+dx/ratio,drag.y+dy/ratio)
}
function finish(e:PointerEvent) {
  if(drag?.id!==e.pointerId)return
  if(e.type==="pointerup"&&!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5){
    ui.locked=ui.locked===drag.tile?"":drag.tile
    hover.value=""
  }
  drag=undefined
}
defineExpose({reveal(){
  const el=field.value
  if(el&&el.getBoundingClientRect().bottom<150)el.scrollIntoView({block:"center"})
}})
</script>
<template>
  <div class="canvas" ref="canvas">
    <div class="floating">
      <strong v-if="name" class="mapName">{{ name }}</strong>
      <div class="controls">
        <button id="coords" :aria-pressed="ui.labels" @click="ui.labels=!ui.labels">{{ t("坐标","Grid") }}</button>
        <button id="route" :class="{on:path.length&&ui.route}" :aria-pressed="!!path.length&&ui.route"
          :disabled="!path.length" @click="ui.route=!ui.route">{{ t("路线","Route") }} {{ path.length?data.events[ui.selected].route+1:"—" }}</button>
        <button id="minus" :disabled="ui.pan.zoom<=1" :aria-label="t('缩小','Zoom out')" @click="scale(-.25)">−</button>
        <button id="fit" :title="t('重置缩放','Reset zoom')" @click="fit">{{ Math.round(ui.pan.zoom*100) }}%</button>
        <button id="plus" :disabled="ui.pan.zoom>=4" :aria-label="t('放大','Zoom in')" @click="scale(.25)">+</button>
        <button :title="t('全屏','Fullscreen')" :aria-label="t('全屏','Fullscreen')" @click="fullscreen">⛶</button>
      </div>
    </div>
    <div id="field" ref="field" @wheel.ctrl.prevent="scale($event.deltaY>0?-.25:.25,$event)"
      @pointerdown="down" @pointermove="move" @pointerleave="hover=''" @pointerup="finish"
      @pointercancel="finish" @lostpointercapture="finish">
      <svg v-if="grid.length" ref="svg" :viewBox="'-16 -16 '+(width+32)+' '+(height+32)" :aria-label="t('关卡地图','Stage map')">
        <defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#ffffff28" stroke-width="2"/></pattern></defs>
        <g id="grid" :transform="transform">
          <g v-for="c in grid" :key="c.label" class="tile" :class="{sel:ui.locked===c.label}" :data-label="c.label"
             :data-x="c.x" :data-y="c.y" :transform="'translate('+c.x*50+' '+c.y*50+')'">
            <rect width="48" height="48" rx="2" :fill="c.fill" :stroke="c.stroke"/>
            <template v-if="c.wall"><path d="M0 41h48v7H0" fill="#3b4a58"/><path d="M4 4h40" stroke="#adbac3"/></template>
            <rect v-if="c.hatch" width="48" height="48" fill="url(#hatch)"/>
            <path v-if="c.entry||c.goal" :d="c.entry?'M16 15l10 9-10 9m10-18 10 9-10 9':'M14 14h20v13l-10 8-10-8Z'"
              fill="none" :stroke="c.stroke" stroke-width="3"/>
            <text v-if="ui.labels&&!c.entry&&!c.goal" class="cellLabel" x="4" y="13">{{ c.label }}</text>
            <rect width="48" height="48" fill="transparent"/>
          </g>
          <g v-if="ui.route&&path.length" pointer-events="none">
            <polyline :points="path.join(' ')" stroke="#ffd071" stroke-width="3" stroke-dasharray="6 5" fill="none"/>
            <circle v-for="([x,y],i) in path" :key="i" :cx="x" :cy="y" r="5" fill="#ffd071" stroke="#473720" stroke-width="2"/>
          </g>
        </g>
      </svg>
      <p v-else>{{ t("无地图数据","No map data") }}</p>
    </div>
    <div class="legend">
      <span v-for="[color,name] in legend" :key="color"><i :style="{background:color}"></i>{{ name }}</span>
      <span id="coord">{{ detail || width/50+" × "+height/50 }}</span>
    </div>
  </div>
</template>
<style scoped>
.canvas{container-type:inline-size;flex:1;min-height:0;position:relative;background:var(--bg)}
#field{height:100%;padding:54px 0 60px}
.floating,.legend{position:absolute;inset:10px 10px auto;z-index:1;pointer-events:none}
.controls button,.legend{background:#121b24e6;border:1px solid var(--line);border-radius:5px}
.controls button{pointer-events:auto;padding:5px 8px;font-size:13px}
.controls button:hover{border-color:var(--mint)}
#minus{margin-left:auto}
.mapName{display:block;position:absolute;left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100% - 344px);background:#101922dc;padding:5px 9px;border-radius:4px;font-size:14px;line-height:20px;text-align:center;overflow-wrap:anywhere}
@container (max-width:560px){
  .mapName{position:static;transform:none;max-width:100%;margin:0 auto 4px}
  #field{padding-top:90px}
  .controls{gap:3px}
  .controls button{min-width:26px;padding-inline:4px}
}
.legend{inset:auto 10px 10px;padding:6px 10px;gap:9px;min-height:34px}
#coord{margin-left:auto}
@media(max-width:860px){.legend{font-size:10px}.controls button{padding-inline:4px}}
</style>
