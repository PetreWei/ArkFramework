<script setup lang="ts">
import OperatorStats from "./OperatorStats.vue"
import SkillBadge from "./SkillBadge.vue"
import ModuleBadge from "./ModuleBadge.vue"
import {computed} from "vue"
import {roster as r,t,nameOf} from "./roster"

const m = computed(() => r.value.member!)
const op = computed(() => r.value.training[m.value.id])
const skill=computed(()=>op.value.skills[m.value.skill-1])
const mod=computed(()=>op.value.modules.find(x=>x.id===m.value.module))
const original=computed(()=>{
  const badge=r.value.ops.find(o=>o.id===m.value.id)?.badgeName
  return badge ? equipmentLabel(t("ORIGINAL","Original"),badge) : ""
})
const limits = computed(() => r.value.limits!)
function equipmentLabel(code:string,name?:string) {
  return name && name!==code ? code+" · "+name : code
}
function gate(item:{gate:[number,number]}) {
  return r.value.unlocked(m.value,item.gate) ? "" : " · E"+item.gate[0]+" Lv."+item.gate[1]
}
function change(e:Event) {
  const el = e.target as HTMLSelectElement
  const key = el.id.slice(5) as keyof typeof m.value
  if (key === "id") r.value.edit(el.value)
  else r.value.updateBuild(key,el.value)
}
</script>
<template>
  <template v-if="m">
    <OperatorStats :member="m"/>
    <div id="training" @change="change">
      <label>{{ t("配置干员","Operator") }}
        <select id="edit-id" :title="nameOf(m.id)" :value="m.id" :disabled="r.team.length===1">
          <option v-for="id in r.team" :value="id" :key="id">{{ nameOf(id) }}</option>
        </select>
      </label>
      <label>{{ t("精英化","Elite") }}
        <select id="edit-elite" :value="m.elite" :disabled="op.levels.length===1">
          <option v-for="(_,i) in op.levels" :key="i" :value="i">E{{ i }}</option>
        </select>
      </label>
      <label>{{ t("等级","Level") }}
        <select id="edit-level" :value="m.level" :disabled="op.levels[m.elite]===1">
          <option v-for="n in op.levels[m.elite]" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
      <label>{{ t("潜能","Potential") }}
        <select id="edit-potential" :value="m.potential"><option v-for="n in 6" :key="n" :value="n">{{ n }}</option></select>
      </label>
      <label>{{ t("信赖度","Trust") }}
        <select id="edit-trust" :value="m.trust??200">
          <option v-for="n in 201" :key="n" :value="n-1">{{ n-1 }}%</option>
        </select>
      </label>
      <div v-if="limits.cap || op.modules.length || original" class="equipmentRow">
        <label v-if="limits.cap">{{ t("技能","Skill") }}
          <span class="equipment"><SkillBadge :id="m.id"/>
            <select id="edit-skill" :title='m.skill ? equipmentLabel("S"+m.skill,skill?.name) : ""' :value="m.skill">
                <option v-for="(s,i) in op.skills" :key="i" :value="i+1" :disabled="!!gate(s)">{{ equipmentLabel("S"+(i+1),s.name) }}{{ gate(s) }}</option>
            </select>
          </span>
        </label>
        <select v-if="limits.cap" :aria-label="t('技能等级','Skill rank')" id="edit-skillLevel" :value="m.skillLevel" :disabled="limits.cap===1">
          <option v-for="n in limits.cap" :key="n" :value="n">{{ n > 7 ? "M"+(n-7) : n }}</option>
        </select>
        <label v-if="op.modules.length || original" :class="{unranked:!limits.max}">{{ t("模组","Module") }}
          <span class="equipment">
            <img v-if="original && !m.module" class="originalBadge" src="./original-module.png" alt="">
            <ModuleBadge v-else :id="m.id"/>
            <select id="edit-module" :title="mod ? equipmentLabel(mod.code,mod.name) : original" :value="m.module" :disabled="!op.modules.length">
              <option value="">{{ original || t("无","None") }}</option>
              <option v-for="x in op.modules" :key="x.id" :value="x.id" :disabled="!!gate(x)">{{ equipmentLabel(x.code,x.name) }}{{ gate(x) }}</option>
            </select>
          </span>
        </label>
        <select v-if="limits.max" :aria-label="t('模组等级','Module rank')" id="edit-moduleLevel" :value="m.moduleLevel" :disabled="limits.max===1">
          <option v-for="n in limits.max" :key="n" :value="n">{{ n }}</option>
        </select>
      </div>
    </div>
  </template>
</template>

<style scoped>
#training #edit-id{font-weight:600}
#training #edit-trust{padding-inline:5px 2px}
#training:not([hidden]){grid-template-columns:minmax(0,2fr) repeat(4,minmax(0,1fr));padding:9px 12px;gap:8px}
.equipmentRow{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) 56px minmax(0,1.12fr) 48px;gap:inherit;align-items:end}
.equipmentRow:not(:has(#edit-module)){grid-template-columns:minmax(0,1fr) 56px}
.unranked{grid-column:span 2}
.originalBadge{width:22px;height:22px;margin:3px;object-fit:contain}
#training #edit-module:disabled{opacity:1;appearance:none}
.equipment{display:flex;align-items:center;gap:5px;margin-top:4px}
#training .equipmentRow select{font-size:12px;padding-inline:5px 1px}
#training .equipment select{margin-top:0}
.equipment :deep(.skillBadge),.equipment :deep(.moduleBadge){position:relative;inset:auto;width:28px;flex:none}
.equipment :deep(.moduleBadge){width:32px;height:28px;aspect-ratio:auto}
@media(min-width:901px) and (max-height:820px){
 #edit-id,#training select{padding-block:4px}
 #training:not([hidden]){gap:4px;padding-block:5px}
}
@media(max-width:520px){
 #training:not([hidden]){grid-template-columns:repeat(2,minmax(0,1fr))}
 #training label:has(#edit-id){grid-column:1/-1}
 .equipmentRow{grid-template-columns:minmax(0,1fr) 56px}
}
</style>
