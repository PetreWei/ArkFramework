<script setup lang="ts">
import LiveKeys from "./LiveKeys.vue"
import {computed,shallowRef,watch} from "vue"
import {catalog,session} from "./stores"
import {control} from "./runtime"
import {image} from "./images"
import {nameOf} from "./roster"
import {levelData} from "./selection"
import {tiles,coordName,type Intel} from "./intel"
import {t} from "./i18n"

const field=computed(()=>session.live?.owned&&session.live.phase===2?session.live.field:undefined)
const data=shallowRef<Intel>()
watch(()=>field.value&&session.live?.stage,async(id,_,cleanup)=>{
  data.value=undefined
  if(!id)return
  let stale=false
  cleanup(()=>{stale=true})
  const stage=catalog.stages.find(s=>s.id===id)
  if(!stage)return
  try{
    const detail=catalog.current?.id===id&&catalog.d||await levelData(stage)
    if(!stale&&detail)data.value=detail
  }catch{ /* Speed control remains available without level data. */ }
},{immediate:true})
const grid=computed(()=>tiles(data.value?.cells||[]))
const units=computed(()=>{
  const board=data.value
  if(!board)return []
  const stacks=new Map<string,number>()
  return (field.value?.units||[]).flatMap((u,index)=>{
    const row=board.cells.length-1-u.y
    if(!board.cells[row]?.[u.x])return []
    const key=coordName(u.y,u.x)
    const offset=stacks.get(key)||0
    stacks.set(key,offset+1)
    const label=u.enemy?board.enemies.find(e=>e.id===u.id)?.name||u.id:nameOf(u.id)
    const hp=Math.min(1,u.hp)
    return [{...u,hp,identity:u.id+":"+(u.instance??index),label:key+" · "+label+(hp>=0?" · "+Math.round(hp*100)+"%":""),
      transform:"translate("+(u.x*50+2+Math.min(3,offset)*3)+" "+(row*50+2)+")"}]
  })
})
const selected=shallowRef("")
const selectedUnit=computed(()=>units.value.find(u=>u.identity===selected.value))
const enemy=computed(()=>selectedUnit.value?.enemy?data.value?.enemies.find(e=>e.id===selectedUnit.value?.id):undefined)
const range=computed(()=>new Set(selectedUnit.value?.range?.map(([x,y])=>coordName(y,x))))
watch(()=>field.value?.token,()=>{selected.value=""})
const toggle=(id:string)=>selected.value=selected.value===id?"":id
const vPortrait={mounted(el:HTMLImageElement,{value}:{value:{id:string;enemy:boolean}}){image(el,value.id,value.enemy)}}
</script>
<template>
  <section v-if="field" class="liveField">
    <fieldset :disabled="session.sending||session.uncertain||session.live?.suspended">
      <button :disabled="field.playable===false" :aria-pressed="field.speed===0" @click="control('0')">{{t("暂停","Pause")}}</button>
      <button :disabled="field.speed!==0 || field.playable===false" @click="control('step')">{{t("下一帧","Step")}}</button>
      <button v-for="speed in [0.25,0.5,1,2,3,4]" :key="speed" :disabled="field.playable===false && !(field.speed===0 && speed===1)" :aria-pressed="field.speed===speed" @click="control(String(speed))">{{speed}}×</button>
      <LiveKeys :speed="field.speed" :token="field.token" @control="control"/>
      <output v-if="field.playable===false">{{t("启动中","Starting")}}</output>
      <output v-else>{{t("逻辑帧","Frame")}} {{field.frame}}<template v-if="field.battleTime!=null"> · {{field.battleTime.toFixed(2)}}s</template></output>
    </fieldset>
    <div class="fieldBody">
    <svg v-if="data?.cells[0]?.length" :viewBox="[0,0,data.cells[0].length*50,data.cells.length*50].join(' ')">
      <g v-for="cell in grid" :key="cell.label" :transform="'translate('+cell.x*50+' '+cell.y*50+')'">
        <rect width="48" height="48" :fill="range.has(cell.label)?'#93642c':cell.fill" :stroke="range.has(cell.label)?'#ffd587':'none'" rx="3"/>
        <text x="4" y="13" fill="#ffffff90" font-size="10">{{cell.label}}</text>
      </g>
      <g v-for="u in units" :key="u.identity" :transform="u.transform" role="button" class="unit" :aria-label="u.label" tabindex="0" @click="toggle(u.identity)" @keydown.enter.prevent="toggle(u.identity)">
        <title>{{u.label}}</title>
        <rect width="36" height="36" rx="4" fill="#12171c" :stroke-width="selected===u.identity?3:1" :stroke="u.enemy?'#ff856b':'#53e5d1'"/>
        <foreignObject x="1" y="1" width="34" height="34">
          <img v-portrait="u" :alt="u.label" width="34" height="34"/>
        </foreignObject>
        <rect width="36" y="38" height="4" fill="#111"/>
        <rect v-if="u.hp>=0" :width="36*u.hp" y="38" height="4" :fill="u.enemy?'#ff856b':'#53e5d1'"/>
      </g>
    </svg>
    <aside>
      <div v-if="enemy" class="enemy">
        <strong>{{enemy.name}}</strong>
        <span>HP {{enemy.hp}} · {{t("攻击","ATK")}} {{enemy.attack}} · {{t("防御","DEF")}} {{enemy.defense}}</span>
        <span>{{t("法抗","RES")}} {{enemy.resist}} · {{t("移速","Speed")}} {{selectedUnit?.speed!=null&&selectedUnit.speed>=0?Number(selectedUnit.speed.toFixed(3)):enemy.speed}}</span>
      </div>
      <template v-for="u in units" :key="u.identity">
        <button v-if="!u.enemy" :aria-pressed="selected===u.identity" @click="toggle(u.identity)">
          <strong>{{nameOf(u.id)}}</strong>
          <small v-if="u.active">{{t("技能生效中","Active")}} {{u.remaining!=null&&u.remaining>0&&u.remaining<3600?u.remaining.toFixed(1)+'s':''}}</small>
          <small v-else-if="u.ready&&u.maxSp">{{t("技力充足","SP full")}}</small>
          <template v-if="u.maxSp&&u.sp!=null&&u.sp>=0">
            <progress :max="u.maxSp" :value="u.sp"/>
            <span>SP {{Math.floor(u.sp)}} / {{u.maxSp}}</span>
          </template>
        </button>
      </template>
    </aside>
    </div>
  </section>
</template>
<style scoped>
.liveField{background:#121922;border:1px solid var(--line);padding:10px;border-radius:8px;margin-bottom:12px}
fieldset{display:flex;flex-wrap:wrap;gap:6px;padding:0;border:none;align-items:center}
output{margin-left:auto;color:var(--mint);font-variant-numeric:tabular-nums}
button[aria-pressed=true]{color:var(--mint);border-color:currentColor}
svg{display:block;margin:10px auto 0;width:100%;height:clamp(220px,34vh,460px)}
.fieldBody{display:grid;grid-template-columns:minmax(0,1fr) minmax(245px,30%);gap:12px}
.unit{cursor:pointer}
aside{max-height:clamp(220px,34vh,460px);overflow:auto;margin-top:10px}
aside button,.enemy{display:grid;grid-template-columns:1fr auto;align-items:center;gap:5px 10px;width:100%;margin-bottom:6px;padding:8px;text-align:left;font-size:13px}
aside strong{overflow-wrap:anywhere;white-space:normal}
aside small{color:#ffd587}
progress{grid-column:1;width:100%;height:8px;accent-color:var(--mint)}
.enemy{grid-template-columns:1fr;color:#ffba9f}
@media(max-width:720px){.fieldBody{grid-template-columns:1fr}}
img{pointer-events:none}
</style>
