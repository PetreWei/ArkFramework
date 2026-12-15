<script setup lang="ts">
import SkillBadge from "./SkillBadge.vue"
import ModuleBadge from "./ModuleBadge.vue"
import {computed} from "vue"
import {roster as r,t,nameOf} from "./roster"

const m = computed(() => r.value.member!)
const op = computed(() => r.value.training[m.value.id])
const skill=computed(()=>op.value.skills[m.value.skill-1])
const mod=computed(()=>op.value.modules.find(x=>x.id===m.value.module))
const limits = computed(() => r.value.limits!)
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
      <label class="equipment" v-if="op.skills.length" for="edit-skill">
        <span class="equipmentInfo"><SkillBadge :id="m.id"/>
          <span class="equipmentName" aria-live="polite">{{ skill?.name && skill.name!=="S"+m.skill ? skill.name : "" }}</span>
        </span>
      </label>
      <label v-if="op.skills.length" class="equipmentCode">{{ t("技能","Skill") }}
        <select id="edit-skill" :value="m.skill">
          <option value="0">{{ t("无","None") }}</option>
          <option v-for="(s,i) in op.skills" :key="i" :value="i+1" :disabled="!!gate(s)">S{{ i+1 }}{{ gate(s) }}</option>
        </select>
      </label>
      <label v-if="limits.cap">{{ t("技能等级","Skill rank") }}
        <select id="edit-skillLevel" :value="m.skillLevel" :disabled="limits.cap===1">
          <option v-for="n in limits.cap" :key="n" :value="n">{{ n>7?t("专精 ","M")+(n-7):n }}</option>
        </select>
      </label>
      <label class="equipment" v-if="op.modules.length" for="edit-module">
        <span class="equipmentInfo"><ModuleBadge :id="m.id"/>
          <span class="equipmentName" aria-live="polite">{{ mod?.name && mod.name!==mod.code ? mod.name : "" }}</span>
        </span>
      </label>
      <label v-if="op.modules.length" class="equipmentCode">{{ t("模组","Module") }}
        <select id="edit-module" :value="m.module">
          <option value="">{{ t("无","None") }}</option>
          <option v-for="x in op.modules" :key="x.id" :value="x.id" :disabled="!!gate(x)">{{ x.code }}{{ gate(x) }}</option>
        </select>
      </label>
      <label v-if="limits.max">{{ t("模组等级","Module rank") }}
        <select id="edit-moduleLevel" :value="m.moduleLevel" :disabled="limits.max===1">
          <option v-for="n in limits.max" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
    </div>
  </template>
</template>

<style scoped>
#training #edit-id{font-weight:600}
#training:not([hidden]){grid-template-columns:minmax(0,2fr) repeat(3,minmax(0,1fr));padding:9px 12px;gap:8px}
.equipment{grid-column:1 / span 2;cursor:pointer}
.equipmentInfo{display:flex;align-items:center;gap:8px;min-height:34px}
.equipmentName{color:white;font-size:14px;line-height:1.25;overflow-wrap:anywhere}
#training .equipmentCode select{padding-left:7px;padding-right:24px}
.equipment :deep(.skillBadge),.equipment :deep(.moduleBadge){position:relative;inset:auto;width:28px;flex:none}
.equipment :deep(.moduleBadge){width:42px;height:30px;aspect-ratio:auto}
@media(min-width:901px) and (max-height:820px){
 .equipmentInfo{min-height:30px}
 #edit-id,#training select{padding-block:4px}
 #training:not([hidden]){gap:4px;padding-block:5px}
}
@media(max-width:520px){
 #training:not([hidden]){grid-template-columns:repeat(2,minmax(0,1fr))}
 .equipmentInfo{min-height:0}
}
</style>
