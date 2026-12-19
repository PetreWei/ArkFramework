<script setup lang="ts">
import {computed,ref,inject,type Ref} from "vue"
import {t,nameOf,roster,type Member} from "./roster"
import {useInspection,type Effect,type Profile} from "../intelligence/inspection"
import {moduleData} from "./operatorData"
import type {RangeTable} from "../intelligence/intel"
const {member:m}=defineProps<{member:Member}>()
const dialog=ref<HTMLDialogElement>()
const open=ref(false)
const info=useInspection<Profile>(()=>open.value?m.id:undefined)
const ranges=inject<Ref<RangeTable|undefined>>("mapRanges")!
function show(){
  open.value=true
  dialog.value?.showModal()
}
function best(rows:Effect[]){
  return rows.filter(r=>r.potential<=m.potential&&(r.elite<m.elite||r.elite===m.elite&&r.level<=m.level))
    .sort((a,b)=>b.elite-a.elite||b.level-a.level||b.potential-a.potential)[0]
}
const skill=computed(()=>info.value?.skills[m.skill-1]?.[m.skillLevel-1])
const mod=computed(()=>roster.value.training[m.id]?.modules.find(x=>x.id===m.module))
const effects=computed(()=>info.value?.modules[m.module]?.[m.moduleLevel-1]?.map(best)
  .filter((effect):effect is Effect=>!!effect)??[])
const trait=computed(()=>{
  const base=best(info.value?.traits??[])
  const replacement=effects.value.find(e=>e.trait==="replace")
  const append=effects.value.filter(e=>e.trait==="append").map(e=>e.text)
  return {text:[replacement?.text||base?.text||info.value?.text,...append].filter(Boolean).join("\n"),
    range:replacement?.range??base?.range,changed:!!replacement||append.length>0}
})
const talents=computed(()=>(info.value?.talents??[]).flatMap((rows,i)=>{
  const base=best(rows)
  const upgrade=effects.value.find(e=>e.talent===i)
  const active=upgrade??base
  return active?[{...active,name:active.name||base?.name,changed:!!upgrade}]:[]
}))
const additional=computed(()=>effects.value.filter(e=>!e.trait&&(e.talent==null||e.talent>=(info.value?.talents.length??0))))
const bonuses=computed(()=>{
  const labels=[t("生命上限","Max HP"),t("攻击","ATK"),t("防御","DEF"),t("法抗","RES"),
    t("再部署","Redeploy"),t("部署费用","DP cost"),t("阻挡数","Block"),t("基础攻击间隔","Base interval"),t("攻击速度","ASPD")]
  return (moduleData[m.module]?.[m.moduleLevel-1]??[]).map(([index,value])=>
    labels[index]+" "+(value>0?"+":"")+value+([4,7].includes(index)?"s":""))
})
const skillFacts=computed(()=>{
  const s=skill.value
  if(!s)return []
  const modes:Record<string,string>={AUTO:t("自动触发","Auto trigger"),MANUAL:t("手动触发","Manual trigger"),PASSIVE:t("被动","Passive")}
  const recovery:Record<string,string>={INCREASE_WITH_TIME:t("自动回复","Auto recovery"),
    INCREASE_WHEN_ATTACK:t("攻击回复","Offensive recovery"),INCREASE_WHEN_TAKEN_DAMAGE:t("受击回复","Defensive recovery")}
  return [modes[s.mode],recovery[s.recovery??""],s.sp>0?"SP "+s.initial+" / "+s.sp:"",
    s.charges&&s.charges>1?t("充能","Charges")+" ×"+s.charges:"",s.duration>0?s.duration+"s":""].filter(Boolean)
})
const grids=computed(()=>{
  const unit=ranges.value?.units[m.id]
  if(!unit)return []
  const base=unit.phases[m.elite],active=unit.skills?.[m.skill-1]?.[m.skillLevel-1]
  return [...new Set([base,active,trait.value.range])].flatMap(key=>{
    const points=key?ranges.value?.ranges[key]:undefined
    if(!points?.length)return []
    const xs=[0,...points.map(p=>p[0])],ys=[0,...points.map(p=>-p[1])]
    const x=Math.min(...xs),y=Math.min(...ys)
    return [{title:key===base?t("基础范围","Base range"):key===active?t("技能范围","Skill range"):t("特性范围","Trait range"),points,
      view:[x,y,Math.max(...xs)-x+1,Math.max(...ys)-y+1].join(" ")}]
  })
})
</script>
<template>
  <button id="operatorInfo" :aria-label="t('干员详情','Operator details')" :title="t('干员详情','Operator details')" @click="show">ⓘ</button>
  <dialog ref="dialog" class="profile" @close="open=false" aria-labelledby="profileHeading">
    <header><h2 id="profileHeading">{{ nameOf(m.id) }}</h2><small>E{{ m.elite }} · Lv.{{ m.level }} · P{{ m.potential }}</small>
      <button @click="dialog?.close()" :aria-label="t('关闭','Close')">×</button></header>
    <div class="ranges">
      <figure v-for="g in grids" :key="g.title"><figcaption>{{ g.title }}</figcaption>
        <svg :viewBox="g.view" :aria-label="g.title" role="img">
          <rect v-for="[x,y] in g.points" :key="x+','+y" :x="x+.04" :y="-y+.04" width=".92" height=".92" fill="#91a9bc"/>
          <rect x=".04" y=".04" width=".92" height=".92" fill="#5de5cf"/>
          <path d="M.35 .23L.73 .5L.35 .77Z" fill="#142129"/>
        </svg>
      </figure>
    </div>
    <template v-if="info">
      <h3>{{ t("特性","Trait") }} <small v-if="trait.changed">{{ mod?.code }}</small></h3><p>{{ trait.text||"—" }}</p>
      <template v-for="(talent,i) in talents" :key="i">
        <h3>{{ talent?.name||t("天赋","Talent") }} <small v-if="talent.changed">{{ mod?.code }}</small></h3><p>{{ talent.text }}</p>
      </template>
      <template v-if="skill">
        <h3>S{{ m.skill }} · {{ skill.name }} · {{ m.skillLevel>7?"M"+(m.skillLevel-7):"Lv."+m.skillLevel }}</h3>
        <small class="skillFacts">{{ skillFacts.join(" · ") }}</small>
        <p>{{ skill.text }}</p>
      </template>
      <template v-if="mod">
        <h3>{{ mod.code }} · {{ mod.name }} · Lv.{{ m.moduleLevel }}</h3>
        <small class="moduleBonuses">{{ bonuses.join(" · ") }}</small>
        <p v-for="(effect,i) in additional" :key="i"><b v-if="effect?.name">{{ effect.name }} · </b>{{ effect?.text }}</p>
      </template>
    </template>
    <p v-else>—</p>
  </dialog>
</template>
<style scoped>
#operatorInfo{padding:0;width:26px;height:26px;margin-right:6px;align-self:center;color:var(--mint)}
.profile{margin:auto;width:min(520px,94vw);max-height:84dvh;overflow:auto;padding:0 20px 18px;color:white;background:var(--card);border:1px solid var(--line);border-radius:9px}
.profile::backdrop{background:#030a11aa}
header,.ranges{display:flex;gap:16px;align-items:center}
header{position:sticky;top:0;background:var(--card);padding:12px 0;border-bottom:1px solid var(--line)}
header button{margin-left:auto}
h3 small{border:1px solid currentColor;border-radius:3px;padding:1px 4px;font-size:11px}
.skillFacts,.moduleBonuses{color:var(--soft)}
h3{color:var(--mint);font-size:15px;margin:14px 0 4px}
p{white-space:pre-line;line-height:1.55;font-size:14px;margin:5px 0}
figure{margin:12px 0 0;flex:1;color:var(--soft);font-size:13px}
svg{width:100%;height:74px;margin-top:7px}
</style>
