<script setup lang="ts">
import SkillBadge from "./SkillBadge.vue"
import ModuleBadge from "./ModuleBadge.vue"
import {computed,ref} from "vue"
import {roster as r,t,preferences as pref,nameOf} from "./roster"

const expanded=ref(true)
const m = computed(() => r.value.member!)
const op = computed(() => r.value.training[m.value.id])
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
function apply(action:string) { r.value.applyTraining(action,pref.skill,pref.module,pref.potential) }
</script>
<template>
  <template v-if="m">
    <div class="trainingHead">
      <select id="edit-id" :aria-label="t('配置干员','Operator')" :title="nameOf(m.id)" :value="m.id" @change="change" :disabled="r.team.length===1">
        <option v-for="id in r.team" :value="id" :key="id">{{ nameOf(id) }}</option>
      </select>
      <small v-if="!expanded">E{{ m.elite }} · Lv.{{ m.level }} · P{{ m.potential }}</small>
      <button class="trainingToggle" :aria-label="t('配置干员','Operator')" :aria-expanded="expanded" @click="expanded=!expanded">{{ expanded?"−":"＋" }}</button>
    </div>
    <div v-if="expanded" id="training" @change="change">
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
      <label class="equipment" v-if="op.skills.length">{{ t("技能","Skill") }}
        <span><SkillBadge :id="m.id"/>
        <select id="edit-skill" :value="m.skill">
          <option value="0">{{ t("无","None") }}</option>
          <option v-for="(s,i) in op.skills" :key="i" :value="i+1" :disabled="!!gate(s)">S{{ i+1 }}{{ s.name && s.name!=="S"+(i+1) ? " · "+s.name : "" }}{{ gate(s) }}</option>
        </select></span>
      </label>
      <label v-if="limits.cap">{{ t("技能等级","Skill rank") }}
        <select id="edit-skillLevel" :value="m.skillLevel" :disabled="limits.cap===1">
          <option v-for="n in limits.cap" :key="n" :value="n">{{ n>7?t("专精 ","M")+(n-7):n }}</option>
        </select>
      </label>
      <label class="equipment" v-if="op.modules.length">{{ t("模组","Module") }}
        <span><ModuleBadge :id="m.id"/>
        <select id="edit-module" :value="m.module" :title="op.modules.find(x=>x.id===m.module)?.name">
          <option value="">{{ t("无","None") }}</option>
          <option v-for="x in op.modules" :key="x.id" :value="x.id" :disabled="!!gate(x)">{{ x.code }}{{ x.name && x.name!==x.code ? " · "+x.name : "" }}{{ gate(x) }}</option>
        </select></span>
      </label>
      <label v-if="limits.max">{{ t("模组等级","Module rank") }}
        <select id="edit-moduleLevel" :value="m.moduleLevel" :disabled="limits.max===1">
          <option v-for="n in limits.max" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
    </div>
    <div v-if="expanded" id="trainingTools">
      <button id="maxLevel" @click="apply('level')">{{ t("精英满级","Max level") }}</button>
      <button id="maxMember" @click="apply('member')">{{ t("满练度","Max build") }}</button>
      <button id="maxSquad" :disabled="!r.canSave" @click="apply('all')">{{ t("全队满练度","Max squad") }}</button>
      <button v-if="r.canRedo" id="redoTraining" @click="apply('redo')">{{ t("重做","Redo") }}</button>
      <button v-if="r.canUndo" id="undoTraining" @click="apply('undo')">{{ t("撤销","Undo") }}</button>
      <details><summary>{{ t("批量调整与满练度偏好","Batch & build preferences") }}</summary>
        <select id="preferredSkill" v-model="pref.skill" :aria-label="t('优先技能','Preferred skill')">
          <option value="">{{ t("保留技能，默认末项","Keep skill or last") }}</option>
          <option v-for="i in 3" :value="String(i)" :key="i">S{{ i }}</option>
        </select>
        <select id="preferredModule" v-model="pref.module" :aria-label="t('优先模组','Preferred module')">
          <option value="">{{ t("保留模组，默认首项","Keep module or first") }}</option>
          <option>X</option><option>Y</option><option>Z</option><option value="none">{{ t("不装备","Unequip") }}</option>
        </select>
        <button :disabled="!r.canSave||(!pref.skill&&!pref.module)" @click="apply('equipment')">{{ t("仅切换全队已解锁技能与模组","Switch unlocked skills and modules") }}</button>
        <select v-model.number="pref.potential" :aria-label="t('全队潜能','Squad potential')">
          <option v-for="n in 6" :key="n" :value="n">{{ t("潜能 ","P") }}{{ n }}</option>
        </select>
        <button :disabled="!r.canSave" @click="apply('potential')">{{ t("应用全队潜能","Set squad potential") }}</button>
      </details>
    </div>
  </template>
</template>

<style scoped>
.trainingHead{display:flex;align-items:center;gap:8px;padding:5px 12px;background:#20303b}
.trainingHead small{color:var(--soft)}
#edit-id{flex:1;min-width:0;font-size:16px;font-weight:600;color:white;background-color:transparent;border-color:transparent;padding-left:0}
#edit-id option{background:#152330}
#edit-id:hover:not(:disabled){border-color:var(--mint)}
.trainingToggle{padding:4px 9px;color:var(--mint)}
#training:not([hidden]){grid-template-columns:repeat(3,minmax(0,1fr));padding:9px 12px;gap:8px}
.equipment{grid-column:1 / span 2}
.equipment>span{display:flex;align-items:center;gap:6px;margin-top:4px}
#training .equipment select{margin:0;flex:1}
.equipment :deep(.skillBadge),.equipment :deep(.moduleBadge){position:relative;inset:auto;width:28px;flex:none}
.equipment :deep(.moduleBadge){width:42px;height:30px;aspect-ratio:auto}
@media(min-width:901px) and (max-height:820px){
 .trainingHead{padding-block:3px}
 #edit-id,#training select{padding-block:4px}
 #training:not([hidden]){gap:4px;padding-block:5px}
}
</style>
