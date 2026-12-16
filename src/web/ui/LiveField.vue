<script setup lang="ts">
import {computed,shallowRef,watch} from "vue"
import {catalog,session} from "./stores"
import {postBattle} from "./api"
import {image} from "./images"
import {nameOf} from "./roster"
import {levelData} from "./selection"
import {tiles,coordName,type Intel} from "./intel"
import {flash} from "./pages"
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
  return (field.value?.units||[]).flatMap(u=>{
    const row=board.cells.length-1-u.y
    if(!board.cells[row]?.[u.x])return []
    const key=coordName(u.y,u.x)
    const offset=stacks.get(key)||0
    stacks.set(key,offset+1)
    const label=u.enemy?board.enemies.find(e=>e.id===u.id)?.name||u.id:nameOf(u.id)
    const hp=Math.min(1,u.hp)
    return [{...u,hp,label:key+" · "+label+(hp>=0?" · "+Math.round(hp*100)+"%":""),
      transform:"translate("+(u.x*50+2+Math.min(3,offset)*3)+" "+(row*50+2)+")"}]
  })
})
const vPortrait={mounted(el:HTMLImageElement,{value}:{value:{id:string;enemy:boolean}}){image(el,value.id,value.enemy)}}
async function control(command:string){
  const instance=session.live?.instance,token=field.value?.token
  if(!instance||!token||session.sending||session.uncertain||session.live?.suspended)return
  session.requestGeneration++
  session.sending=true
  try{
    const reply=await postBattle({action:"control",instance,token,command})
    if(reply.error||!reply.connected||reply.instance!==instance)throw Error()
    session.live=reply
  }catch{flash(t("请求未执行","Request rejected"))}
  finally{session.sending=false}
}
</script>
<template>
  <section v-if="field" class="liveField">
    <fieldset :disabled="session.sending||session.uncertain||session.live?.suspended">
      <button :aria-pressed="field.speed===0" @click="control('0')">{{t("暂停","Pause")}}</button>
      <button :disabled="field.speed!==0" @click="control('step')">{{t("下一帧","Step")}}</button>
      <button v-for="speed in [0.25,0.5,1,2,3,4]" :key="speed" :aria-pressed="field.speed===speed" @click="control(String(speed))">{{speed}}×</button>
      <output>{{t("逻辑帧","Frame")}} {{field.frame}}</output>
    </fieldset>
    <svg v-if="data?.cells[0]?.length" :viewBox="[0,0,data.cells[0].length*50,data.cells.length*50].join(' ')">
      <g v-for="cell in grid" :key="cell.label" :transform="'translate('+cell.x*50+' '+cell.y*50+')'">
        <rect width="48" height="48" :fill="cell.fill" rx="3"/>
        <text x="4" y="13" fill="#ffffff90" font-size="10">{{cell.label}}</text>
      </g>
      <g v-for="(u,i) in units" :key="u.id+'-'+i" :transform="u.transform">
        <title>{{u.label}}</title>
        <rect width="36" height="36" rx="4" fill="#12171c" :stroke="u.enemy?'#ff856b':'#53e5d1'"/>
        <foreignObject x="1" y="1" width="34" height="34">
          <img v-portrait="u" :alt="u.label" width="34" height="34"/>
        </foreignObject>
        <rect width="36" y="38" height="4" fill="#111"/>
        <rect v-if="u.hp>=0" :width="36*u.hp" y="38" height="4" :fill="u.enemy?'#ff856b':'#53e5d1'"/>
      </g>
    </svg>
  </section>
</template>
<style scoped>
.liveField{background:#121922;border:1px solid var(--line);padding:10px;border-radius:8px;margin-bottom:12px}
fieldset{display:flex;flex-wrap:wrap;gap:6px;padding:0;border:none;align-items:center}
output{margin-left:auto;color:var(--mint);font-variant-numeric:tabular-nums}
button[aria-pressed=true]{color:var(--mint);border-color:currentColor}
svg{display:block;margin:10px auto 0;width:100%;height:clamp(220px,34vh,460px)}
img{pointer-events:none}
</style>
