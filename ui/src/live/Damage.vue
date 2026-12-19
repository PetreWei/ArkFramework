<script setup lang="ts">
import { computed, watch, ref, type ObjectDirective } from "vue"
import {report,formats} from "../history/report"
import { healing,breakdown,plot, enemyStats, rate, total, type Meter, type AnalysisView } from "./metrics"

const {view,m}=defineProps<{view:AnalysisView;m:Meter}>()
import {t} from "../i18n/i18n"
import {preferences} from "../app/stores"
const formatter=computed(()=>new Intl.NumberFormat(preferences.locale,{maximumFractionDigits:2}))
const num=(n?:number)=>n!=null && Number.isFinite(n) && n>=0?formatter.value.format(n):"—"
const sum=computed(()=>total(m))
const mix=computed(()=>breakdown(m))
const actor=ref("")
const axis=ref<SVGSVGElement>()
const second=ref<number|null>(null)
const hps=ref(false)
const healed=computed(()=>healing(m))
const sources=computed(()=>hps.value?m.operatorHealingSeries:m.operatorSeries)
watch(()=>m,()=>{if(!m.healingSeries?.length)hps.value=false})
watch(sources,()=>{if(!sources.value?.[actor.value])actor.value=""})
const chart=computed(()=>plot({...m,series:actor.value?sources.value?.[actor.value]:hps.value?m.healingSeries:m.series}))
const events=computed(()=>m.timeline?.filter((p,i,list)=>!i || p.slice(2).some((v,k)=>v!==list[i-1][k+2]))||[])
const point=computed(()=>m.timeline?.find(p=>p[0]===second.value))
function hover(e:PointerEvent) {
  const rect=axis.value!.getBoundingClientRect()
  second.value=Math.max(0,Math.min(Math.ceil(m.elapsed)-1,Math.floor((e.clientX-rect.left)/rect.width*Math.ceil(m.elapsed))))
}

const metrics=computed(()=>{
  const hud=m.hud||{}
  const {done,estimate,measured}=enemyStats(m,view.history ? undefined : view.count)
  return [
    [t("游戏时间","Duration"),num(m.elapsed)+" s"],
    ...view.history?[]:[
      [t("部署费用","DP"),num(hud.dp)],
      [t("生命值","Life"),num(hud.life)],
      [t("剩余部署位","Free slots"),num(hud.slots)],
      [t("近 5 秒 DPS","5s DPS"),num(m.recent)]
    ],
    ...(done || (hud.remaining != null && hud.remaining >= 0) ? [
      [done?t("敌方进度 · 含漏怪","Progress incl. leaks"):t("剩余敌人","Enemies left"),done||num(hud.remaining)]
    ] : []),
    ...(measured ? [
      [t("有效击杀","Valid kills"),num(measured.kills)],
      [t("有效漏怪","Valid leaks"),num(measured.leaks)]
    ] : estimate ? [
      [t("击杀 · 估算","Kills · est."),num(estimate.kills)],
      [t("漏怪 · 估算","Leaks · est."),num(estimate.leaks)]
    ] : []),
    [t("总伤害","Damage"),num(sum.value)],
    [t("全队 DPS","Team DPS"),num(rate(sum.value,m.elapsed))],
    [t("治疗量","Healing"),num(healed.value)],["HPS",num(rate(healed.value??NaN,m.elapsed))]
  ]
})
const headers=computed(()=>[t("干员","Operator"),t("伤害","Damage"),"DPS",t("物理","Physical"),
  t("法术","Arts"),t("真实","True"),t("元素","Elemental"),t("治疗量","Healing"),t("占比","Share"),"HPS",t("治疗占比","Heal share")])
const column=ref(1),descending=ref(true)
function sort(index:number) {
  descending.value=column.value===index?!descending.value:index!==0
  column.value=index
}
const rows=computed(()=>m.rows.map(r=>({
  id:r.id,name:view.name(r.id),
  cells:[r.actual,rate(r.actual,m.elapsed),...Array.from({length:4},(_,i)=>r.types?.[i]??0),r.healing??-1],
  share:sum.value?100*r.actual/sum.value:0
})).sort((a,b)=>{
  const i=column.value
  const delta=i===9||i===10?a.cells[6]-b.cells[6]:i===0?a.name.localeCompare(b.name):i===8?a.share-b.share:a.cells[i-1]-b.cells[i-1]
  return (descending.value?-delta:delta)||a.id.localeCompare(b.id)
}))
const vAvatar:ObjectDirective<HTMLImageElement,string>={
  mounted(el,{value}) { view.avatar(el,value) }
}
</script>
<template>
  <div class="metrics">
    <div v-for="[name,value] in metrics" :key="name"><small>{{ name }}</small><b>{{ value }}</b></div>
  </div>
  <div class="mix" v-if="sum>0">
    <span v-for="(amount,i) in mix" :key="i" :style="{'--color':['#faac74','#8bb6ff','#e7e9ef','#c199fa'][i]}">
      {{ headers[i+3] }} <b>{{ num(amount) }}</b> · {{ num(100*amount/sum) }}%
    </span>
  </div>
  <div class="plot">
    <div class="chartbar">
      <button v-if="m.healingSeries?.length" class="hpsSwitch" :aria-pressed="hps" @click="hps=!hps">{{ hps?'DPS':'HPS' }}</button>
      <select v-if="sources && Object.keys(sources).length" :aria-label="t('伤害来源','Damage source')" v-model="actor">
        <option value="">{{ t("全队","Team") }}</option>
        <option v-for="(_,id) in sources" :key="id" :value="id">{{ view.name(id) }}</option>
      </select>
      {{ hps?"HPS":t("每秒伤害","Damage per second") }} · {{ chart.step }}s
      <small>{{ t("峰值 ","Peak ") }}{{ num(chart.peak) }}</small>
    </div>
    <svg ref="axis" @pointermove="hover" @pointerleave="second=null" viewBox="0 0 800 112" preserveAspectRatio="none" role="img" :aria-label="(hps?'HPS':'DPS')+' · '+num(chart.peak)">
      <polygon fill="#63e6cf25" :points="'0,110 '+chart.path+' 800,110'"/>
      <polyline fill="none" stroke="#63e6cf" stroke-width="2" :points="chart.path"/>
      <line v-if="point" :x1="800*point[0]/Math.max(1,Math.ceil(m.elapsed))" :x2="800*point[0]/Math.max(1,Math.ceil(m.elapsed))" y1="0" y2="110" stroke="#ffc36c"/>
    </svg>
    <div v-if="point">{{ point[0] }} s · DP {{ num(point[1]) }} · HP {{ num(point[2]) }} · {{ t("击杀 / 漏怪","Kills / Leaks") }} {{ num(point[3]) }} / {{ num(point[4]) }}</div>
    <small>0 s</small><small>{{ num(m.elapsed) }} s</small>
  </div>
  <div class="chartbar">
    <div class="battleEvents" v-if="events.length">
      <strong>{{ t("战斗事件","Battle events") }} · {{ events.length }} {{ m.timelineTruncated?t("部分","Partial"):"" }}</strong>
      <div class="eventLog">
        <button v-for="p in events" :key="p[0]" @click="second=p[0]">{{ p[0] }} s · DP {{ num(p[1]) }} · HP {{ num(p[2]) }} · {{ t("击杀 / 漏怪","Kills / Leaks") }} {{ num(p[3]) }} / {{ num(p[4]) }}</button>
      </div>
    </div>
    <button v-for="ext in formats" :key="ext" @click="report(m,view,ext)">{{ t("导出","Export") }} {{ ext }}</button>
  </div>
  <div class="breakdown">
    <table>
      <thead><tr>
        <th v-for="(label,i) in headers" :key="i" scope="col" :aria-sort="column===i?(descending?'descending':'ascending'):'none'">
          <button @click="sort(i)">{{ label }}<span aria-hidden="true">{{ column===i?(descending?' ↓':' ↑'):'' }}</span></button>
        </th>
      </tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td><img alt="" v-avatar="row.id">{{ row.name }}</td>
          <td v-for="(cell,i) in row.cells" :key="i">{{ num(cell) }}</td>
          <td class="share" :style="{'--share':row.share+'%'}">{{ row.share.toFixed(2) }}%</td>
          <td>{{ num(rate(row.cells[6],m.elapsed)) }}</td>
          <td>{{ healed&&row.cells[6]>=0?(100*row.cells[6]/healed).toFixed(2)+"%":"—" }}</td>
        </tr>
        <tr v-if="!rows.length"><td colspan="11">{{ t("尚无伤害记录","No damage recorded yet") }}</td></tr>
      </tbody>
    </table>
  </div>
</template>
<style>
.breakdown th button {background:none;border:0;color:inherit;padding:2px 0;font:inherit}
.breakdown th button:hover,.breakdown th:not([aria-sort=none]) button {color:var(--mint)}
.breakdown .share {background:linear-gradient(90deg,#60e6d027 var(--share),transparent var(--share))}
.breakdown td:first-child {position:sticky;left:0;background:#141d25}
.chartbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}
.battleEvents{flex:auto;min-width:0}
.eventLog{display:grid;max-height:180px;overflow:auto;gap:2px;margin:6px 0}
.eventLog button{text-align:left;font-variant-numeric:tabular-nums}
</style>

<style scoped>
.mix{display:flex;flex-wrap:wrap;gap:8px 16px;margin:10px 0;font-size:13px}
.mix span{padding-left:8px;border-left:3px solid var(--color);color:var(--soft)}
.mix b{color:var(--text)}
.breakdown{overflow:auto}
</style>
