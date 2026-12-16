<script setup lang="ts">
import {computed,ref,inject,type Ref} from "vue"
import {t,nameOf,roster,type Member} from "./roster"
import {useInspection,type Effect,type Profile} from "./inspection"
import type {RangeTable} from "./intel"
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
const grids=computed(()=>{
  const unit=ranges.value?.units[m.id]
  if(!unit)return []
  const base=unit.phases[m.elite],active=unit.skills?.[m.skill-1]?.[m.skillLevel-1]
  return [...new Set([base,active])].flatMap(key=>{
    const points=key?ranges.value?.ranges[key]:undefined
    if(!points?.length)return []
    const xs=[0,...points.map(p=>p[0])],ys=[0,...points.map(p=>-p[1])]
    const x=Math.min(...xs),y=Math.min(...ys)
    return [{title:key===base?t("基础范围","Base range"):t("技能范围","Skill range"),points,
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
      <h3>{{ t("特性","Trait") }}</h3><p>{{ best(info.traits)?.text||info.text||"—" }}</p>
      <template v-for="talent in info.talents.map(best).filter(Boolean)" :key="talent?.name">
        <h3>{{ talent?.name||t("天赋","Talent") }}</h3><p>{{ talent?.text }}</p>
      </template>
      <template v-if="skill">
        <h3>S{{ m.skill }} · {{ skill.name }} · {{ m.skillLevel>7?"M"+(m.skillLevel-7):"Lv."+m.skillLevel }}</h3>
        <small>SP {{ skill.initial }} / {{ skill.sp }} <template v-if="skill.duration>0"> · {{ skill.duration }}s</template></small>
        <p>{{ skill.text }}</p>
      </template>
      <template v-if="mod">
        <h3>{{ mod.code }} · {{ mod.name }} · Lv.{{ m.moduleLevel }}</h3>
        <p v-for="(effect,i) in info.modules[m.module]?.[m.moduleLevel-1]?.map(best).filter(Boolean)" :key="i"><b v-if="effect?.name">{{ effect.name }} · </b>{{ effect?.text }}</p>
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
h3{color:var(--mint);font-size:15px;margin:14px 0 4px}
p{white-space:pre-line;line-height:1.55;font-size:14px;margin:5px 0}
figure{margin:12px 0 0;flex:1;color:var(--soft);font-size:13px}
svg{width:100%;height:74px;margin-top:7px}
</style>
