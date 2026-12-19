<script setup lang="ts">
import OperatorStats from "./OperatorStats.vue"
import SkillBadge from "../../components/SkillBadge.vue"
import ModuleBadge from "../../components/ModuleBadge.vue"
import {computed} from "vue"
import {roster as r,t,nameOf,type Member} from "./roster"

const {fixed,preset,index}=defineProps<{fixed?:Member;preset?:string[];index?:number}>()
const emit=defineEmits<{inspect:[number]}>()
const m = computed(() => fixed ?? r.value.member!)
const fields=computed(()=>[
  ["elite",t("精英化","Elite"),"E"+m.value.elite],
  ["level",t("等级","Level"),m.value.level],
  ["potential",t("潜能","Potential"),m.value.potential],
  ["trust",t("信赖度","Trust"),m.value.trust+"%"]
])
const op = computed(() => r.value.training[m.value.id])
const alternatives=computed(()=>{
  const category=r.value.ops.find(o=>o.id===m.value.id)?.category
  const branch=op.value?.branchId||op.value?.branch
  const groups=[{label:t("同分支","Same branch"),ids:[] as string[]},{label:t("同职业","Same class"),ids:[] as string[]}]
  for(const o of r.value.ops){
    const meta=r.value.training[o.id]
    if(!meta||o.category!==category||r.value.team.includes(o.id))continue
    groups[branch&&branch===(meta.branchId||meta.branch)?0:1].ids.push(o.id)
  }
  return groups.filter(g=>g.ids.length)
})
function replace(e:Event){
  const select=e.target as HTMLSelectElement
  if(select.value)r.value.replaceMember(m.value.id,select.value)
  select.value=""
}
const skill=computed(()=>op.value?.skills[m.value.skill-1])
const mod=computed(()=>op.value?.modules.find(x=>x.id===m.value.module))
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
    <div v-if="fixed && preset" id="training" class="fixed">
      <label>{{ t("配置干员","Operator") }}
        <select id="inspect-id" :value="index" :disabled="preset.length===1"
          @change="emit('inspect',Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(id,i) in preset" :key="i" :value="i">{{ nameOf(id) }}</option>
        </select>
      </label>
      <label v-for="[key,label,value] in fields" :key="key">{{ label }}
        <output :id="'inspect-'+key">{{ value }}</output>
      </label>
      <div class="equipmentRow">
        <label>{{ t("技能","Skill") }}
          <span class="equipment">
            <SkillBadge :id="m.id" :fixed-skill="m.skill"/>
            <output id="inspect-skill">{{ m.skill ? equipmentLabel("S"+m.skill,skill?.name) : t("无","None") }}</output>
          </span>
        </label>
        <output :aria-label="t('技能等级','Skill rank')" id="inspect-skillLevel">{{ m.skillLevel>7 ? "M"+(m.skillLevel-7) : m.skillLevel || "—" }}</output>
        <label>{{ t("模组","Module") }}
          <span class="equipment">
            <ModuleBadge v-if="mod" :id="m.id" :fixed="fixed"/>
            <img v-else-if="original && !m.module" class="originalBadge" src="../../components/original-module.png" alt="">
            <output id="inspect-module">{{ mod ? equipmentLabel(mod.code,mod.name) : m.module || original || t("无","None") }}</output>
          </span>
        </label>
        <output :aria-label="t('模组等级','Module rank')" id="inspect-moduleLevel">{{ m.moduleLevel || "—" }}</output>
      </div>
    </div>
    <div v-else id="training" @change="change">
      <div class="memberPick"><label>{{ t("配置干员","Operator") }}
        <select id="edit-id" :title="nameOf(m.id)" :value="m.id" :disabled="r.team.length===1">
          <option v-for="id in r.team" :value="id" :key="id">{{ nameOf(id) }}</option>
        </select>
      </label>
      <select class="replace" :aria-label="t('快速替换','Quick replace')" :title="t('快速替换','Quick replace')" @change.stop="replace">
        <option value="" disabled selected>⇄</option>
        <optgroup v-for="group in alternatives" :key="group.label" :label="group.label">
          <option v-for="id in group.ids" :key="id" :value="id">{{nameOf(id)}}</option>
        </optgroup>
      </select></div>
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
            <img v-if="original && !m.module" class="originalBadge" src="../../components/original-module.png" alt="">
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
.fixed output{display:flex;align-items:center;min-height:32px;margin-top:4px;padding:5px 7px;background:var(--card);border-radius:4px;color:white;overflow-wrap:anywhere}
.fixed .equipment output{flex:1;margin:0}
.fixed .equipmentRow:has(#inspect-module){grid-template-columns:minmax(0,1fr) 44px minmax(0,1fr) 36px}
.fixed .equipmentRow>output{justify-content:center;align-self:stretch;margin-top:22px}
#training #inspect-id{color:var(--mint);font-weight:600}
@media(max-width:980px){.fixed .equipmentRow:has(#inspect-module){grid-template-columns:minmax(0,1fr) 44px}}

.memberPick{display:grid;grid-template-columns:minmax(0,1fr) 38px;gap:4px;align-items:end}
#training .memberPick label{min-width:0;grid-column:1}
#training .replace{appearance:none;text-align:center;padding-inline:2px;cursor:pointer}
#training #edit-id{font-weight:600}
#training #edit-trust{padding-inline:5px 2px}
#training:not([hidden]){grid-template-columns:minmax(0,2fr) repeat(4,minmax(0,1fr));padding:9px 12px;gap:8px}
.equipmentRow{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) 56px minmax(0,1.12fr) 48px;gap:inherit;align-items:end}
.equipmentRow:not(:has(#edit-module,#inspect-module)){grid-template-columns:minmax(0,1fr) 56px}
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
 #training .memberPick{grid-column:1/-1}
 .equipmentRow{grid-template-columns:minmax(0,1fr) 56px}
}
</style>
