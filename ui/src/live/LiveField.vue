<script setup lang="ts">
import type {TrackPoint} from "../app/operationTypes"
import LiveKeys from "./LiveKeys.vue"
import {computed,shallowRef,watch} from "vue"
import {catalog,session} from "../app/stores"
import {control} from "../system/runtime"
import {image} from "../components/images"
import {nameOf,categories,roster} from "../operation/squad/roster"
import {levelData} from "../operation/stage/selection"
import {operatorStats} from "../operation/squad/operatorStats"
import {useTacticalData} from "../operation/map/tactics"
import {footTrack,stateCode,effectTracker,orderedHand,retreatEstimate,deploymentTracker,summonOwner,chargeLimit,attackLinks,blockPartners,summonSources,blockLimit,cardLimits,chargeSeconds,chargeWindow,contact,movementTracker,spTracker,groundCandidate,groundRadius} from "./liveModel"
import {attackArea,deploymentCandidates,tiles,coordName,type Intel} from "../operation/intelligence/intel"
import {t} from "../i18n/i18n"
import type {LiveCard} from "../app/operationTypes"

const field=computed(()=>session.live?.owned&&session.live.phase===2?session.live.field:undefined)
const {ranges,info}=useTacticalData(()=>field.value?session.live?.stage??"":"",false)
const observed=effectTracker()
const durations=shallowRef(observed(field.value))
const effectLabels=computed<Record<string,string>>(()=>({
  stun:t("晕眩","Stun"),cold:t("寒冷","Cold"),freeze:t("冻结","Frozen"),
  silence:t("沉默","Silence"),sleep:t("沉睡","Sleep"),disarm:t("缴械","Disarm"),
  fear:t("恐惧","Fear"),levitate:t("浮空","Levitate"),invincible:t("无敌","Invincible"),
  camouflage:t("迷彩","Camouflage"),epRecovery:t("元素爆发恢复中","Elemental recovery"),
  doze:t("小睡","Doze"),palsy:t("麻痹","Palsy"),palsying:t("麻痹震颤","Tremor")
}))
const stateLabels=computed<Record<string,string>>(()=>({
  DEFAULT:t("默认状态","Default"),IDLE:t("待机","Idle"),ATTACK:t("普通攻击","Attack"),
  COMBAT:t("阻挡攻击","Blocked combat"),SKILL:t("技能","Skill"),STUN:t("晕眩","Stun"),
  DEAD:t("死亡","Dead"),DISAPPEAR:t("消失","Disappear"),FROZEN:t("冻结","Frozen"),
  REBORN:t("重生","Rebirth"),DYING:t("濒死","Dying"),DIALOG:t("对话","Dialogue"),
  DOZE:t("小睡","Doze"),MOVE:t("移动","Moving"),REACH_EXIT:t("抵达终点","Reached exit"),
  UNBALANCE:t("失衡","Unbalanced"),FALLDOWN:t("坠落","Falling"),BLINK:t("闪现","Blink"),
  LEVITATE:t("浮空","Levitate"),PALSY:t("麻痹震颤","Tremor")
}))
function stateName(enemy:boolean,id:number){
  const code=stateCode(enemy,id)
  if(!code)return "#"+id
  if(code==="BORN")return enemy?t("出生","Spawning"):t("部署中","Deploying")
  return stateLabels.value[code]??code
}
function trailLabel(points?:TrackPoint[]){
  return points?.map(([frame,x,y])=>"#"+frame+"  ("+x.toFixed(3)+", "+y.toFixed(3)+")").join("\n")
}
const eventFilter=shallowRef("")
const eventKinds=computed(()=>({
  state:t("状态机","State"),skill:t("技能","Skill"),block:t("阻挡","Block"),
  shift:t("位移轨迹","Displacement"),effect:t("效果变化","Effects"),appear:t("首次观测","First seen"),disappear:t("离场","Left field")
}))
function isDisplacement(id:number){
  const code=stateCode(true,id)
  return code==="UNBALANCE"||code==="FALLDOWN"
}
const changes=computed(()=>field.value?.events?.filter(c=>{
  if(!eventFilter.value||eventFilter.value===c.kind)return true
  if(eventFilter.value!=="shift"||!c.enemy)return false
  if(c.kind==="state")return isDisplacement(c.from)||isDisplacement(c.to)
  return c.kind==="disappear"&&c.lastState!=null&&isDisplacement(c.lastState)
}).reverse()??[])
const track=movementTracker()
const observeDeployment=deploymentTracker()
const deployments=shallowRef(observeDeployment(field.value))
const observeSp=spTracker()
const movement=shallowRef(track(field.value))
const charges=shallowRef(observeSp(field.value))
watch(field,value=>{
  durations.value=observed(value)
  movement.value=track(value)
  deployments.value=observeDeployment(value)
  charges.value=observeSp(value)
})
const builds=computed(()=>new Map(session.live?.training?.map(m=>[m.id,m])))
const summons=computed(()=>summonSources(session.live?.training??[],ranges.value?.timing))
function unitName(id:string){
  const source=summons.value.get(id)
  return source?nameOf(source)+" · "+t("召唤物","Summon"):nameOf(id)
}
const hand=computed(()=>orderedHand(field.value?.cards??[],categories.value))
const facing=(ordinal?:number)=>ordinal==null?"":(["↑","→","↓","←"][ordinal]??"")
function cardHint(card:LiveCard){
  const {deficit,slotsFull,cooldown}=cardLimits(card,field.value?.hud)
  const reasons=[cooldown?t("再部署","Redeploy")+" "+cooldown+"s":"",
    deficit?"DP −"+deficit:"",slotsFull?t("部署位已满","Deployment limit reached"):""].filter(Boolean)
  if(reasons.length&&card.status!=="unknown")return reasons.join(" · ")
  switch(card.status){
    case "ready":return t("可部署","Ready to deploy")
    case "cost":return t("费用不足","Insufficient DP")
    case "cooldown":return t("再部署","Redeploy")+" "+Math.ceil(card.cooldown??0)+"s"
    case "slots":return t("部署位已满","Deployment limit reached")
    case "blocked":return t("不可部署","Unavailable")
    default:return t("手牌信息不完整","Incomplete hand data")
  }
}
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
const grid=computed(()=>{
  const cells=data.value?.cells||[]
  const live=new Map(field.value?.tiles?.map(tile=>[coordName(tile.y,tile.x),tile]))
  return tiles(cells,info.value).map(cell=>{
    const tile=live.get(cell.label)
    const observed=!!tile?.observed
    const changed=observed&&(cell.terrain!==tile.terrain||
      (tile.mobility!==undefined&&cell.mobility!==undefined&&String(tile.mobility)!==cell.mobility))
    return {...cell,observed,changed,obstacle:tile?.obstacle,hole:tile?.hole}
  })
})
const observedGrid=computed(()=>grid.value.length>0&&grid.value.every(c=>c.observed))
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
    const label=u.enemy?board.enemies.find(e=>e.id===u.id)?.name||u.id:unitName(u.id)
    const hp=Math.min(1,u.hp)
    const direction=facing(u.facing)
    const seconds=chargeSeconds(u,builds.value.get(u.id),ranges.value?.timing)
    const eta=seconds==null?undefined:chargeWindow(seconds,seconds/(u.maxSp!-u.sp!),u.instance?charges.value.get(u.instance):undefined)
    const build=builds.value.get(u.id)
    const skill=build&&ranges.value?.timing?.skills[u.id]?.[build.skill-1]?.[build.skillLevel-1]
    const rank=skill&&skill[1]===(u.spCost??u.maxSp)?skill:undefined
    const limit=chargeLimit(u,rank?.[6])
    const xy=u.enemy&&u.xy&&Math.abs(u.xy[0]-u.x)<=0.75&&Math.abs(u.xy[1]-u.y)<=0.75?u.xy:undefined
    const transform=xy?"translate("+(xy[0]*50+7)+" "+((board.cells.length-1-xy[1])*50+7)+")":
      "translate("+(u.x*50+2+Math.min(3,offset)*3)+" "+(row*50+2)+")"
    return [{...u,hp,direction,eta,recovery:rank?.[2],activation:rank?.[5],limit,identity:u.id+":"+(u.instance??index),label:key+" · "+label+(direction?" "+direction:"")+(hp>=0?" · "+Math.round(hp*100)+"%":""),
      transform}]
  })
})
const selected=shallowRef("")
const cardKey=(card:LiveCard)=>card.id+":"+card.uid
const previewKey=shallowRef("")
const previewCard=computed(()=>hand.value.find(c=>cardKey(c)===previewKey.value))
const previewBuild=computed(()=>previewCard.value&&builds.value.get(previewCard.value.id))
const anchor=shallowRef("")
const rotation=shallowRef(0)
const skillMode=shallowRef(false)
const candidates=computed(()=>{
  const card=previewCard.value
  if(!card||!field.value||!data.value)return
  return deploymentCandidates(data.value,info.value,ranges.value,card.id,field.value)
})
const skillKey=computed(()=>{
  const m=previewBuild.value
  return m&&ranges.value?.units[m.id]?.skills?.[m.skill-1]?.[m.skillLevel-1]
})
const projected=computed(()=>{
  const at=grid.value.find(cell=>cell.label===anchor.value)
  const m=previewBuild.value
  if(!at||!m||!data.value||!ranges.value)return
  const key=skillMode.value?skillKey.value:ranges.value.units[m.id]?.phases[m.elite]
  if(!key||!ranges.value.ranges[key])return
  return new Set(attackArea(ranges.value.ranges[key],at.x,at.y,rotation.value)
    .filter(([x,y])=>data.value?.cells[y]?.[x]).map(([x,y])=>coordName(data.value!.cells.length-1-y,x)))
})
function chooseCard(card?:LiveCard){
  selected.value=""
  previewKey.value=card&&previewKey.value!==cardKey(card)?cardKey(card):""
  anchor.value=""
  rotation.value=0
  skillMode.value=false
}
function chooseTile(label:string){
  if(candidates.value?.has(label))anchor.value=anchor.value===label?"":label
}
watch(previewCard,card=>{if(!card&&previewKey.value)chooseCard()})
watch(candidates,available=>{if(anchor.value&&!available?.has(anchor.value))anchor.value=""})
const selectedUnit=computed(()=>units.value.find(u=>u.identity===selected.value))
const selectedPath=computed(()=>{
  const board=data.value,u=selectedUnit.value
  if(!board||!u?.xy||u.trail?.at(-1)?.[0]!==field.value?.frame)return
  return footTrack(u.trail,board.cells[0]?.length??0,board.cells.length)
})
const previous=computed(()=>{
  const u=selectedUnit.value
  const point=u?.enemy&&u.instance?movement.value.get(u.instance)?.from:undefined
  return point?coordName(point[1],point[0]):undefined
})
const block=computed(()=>{
  const u=selectedUnit.value
  if(!u||u.enemy)return
  const m=builds.value.get(u.id)
  return m?operatorStats(m)?.[6]:undefined
})
const owner=computed(()=>summonOwner(selectedUnit.value,units.value))
const deployment=computed(()=>{
  const u=selectedUnit.value
  if(u?.instance!=null)return deployments.value.onField.get(u.instance)
})
const refund=computed(()=>{
  const u=selectedUnit.value
  if(!u||u.enemy||u.cardUid==null)return
  const card=field.value?.cards?.find(c=>c.uid===u.cardUid&&c.id===u.id)
  const build=builds.value.get(u.id),meta=roster.value.training[u.id]
  const mod=build&&build.moduleLevel>0?meta?.modules.find(m=>m.id===build.module)?.code:undefined
  return retreatEstimate(u,deployment.value?.cost??u.unitCost,card?.baseCost,meta?.branchId||meta?.branch,mod)
})
const returned=computed(()=>{
  const c=previewCard.value
  if(c?.uid==null)return
  return deployments.value.returned.get(c.uid)
})
const links=computed(()=>attackLinks(selectedUnit.value,units.value))
const sourceDamage=computed(()=>{
  const unit=selectedUnit.value,live=session.live
  if(!unit||unit.enemy||!live?.damage||live.damage.available===false||live.damage.stage!==live.stage)return
  return live.damage.rows.find(row=>row.id===unit.id)?.actual
})
const partners=computed(()=>blockPartners(selectedUnit.value,units.value))
const demand=computed(()=>{
  const u=selectedUnit.value
  return u?.enemy?u.blockDemand??info.value?.enemies?.[u.id]?.values.blockVolume:undefined
})
const ground=computed(()=>{
  const u=selectedUnit.value
  if(!u||!block.value||ranges.value?.units[u.id]?.position!=="MELEE")return
  if(u.blockUsed!=null&&!units.value.some(t=>t.enemy&&t.blocked==null))return
  const candidates=new Set<string>()
  const demands:number[]=[]
  for(const target of units.value){
    if(!target.enemy||target.blocked!=null)continue
    const profile=info.value?.enemies?.[target.id]
    const need=target.blockDemand??profile?.values.blockVolume??1
    if(groundCandidate(u,target,block.value,profile?.motion,need)){
      candidates.add(target.identity)
      demands.push(need)
    }
  }
  return {candidates,limit:blockLimit(block.value,demands),x:u.x*50+24,y:(data.value!.cells.length-1-u.y)*50+24}
})
const nearby=computed(()=>{
  const chosen=selectedUnit.value
  const result=new Map<string,string>()
  if(chosen)for(const u of units.value){
    const kind=contact(chosen,u)
    if(kind)result.set(u.identity,kind)
  }
  return result
})
const same=computed(()=>[...nearby.value.values()].filter(v=>v==="same").length)
const enemy=computed(()=>selectedUnit.value?.enemy?data.value?.enemies.find(e=>e.id===selectedUnit.value?.id):undefined)
const range=computed(()=>new Set(selectedUnit.value?.range?.map(([x,y])=>coordName(y,x))))
watch(()=>field.value?.token,()=>chooseCard())
function toggle(id:string){
  if(previewKey.value)chooseCard()
  selected.value=selected.value===id?"":id
}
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
        <rect v-if="cell.changed" width="48" height="48" fill="none" stroke="#eba653" stroke-dasharray="4 2"/>
        <circle v-if="cell.hole" cx="24" cy="24" r="12" fill="#090f17"/>
        <path v-else-if="cell.obstacle" d="M14 14L34 34M34 14L14 34" stroke="#ffa88a" stroke-width="3"/>
        <text x="4" y="13" fill="#ffffff90" font-size="10">{{cell.label}}</text>
      </g>
      <g v-if="previewCard" class="previewTiles">
        <g v-for="cell in grid" :key="cell.label" :transform="'translate('+cell.x*50+' '+cell.y*50+')'">
          <rect v-if="projected?.has(cell.label)" class="previewRange" width="48" height="48" fill="#ffbb464d" stroke="#ffd587" pointer-events="none"/>
          <rect v-if="candidates?.has(cell.label)" class="previewTile" width="44" height="44" x="2" y="2" rx="3"
            fill="#53e5d121" stroke="#53e5d1" :stroke-width="anchor===cell.label?3:1"
            role="button" tabindex="0" :aria-label="cell.label" :aria-pressed="anchor===cell.label"
            @click="chooseTile(cell.label)" @keydown.enter.prevent="chooseTile(cell.label)" @keydown.space.prevent="chooseTile(cell.label)"/>
          <text v-if="anchor===cell.label" class="direction" x="24" y="32">{{["→","↓","←","↑"][rotation]}}</text>
        </g>
      </g>
      <circle v-if="ground" class="groundRadius" :cx="ground.x" :cy="ground.y" :r="groundRadius*50" fill="#e5a0ff14" stroke="#e5a0ff" stroke-dasharray="4 3" pointer-events="none"/>
      <g v-for="u in units" :key="u.identity" :pointer-events="previewCard&&u.enemy?'none':undefined" :transform="u.transform" role="button" class="unit" :aria-label="u.label" tabindex="0" @click="toggle(u.identity)" @keydown.enter.prevent="toggle(u.identity)">
        <title>{{u.label}}</title>
        <rect width="36" height="36" rx="4" fill="#12171c" :stroke-width="selected===u.identity?3:1" :stroke="u.enemy?'#ff856b':'#53e5d1'"/>
        <rect v-if="nearby.has(u.identity)" class="contact" x="-1" y="-1" width="38" height="38" rx="4" fill="none" stroke-width="3" :stroke="nearby.get(u.identity)==='same'?'#e5a0ff':'#ffd587'"/>
        <circle v-if="links.includes(u)" class="targetLink" cx="18" cy="18" r="23" fill="none" stroke="#ff7960" stroke-dasharray="5 3" stroke-width="3" pointer-events="none"/>
        <rect v-if="partners.includes(u)" class="blockPartner" x="-3" y="-3" width="42" height="42" rx="5" fill="none" stroke="#59ffbd" stroke-width="3" pointer-events="none"/>
        <foreignObject x="1" y="1" width="34" height="34">
          <img v-portrait="u" :alt="u.label" width="34" height="34"/>
        </foreignObject>
        <g v-if="u.effects?.length" class="effectBadge">
          <title>{{u.effects.map(k=>effectLabels[k]??k).join(' · ')}}</title>
          <circle cx="4" cy="4" r="7" fill="#ffd587" stroke="#101922"/>
          <text x="4" y="8" font-size="11" text-anchor="middle" fill="#101922">{{u.effects.length}}</text>
        </g>
        <circle v-if="ground?.candidates.has(u.identity)" cx="32" cy="4" r="4" fill="#e5a0ff" stroke="#12171c" pointer-events="none"/>
        <text v-if="u.direction" class="direction" x="28" y="33">{{u.direction}}</text>
        <rect width="36" y="38" height="4" fill="#111"/>
        <rect v-if="u.hp>=0" :width="36*u.hp" y="38" height="4" :fill="u.enemy?'#ff856b':'#53e5d1'"/>
      </g>
      <polyline v-if="selectedPath?.speed" :points="selectedPath.points" pointer-events="none"
        class="footTrail" fill="none" stroke="#ffda72" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <aside>
      <div v-if="previewCard" class="readout previewInfo">
        <strong>{{unitName(previewCard.id)}}</strong>
        <span>{{cardHint(previewCard)}}</span>
        <span v-if="previewCard.cost!=null">DP {{returned?.cost!=null?returned.cost+' → ':''}}{{previewCard.cost}}</span>
        <span v-if="returned?.change!=null" :title="t('含同期回费和其他变化','Includes recovery and other simultaneous changes')">{{t("离场净变化","Net DP on exit")}} {{returned.change>0?'+':''}}{{returned.change}}</span>
        <span v-if="previewCard.cooldown!=null&&previewCard.cooldown>0">{{t("再部署","Redeploy")}} {{previewCard.cooldown.toFixed(1)}}s</span>
        <span v-if="grid.length">{{observedGrid?t("实时地形","Live terrain"):t("静态地形","Static terrain")}}</span>
        <span v-if="candidates">{{t("候选格","Candidate tiles")}} {{candidates.size}}</span>
        <span v-else>{{t("部署数据不完整","Incomplete placement data")}}</span>
        <template v-if="anchor">
          <button type="button" :aria-label="t('旋转','Rotate')" @click="rotation=(rotation+1)%4">{{anchor}} {{["→","↓","←","↑"][rotation]}} ↻</button>
          <button v-if="skillKey" :aria-pressed="skillMode" @click="skillMode=!skillMode">{{t("技能范围","Skill range")}}</button>
        </template>
        <button type="button" @click="chooseCard()">{{t("关闭","Close")}}</button>
        <small>{{t("仅预览地形和占用，不执行部署","Terrain and occupancy preview only. No deployment.")}}</small>
      </div>
      <div v-if="selectedUnit" class="readout">
        <strong>{{previous?previous+' → ':''}}{{coordName(selectedUnit.y,selectedUnit.x)}}</strong>
        <span v-if="selectedUnit.xy" class="positionXY" :title="trailLabel(selectedUnit.trail)">
          X {{selectedUnit.xy[0].toFixed(3)}} · Y {{selectedUnit.xy[1].toFixed(3)}}
        </span>
        <span v-if="selectedPath">{{t("实测移速","Measured speed")}} {{selectedPath.speed.toFixed(3)}}</span>
        <span v-if="selectedUnit.stateId!=null" class="stateId" :title="stateCode(selectedUnit.enemy,selectedUnit.stateId)">
          {{t("状态机","State")}} · {{stateName(selectedUnit.enemy,selectedUnit.stateId)}} <code v-if="stateCode(selectedUnit.enemy,selectedUnit.stateId)">#{{selectedUnit.stateId}}</code>
          <small v-if="selectedUnit.stateSince!=null">{{t("已观测","Observed")}} {{((field.frame-selectedUnit.stateSince)/30).toFixed(1)}}s</small>
        </span>
        <span v-if="selectedUnit.currentHp!=null&&selectedUnit.maximumHp!=null">HP {{Math.ceil(selectedUnit.currentHp)}} / {{Math.ceil(selectedUnit.maximumHp)}}</span>
        <span v-if="selectedUnit.displayedShield" class="shield">{{t("护盾显示值","Displayed shield")}} {{+selectedUnit.displayedShield.toFixed(1)}}</span>
        <span class="effect" v-for="key in selectedUnit.effects" :key="key">
          {{effectLabels[key]??key}}
          <small v-if="selectedUnit.instance!=null&&durations.get(selectedUnit.instance)?.has(key)">{{t("已观测","Observed")}} {{durations.get(selectedUnit.instance)?.get(key)?.toFixed(1)}}s</small>
        </span>
        <button v-if="owner" class="blockLink" @click="toggle(owner.identity)">{{t("召唤者","Summoner")}} · {{owner.label}}</button>
        <span v-if="(deployment?.cost??selectedUnit.unitCost)!=null">{{t("部署费用","Deployment cost")}} {{deployment?.cost??selectedUnit.unitCost}}</span>
        <span v-if="refund!=null">{{t("撤退返费估算","Estimated retreat refund")}} +{{refund}} DP</span>
        <span v-if="deployment?.change!=null" :title="t('含同期回费和其他变化','Includes recovery and other simultaneous changes')">ΔDP {{deployment.change>0?'+':''}}{{deployment.change}}</span>
        <span v-if="selectedUnit.withdrawable===false">{{t("不可手动撤退","Cannot retreat manually")}}</span>
        <span v-else-if="refund==null&&selectedUnit.withdrawable&&selectedUnit.refundAllowed!=null">{{selectedUnit.refundAllowed?t("允许撤退返费","Retreat refund allowed"):t("撤退不返费","No retreat refund")}}</span>
        <span v-if="selectedUnit.attackInterval">{{t("攻击间隔","Attack interval")}} {{+selectedUnit.attackInterval.toFixed(3)}}s</span>
        <span v-if="selectedUnit.attacking">{{t("攻击中","Attacking")}}</span>
        <button v-for="link in links" :key="link.identity" class="blockLink" @click="toggle(link.identity)">
          {{selectedUnit.attackTarget===link.instance?t("攻击目标","Attack target"):t("被锁定","Targeted by")}} · {{link.label}}
        </button>
        <span v-if="sourceDamage!=null">{{t("该来源累计伤害","Source damage total")}} {{Math.round(sourceDamage)}}</span>
        <span v-if="selectedUnit.activation==='MANUAL'">{{t("手动触发","Manual trigger")}}</span>
        <span v-else-if="selectedUnit.activation==='AUTO'">{{t("自动触发","Auto trigger")}}</span>
        <span v-if="selectedUnit.limit">{{t("充能次数","Charges")}} {{selectedUnit.charges}} / {{selectedUnit.limit}}</span>
        <span v-if="selectedUnit.recovery==='INCREASE_WITH_TIME'&&selectedUnit.recoveryRate!=null&&!selectedUnit.active&&!selectedUnit.recoveryStopped&&selectedUnit.canRecover!==false">{{+selectedUnit.recoveryRate.toFixed(2)}} SP/s</span>
        <span v-if="selectedUnit.ready&&!selectedUnit.active&&selectedUnit.castCheck!=null">{{selectedUnit.castCheck?t("释放检查通过","Cast check passed"):t("释放检查未通过","Cast check failed")}}</span>
        <span v-if="block!=null">{{t("基础阻挡","Base block")}} {{block}}</span>
        <span v-if="demand!=null">{{t("阻挡需求","Block required")}} {{demand}}</span>
        <span v-if="selectedUnit.blockUsed!=null">{{t("已用阻挡","Block used")}} {{selectedUnit.blockUsed}}</span>
        <span v-if="selectedUnit.blocked===false">{{t("未被阻挡","Unblocked")}}</span>
        <span v-if="selectedUnit.blocked===true&&!partners.length">{{t("已被阻挡，来源未知","Blocked, source unknown")}}</span>
        <button v-for="partner in partners" :key="partner.identity" class="blockLink" @click="toggle(partner.identity)">
          {{selectedUnit.enemy?t("阻挡者","Blocked by"):t("正在阻挡","Blocking")}} · {{partner.label}}
        </button>
        <span v-if="ground" class="same" :title="t('按基础阻挡数和格子边界估算，不含动态效果','Base block and tile boundaries only. Dynamic effects excluded.')">{{t("潜在地面阻挡对象","Possible ground blocks")}} {{field.unitsComplete===false?'≥':''}}{{ground.candidates.size}}</span>
        <span v-if="ground&&ground.limit<ground.candidates.size">{{t("同时阻挡上限","Concurrent limit")}} {{ground.limit}}</span>
        <span v-if="same" class="same">{{t("同格","Same tile")}} {{same}}</span>
        <span v-if="nearby.size>same" class="reach">{{selectedUnit.enemy?t("远端覆盖干员","Allies covering this tile"):t("其他格内敌人","Enemies in range on other tiles")}} {{nearby.size-same}}</span>
        <small v-if="!links.length&&!partners.length&&selectedUnit.blocked==null&&selectedUnit.blockUsed==null&&(nearby.size||ground)">{{t("仅示位置关系，未确认阻挡或锁定","Position only. Blocking and targeting unconfirmed.")}}</small>
      </div>
      <div v-if="enemy" class="enemy">
        <strong>{{enemy.name}}</strong>
        <span>HP {{enemy.hp}} · {{t("攻击","ATK")}} {{enemy.attack}} · {{t("防御","DEF")}} {{enemy.defense}}</span>
        <span>{{t("法抗","RES")}} {{enemy.resist}} · {{t("移速","Speed")}} {{selectedUnit?.speed!=null&&selectedUnit.speed>=0?Number(selectedUnit.speed.toFixed(3)):enemy.speed}}</span>
      </div>
      <template v-for="u in units" :key="u.identity">
        <button v-if="!u.enemy" :aria-pressed="selected===u.identity" @click="toggle(u.identity)">
          <strong>{{unitName(u.id)}} <span v-if="u.direction" :title="t('朝向','Facing')">{{u.direction}}</span></strong>
          <small v-if="u.active">{{t("技能生效中","Active")}} {{u.remaining!=null&&u.remaining>0&&u.remaining<3600?u.remaining.toFixed(1)+'s':''}}</small>
          <small v-else-if="u.ready&&u.maxSp">{{t("技力充足","SP sufficient")}}</small>
          <small v-else-if="u.recoveryStopped">{{t("技力回复暂停","SP recovery paused")}}</small>
          <small v-else-if="u.eta!=null" :title="u.recoveryRate==null?t('仅按自然回复估算','Base SP recovery only'):undefined">≈ {{u.eta}}s</small>
          <small v-else-if="u.recovery==='INCREASE_WHEN_ATTACK'">{{t("攻击回复","Offensive recovery")}}</small>
          <small v-else-if="u.recovery==='INCREASE_WHEN_TAKEN_DAMAGE'">{{t("受击回复","Defensive recovery")}}</small>
          <template v-if="u.maxSp&&u.sp!=null&&u.sp>=0">
            <progress :max="u.maxSp" :value="u.sp"/>
            <span>SP {{Math.floor(u.sp)}} / {{u.maxSp}}</span>
          </template>
        </button>
      </template>
    </aside>
    </div>
    <details class="stateLog">
      <summary>{{t("战斗事件","Battle events")}} · {{changes.length}}</summary>
      <select v-model="eventFilter" :aria-label="t('事件类型','Event type')">
        <option value="">{{t("全部事件","All events")}}</option>
        <option v-for="(label,key) in eventKinds" :key="key" :value="key">{{label}}</option>
      </select>
      <small>{{t("保留最近 64 条，采样间可能遗漏短暂状态","Last 64 events. Brief states may be missed between samples.")}}</small>
      <div>
        <p v-for="c in changes" :key="c.sequence">
          <time :title="'#'+c.frame">{{(c.frame/30).toFixed(2)}}s</time>
          <span>{{c.enemy?data?.enemies.find(e=>e.id===c.id)?.name||c.id:unitName(c.id)}} #{{c.instance}}</span>
          <span v-if="c.kind==='state'" :title="c.from+' → '+c.to">{{stateName(c.enemy,c.from)}} → {{stateName(c.enemy,c.to)}}<small v-if="c.cell"> · {{coordName(c.cell.y,c.cell.x)}}</small></span>
          <span v-else-if="c.kind==='skill'">{{c.to?t("技能生效","Skill active"):t("技能结束","Skill ended")}}</span>
          <span v-else-if="c.kind==='block'">{{c.to?t("开始被阻挡","Blocked"):t("解除阻挡","Unblocked")}}</span>
          <span v-else-if="c.kind==='effect' && c.effect">{{c.to?"+":"−"}} {{effectLabels[c.effect]??c.effect}}</span>
          <span v-else-if="c.kind==='shift' && c.origin && c.cell" :title="'#'+c.origin.frame+' → #'+c.cell.frame">
            {{coordName(c.origin.y,c.origin.x)}} → {{coordName(c.cell.y,c.cell.x)}}{{c.cell.hole?' · '+t("地穴","Hole"):''}}
          </span>
          <span v-else-if="c.kind==='disappear' && c.enemy" :title="trailLabel(c.trail)">
            {{eventKinds.disappear}}
            <small v-if="c.lastState!=null"> · {{t("最后观测","Last seen")}} {{stateName(true,c.lastState)}}</small>
            <small v-if="c.cell" :title="'#'+c.cell.frame"> · {{coordName(c.cell.y,c.cell.x)}}{{c.cell.hole?' · '+t("地穴","Hole"):''}}</small>
          </span>
          <span v-else>{{eventKinds[c.kind]}}</span>
        </p>
      </div>
    </details>
    <section v-if="field.cardsComplete!=null" class="hand">
      <header>
        <strong>{{t("待部署","In hand")}} · {{hand.length}}</strong>
        <span v-if="field.hud && field.hud.dp>=0">DP {{field.hud.dp}}</span>
        <span v-if="field.hud && field.hud.slots>=0">{{t("剩余部署位","Slots left")}} {{field.hud.slots}}</span>
        <small v-if="!field.cardsComplete">{{t("手牌信息不完整","Incomplete hand data")}}</small>
      </header>
      <div class="handGrid">
        <button v-for="c in hand" :key="cardKey(c)" type="button" class="liveCard"
          :aria-pressed="previewKey===cardKey(c)" @click="chooseCard(c)" :data-status="c.status"
          tabindex="0" :title="cardHint(c)" :aria-label="unitName(c.id)+' · DP '+(c.cost??'?')+' · '+cardHint(c)">
          <span class="portrait">
            <img v-portrait="{id:c.id,enemy:false}" alt="">
            <b>{{c.cost??"?"}}</b>
            <span v-if="c.status==='cooldown' && c.cooldown!=null">{{Math.ceil(c.cooldown)}}s</span>
            <span v-else-if="c.status==='cost'&&cardLimits(c,field.hud).deficit">−{{cardLimits(c,field.hud).deficit}}</span>
            <span v-else-if="c.status==='ready'" class="check">✓</span>
            <span v-else-if="c.status==='slots' || c.status==='blocked'">×</span>
            <span v-else-if="c.status!=='cost'">?</span>
          </span>
          <small>{{unitName(c.id)}}</small>
        </button>
      </div>
    </section>
  </section>
</template>
<style scoped>
.liveField{background:#121922;border:1px solid var(--line);padding:10px;border-radius:8px;margin-bottom:12px}
fieldset{display:flex;flex-wrap:wrap;gap:6px;padding:0;border:none;align-items:center}
output{margin-left:auto;color:var(--mint);font-variant-numeric:tabular-nums}
button[aria-pressed=true]{color:var(--mint);border-color:currentColor}
svg{display:block;margin:10px auto 0;width:100%;height:clamp(220px,34vh,460px)}
.stateId{color:var(--mint)}
.stateLog{margin:10px 0;font-size:13px}
.stateLog select{margin:6px 10px 6px 0;font-size:inherit}
.stateLog summary{cursor:pointer;font-weight:600}
.stateLog small,.stateLog time{color:var(--soft)}
.stateLog div{max-height:175px;overflow:auto}
.stateLog p{display:grid;grid-template-columns:5em 1fr 1fr;gap:8px;margin:0;padding:5px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.readout .effect{color:#ffd587;border:1px solid #795d35;padding:3px 7px;border-radius:4px}
.effect small{color:var(--soft);margin-left:4px}
.readout .shield{color:#83c6ff}
.fieldBody{display:grid;grid-template-columns:minmax(0,1fr) minmax(245px,30%);gap:12px}
.unit{cursor:pointer}
.readout{display:flex;flex-wrap:wrap;gap:6px 12px;padding:8px;font-size:13px;background:#19222c;margin-bottom:6px}
.readout small{width:100%;color:var(--muted)}
.same{color:#e5a0ff}
.reach{color:#ffd587}
aside{max-height:clamp(220px,34vh,460px);overflow:auto;margin-top:10px}
aside button,.enemy{display:grid;grid-template-columns:1fr auto;align-items:center;gap:5px 10px;width:100%;margin-bottom:6px;padding:8px;text-align:left;font-size:13px}
aside strong{overflow-wrap:anywhere;white-space:normal}
aside small{color:#ffd587}
progress{grid-column:1;width:100%;height:8px;accent-color:var(--mint)}
.enemy{grid-template-columns:1fr;color:#ffba9f}
@media(max-width:720px){.fieldBody{grid-template-columns:1fr}}
img{pointer-events:none}
.direction{font:bold 19px system-ui;fill:white;stroke:#12171c;stroke-width:3;paint-order:stroke;text-anchor:middle}
.hand{margin-top:10px;border-top:1px solid var(--line);padding-top:9px}
.hand header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:13px;margin-bottom:8px}
.hand header span{color:var(--mint)}
.hand header small{color:#ffd587}
.handGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px;max-height:230px;overflow:auto}
.readout .blockLink{display:block;color:#59ffbd;white-space:normal;margin:0;overflow-wrap:anywhere}
.previewTile{cursor:pointer}
.previewTile:hover,.previewTile:focus-visible{fill:#53e5d14d;stroke-width:2}
.previewInfo{align-items:center}
.previewInfo button{display:block;width:auto;margin:0;padding:4px 9px}
.liveCard[aria-pressed=true]{outline:2px solid #ffd587;outline-offset:-2px}
.liveCard{display:block;padding:0;min-width:0;white-space:normal;cursor:pointer;background:#19222c;border:1px solid var(--line);border-radius:5px;overflow:hidden}
.liveCard[data-status=ready]{border-color:var(--mint)}
.portrait{display:block;position:relative;aspect-ratio:1;background:#293846}
.portrait img{width:100%;height:100%;object-fit:cover;display:block}
.liveCard:not([data-status=ready]) img{opacity:.55}
.portrait b,.portrait span{position:absolute;background:#0e161ee6;padding:1px 4px;font:600 13px/1.4 system-ui}
.portrait b{inset:0 auto auto 0}
[data-status=cost] b{color:#ffba9f}
.portrait span{inset:auto 0 0 auto;color:#ffd587}
.portrait .check{color:var(--mint)}
.liveCard small{font-size:11px;overflow-wrap:anywhere;display:block;padding:3px 4px;text-align:center}
</style>
