<script setup lang="ts">
import {computed,reactive,ref} from "vue"
import {t,nameOf,type Member} from "../squad/roster"
import {operatorStats} from "../squad/operatorStats"
import {stackedAttribute,hitComparison,impact,healing} from "./combatMath"
import type {Intel} from "./intel"

const {member,enemy,stats}=defineProps<{member:Member;enemy:Intel["enemies"][number];stats?:Record<string,number>}>()
const includeTrust=ref(true),countHits=ref(false)
const defaults={flat:0,rate:0,finalFlat:0,scale:100,armor:0,armorPct:0,arts:0,artsPct:0,reduction:0,vulnerable:0,barrier:0,guards:0}
const m=reactive({...defaults})
type Key=keyof typeof defaults
const fields=computed<[Key,string,number,number][]>(()=>[
  ["flat",t("攻击加算","Flat ATK"),-99999,99999],
  ["rate",t("攻击加成","ATK bonus")+" %",-100,9999],
  ["finalFlat",t("最终加算","Final flat ATK"),-99999,99999],
  ["scale",t("攻击倍率","ATK scale")+" %",0,9999],
  ["armor",t("物理穿透","DEF ignore"),0,99999],
  ["armorPct",t("物理穿透","DEF ignore")+" %",0,100],
  ["arts",t("法术穿透","RES ignore"),0,999],
  ["artsPct",t("法术穿透","RES ignore")+" %",0,100],
  ["reduction",t("物法减伤","Phys/Arts reduction")+" %",0,100],
  ["vulnerable",t("物法易伤","Phys/Arts vulnerability")+" %",0,999],
  ["barrier",t("屏障值","Barrier HP"),0,99999999],
  ["guards",t("抵挡次数","Guard charges"),0,999]
])
const valid=computed(()=>fields.value.every(([key,,min,max])=>Number.isFinite(m[key])&&m[key]>=min&&m[key]<=max)&&Number.isInteger(m.guards))
const changed=computed(()=>fields.value.some(([key])=>m[key]!==defaults[key]))
const types=computed(()=>[t("物理","Physical"),t("法术","Arts"),t("真实","True")])
const result=computed(()=>{
  const panel=operatorStats(includeTrust.value?member:{...member,trust:0})
  if(!valid.value||!panel||!enemy.defense?.trim()||!enemy.resist?.trim())return
  const atk=stackedAttribute(panel[1],[{flat:m.flat,rate:m.rate/100},{finalFlat:m.finalFlat}])
  const scale=m.scale/100
  const hits=hitComparison(atk,Number(enemy.defense)*(stats?.def??100)/100,Number(enemy.resist),{
    scale,armorPen:{flat:m.armor,fraction:m.armorPct/100},artsPen:{flat:m.arts,fraction:m.artsPct/100}
  })
  if(!hits)return
  const hp=Number(enemy.hp)*(stats?.max_hp??100)/100
  const values=[hits.physical,hits.arts,hits.trueDamage].map((damage,i)=>impact(damage,hp,{
    multipliers:i===2?[]:[1-m.reduction/100,1+m.vulnerable/100],barrier:m.barrier,guards:m.guards
  }))
  return {values,heal:healing(atk,scale)?.total}
})
function display(value?:number){return value==null?"—":Number(value.toFixed(2))}
</script>
<template>
  <div class="enemyStats hitComparison" :title="t('按面板攻击力分别估算，不含天赋、技能和战斗增益','Separate estimates using panel ATK. Excludes talents, skills and combat buffs.')">
    <span>{{nameOf(member.id)}} · {{countHits?t("预计命中次数","Estimated hits"):t("单次伤害对比","Damage per hit")}} ≈</span>
    <label><input type="checkbox" v-model="includeTrust"> {{t("计入信赖","Include trust")}}</label>
    <span v-for="(label,i) in types" :key="i">{{label}} <b>{{display(countHits?result?.values[i]?.count:result?.values[i]?.perHit)}}</b></span>
    <label><input type="checkbox" v-model="countHits"> {{t("按次数显示","Show hit count")}}</label>
  </div>
  <details class="scenario">
    <summary>{{t("试算","Scenario")}}{{changed?" •":""}}</summary>
    <small>{{t("仅试算，不改变战斗。按固定伤害、无回复和无转阶段计算。","Preview only. Assumes identical hits, no healing or phase changes.")}}</small>
    <div class="inputs">
      <label v-for="[key,label,min,max] in fields" :key="key">{{label}}
        <input type="number" v-model.number="m[key]" :min="min" :max="max" :step="key==='guards'?1:'any'" required>
      </label>
    </div>
    <div class="enemyStats">
      <span>{{t("首次扣血","First HP loss")}}</span>
      <span v-for="(label,i) in types" :key="i">{{label}} <b>{{display(result?.values[i]?.loss)}}</b></span>
      <span>{{t("基础治疗","Base healing")}} <b>{{display(result?.heal)}}</b></span>
      <button type="button" @click="Object.assign(m,defaults)">{{t("重置","Reset")}}</button>
    </div>
  </details>
</template>
<style scoped>
summary{cursor:pointer;color:var(--mint);width:fit-content}
.inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;margin:8px 0}
.inputs label{display:grid;gap:3px;font-size:13px;color:var(--soft)}
.inputs input{width:100%;min-width:0}
.inputs input:invalid{border-color:#ff856b}
.enemyStats{align-items:center}
</style>
