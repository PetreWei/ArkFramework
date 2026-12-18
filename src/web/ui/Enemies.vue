<script setup lang="ts">
import {useInspection,type Handbook} from "./inspection"
import {computed,ref,type ObjectDirective} from "vue"
import {enemySpeed,type Intel,type EnemyDetails} from "./intel"
import type {Tactics} from "./tactics"
import {attribute,attackInterval,hitComparison,hitsToDefeat} from "./combatMath"
import {operatorStats} from "./operatorStats"
import {roster,t,nameOf,type Member} from "./roster"
const {data,ui,details,member,stats:stageStats}=defineProps<{member?:Member|null;stats?:Record<string,number>;details?:Record<string,EnemyDetails>;data:Intel;ui:Tactics;abilities:Record<string,string>}>()
const speed=computed(()=>{
  const value=enemySpeed(data.enemies[ui.filter],stageStats)
  return Number.isFinite(value)?Number(value.toFixed(4)):"—"
})
const emit=defineEmits<{timeline:[]}>()
const vEnemy:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) {roster.value.image(el,value,true)}
}
const handbook=useInspection<Handbook>(()=>data.enemies[ui.filter]?.id)
const extra=computed(()=>details?.[data.enemies[ui.filter]?.id])
const interval=computed(()=>{
  const v=extra.value?.values
  if(v&&v.baseAttackTime>0&&Number.isFinite(v.attackSpeed)&&extra.value?.applyWay!=="NONE")
    return Number(attackInterval(v.baseAttackTime,v.attackSpeed).toFixed(3))
})
const includeTrust=ref(true)
const countHits=ref(false)
const targetHp=computed(()=>Number(data.enemies[ui.filter]?.hp)*((stageStats?.max_hp??100)/100))
function estimate(damage:number){
  return countHits.value ? hitsToDefeat(targetHp.value,damage)??"—" : Number(damage.toFixed(2))
}
const hits=computed(()=>{
  const attack=member&&operatorStats(includeTrust.value?member:{...member,trust:0})?.[1]
  const enemy=data.enemies[ui.filter]
  if(!enemy||attack==null||!enemy.defense?.trim()||!enemy.resist?.trim())return
  const def=attribute(Number(enemy.defense),{factors:[(stageStats?.def??100)/100]})
  return hitComparison(attack,def,Number(enemy.resist))
})
const labels=computed<Record<string,string>>(()=>({
  applyWay:t("攻击方式","Attack type"),
  motion:t("移动方式","Movement"),
  notCountInTotal:t("不计入总数","Excluded from total"),
  isolateImmune:t("隔离","Isolation"),
  viewRadius:t("视野半径","View radius"),
  massLevel:t("重量","Weight"),
  baseAttackTime:t("基础攻击间隔","Base interval"),
  attackSpeed:t("攻击速度","ASPD"),
  blockVolume:t("阻挡需求","Block required"),
  rangeRadius:t("攻击半径","Radius"),
  lifePointReduce:t("目标损失","Life loss"),
  stunImmune:t("晕眩","Stun"),
  sleepImmune:t("沉睡","Sleep"),
  silenceImmune:t("沉默","Silence"),
  levitateImmune:t("浮空","Levitate"),
  frozenImmune:t("冻结","Freeze"),
  disarmedCombatImmune:t("缴械","Disarm"),
  fearedImmune:t("恐惧","Fear"),
  palsyImmune:t("麻痹","Paralysis"),
  attractImmune:t("吸引","Attract"),
  teleportImmune:t("传送","Teleport"),
  groundBoundImmune:t("地缚","Ground bind"),
  maxHp:t("生命","HP"),atk:t("攻击","ATK"),def:t("防御","DEF"),
  magicResistance:t("法抗","RES"),moveSpeed:t("移速","Speed")
}))
const traits=computed<Record<string,string>>(()=>({
  WALK:t("地面","Ground"),FLY:t("飞行","Flying"),
  MELEE:t("近战","Melee"),RANGED:t("远程","Ranged"),ALL:t("近远程","Melee and ranged"),NONE:t("无普攻","No basic attack"),
  PHYSIC:t("物理","Physical"),MAGIC:t("法术","Arts"),HEAL:t("治疗","Healing"),NO_DAMAGE:t("无伤害","No damage")
}))
function formatValue(value:number|boolean|string){
  if(typeof value==="boolean")return value?"✓":"—"
  return traits.value[value]??value
}
const stats=["massLevel","baseAttackTime","attackSpeed","rangeRadius","viewRadius","blockVolume","lifePointReduce"]
function choose(index:number) {
  ui.filter=ui.filter===index?-1:index
  ui.group="*"
  ui.selected=data.events.findIndex(e=>ui.filter<0 || e.enemy===ui.filter)
  ui.route=true
}
</script>
<template>
  <div id="enemies">
    <aside v-if="data.enemies[ui.filter]" class="enemyInfo">
      <div><strong>{{ data.enemies[ui.filter].name }}</strong> · {{ data.enemies[ui.filter].rank }}
        · Lv.{{ data.enemies[ui.filter].level }} · {{ t("法抗","RES") }} {{ data.enemies[ui.filter].resist }}
        · {{ t("移速","Speed") }} {{ speed }}
        <template v-if="extra">
          <div class="enemyTraits">
            <span v-if="extra.motion">{{ traits[extra.motion] }}</span>
            <span v-if="extra.applyWay">{{ traits[extra.applyWay] }}</span>
            <span v-if="extra.damage?.length" :title="t('图鉴伤害类型','Handbook damage types')">{{ extra.damage.map(formatValue).join(" / ") }}</span>
            <span v-if="extra.notCountInTotal">{{ labels.notCountInTotal }}</span>
          </div>
          <div class="enemyStats">
            <span v-if="interval!=null&&interval!==extra.values.baseAttackTime">{{ t("攻击间隔","Attack interval") }} <b>{{interval}}s</b></span>
            <template v-for="key in stats" :key="key">
              <span v-if="extra.values[key]!=null&&extra.values[key]>=0">{{ labels[key] }} <b>{{ extra.values[key] }}{{ key==='baseAttackTime'?'s':'' }}</b></span>
            </template>
          </div>
          <div v-if="extra.immune.length">{{ t("免疫","Immunities") }} · {{ extra.immune.map(k=>labels[k]||k).join(" / ") }}</div>
          <div v-if="Object.keys(extra.changes).length" class="enemyChanges">{{ t("关卡修正","Stage changes") }} ·
            <span v-for="([from,to],key) in extra.changes" :key="key">{{ labels[key]||key }} {{ formatValue(from) }} → {{ formatValue(to) }} </span>
          </div>
        </template>
        <div v-if="member&&hits" class="enemyStats hitComparison" :title="t('按面板攻击力分别估算，不含天赋、技能和战斗增益','Separate estimates using panel ATK. Excludes talents, skills and combat buffs.')">
          <span>{{nameOf(member.id)}} · {{countHits?t("预计命中次数","Estimated hits"):t("单次伤害对比","Damage per hit")}} ≈</span>
          <label :title="t('仅切换伤害预览，不改变编队信赖','Only changes this preview. Squad trust stays unchanged.')"><input type="checkbox" v-model="includeTrust"> {{t("计入信赖","Include trust")}}</label>
          <span>{{t("物理","Physical")}} <b>{{estimate(hits.physical)}}</b></span>
          <span>{{t("法术","Arts")}} <b>{{estimate(hits.arts)}}</b></span>
          <span>{{t("真实","True")}} <b>{{estimate(hits.trueDamage)}}</b></span>
          <label :title="t('按满血和固定伤害估算，不含护盾、回复和转阶段','Assumes full HP and identical hits. Excludes shields, healing and phase changes.')"><input type="checkbox" v-model="countHits"> {{t("按次数显示","Show hit count")}}</label>
        </div>
        <template v-if="handbook?.parts.length">
          <div v-for="(part,i) in handbook.parts" :key="i" :class="part.title?'phaseHeading':'abilityLine'">{{ part.text }}</div>
        </template>
        <p v-else-if="abilities[data.enemies[ui.filter].id]">{{ abilities[data.enemies[ui.filter].id] }}</p>
        <p v-if="handbook?.text">{{ handbook.text }}</p>
      </div>
      <button @click="emit('timeline')">{{ t("时间轴","Timeline") }} →</button>
    </aside>
    <div class="table">
      <div class="line labels">
        <button id="all" :class="{on:ui.filter<0}" :aria-pressed="ui.filter<0" @click="choose(-1)">{{ t("全部敌人","All enemies") }}</button>
        <span>{{ t("生命","HP") }}</span><span>{{ t("攻击","ATK") }}</span>
        <span>{{ t("防御","DEF") }}</span><span>{{ t("数量","Qty") }}</span>
      </div>
      <p v-if="!data.enemies.length">{{ t("无敌人数据","No enemy data") }}</p>
      <button v-for="(e,i) in data.enemies" :key="e.id" class="line" :class="{on:i===ui.filter}"
        :aria-pressed="i===ui.filter" @click="choose(i)"
        :title="e.id+' · RES '+e.resist+' · '+t('分支','Branch')+' '+e.branchCount">
        <span class="flex"><img v-enemy="e.id" alt=""><span>{{ e.name || e.id }}
        </span></span>
        <span>{{ e.hp }}</span><span>{{ e.attack }}</span><span>{{ e.defense }}</span>
        <b>{{ e.count }}{{ e.branchCount?" +"+e.branchCount:"" }}</b>
      </button>
    </div>
  </div>
</template>
<style>
.phaseHeading{font-weight:700;color:var(--mint);margin-top:10px}
.abilityLine{line-height:1.5;font-size:14px;margin-top:4px;white-space:pre-line}
.enemyTraits{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
.enemyTraits span{font-size:12px;padding:2px 7px;border:1px solid #496172;border-radius:4px;color:#c6deeb}
.enemyStats{display:flex;flex-wrap:wrap;gap:4px 16px;color:var(--soft);margin-block:6px}
.enemyStats b{color:white}
.hitComparison label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}
.hitComparison input{margin:0;width:1em;height:1em;min-height:0;accent-color:var(--mint)}
.enemyChanges{color:#ffd071}
.enemyInfo{max-height:45%;overflow:auto;display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 16px;background:#1a2b35}
.enemyInfo p{white-space:pre-line;color:var(--soft);max-height:9em;overflow:auto;line-height:1.5;margin:.5em 0 0}
.enemyInfo button{white-space:nowrap}
#enemies .line.on {background-color:#63e6cf0d}
</style>
