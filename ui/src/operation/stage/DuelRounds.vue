<script setup lang="ts">
import {computed,ref} from "vue"
import {roster,t} from "../squad/roster"
import type {Enemy} from "../intelligence/intel"
import type {DuelRules} from "./stageCatalog"

const props=defineProps<{rules:DuelRules; enemies:Enemy[]}>()
const rounds=computed(()=>[...props.rules.rounds].sort((a,b)=>a.round-b.round))
const index=ref(0)
const current=computed(()=>rounds.value[index.value] ?? rounds.value[0])
const sides=computed(()=>([current.value.Left,current.value.Right]).map(side=>{
  const weights=props.rules.pools[side.pool]
  const entries=props.enemies.filter(e=>weights[e.id]>0).map(e=>({...e,weight:weights[e.id]}))
  return {range:side.min===side.max?side.min:side.min+"–"+side.max,entries:entries.sort((a,b)=>b.weight-a.weight)}
}))
function portrait(el:HTMLImageElement,binding:{value:string}){roster.value.image(el,binding.value,true)}
const vPortrait={mounted:portrait}
</script>
<template>
  <div class="duel">
    <div class="rounds">
      <button v-for="(r,i) in rounds" :key="r.round" :aria-pressed="i===index" @click="index=i">{{ r.round }}</button>
    </div>
    <div class="note"><b>{{ t("回合分数","Round score") }} {{ current.score }}</b> · {{ t("候选敌人及权重，非固定出兵","Candidates and weights, drawn at match time") }}</div>
    <div class="sides">
      <div v-for="(side,i) in sides" :key="i" class="side">
        <strong>{{ i?t("右方","Right"):t("左方","Left") }} · {{ side.range }}</strong>
        <div v-for="e in side.entries" :key="e.id" class="candidate">
          <img v-portrait="e.id" alt=""><span>{{ e.name || e.id }}</span><b>{{ e.weight }}</b>
        </div>
        <p v-if="!side.entries.length">—</p>
      </div>
    </div>
  </div>
</template>
<style scoped>
.duel{display:flex;flex-direction:column;min-height:0;padding:12px;gap:10px}
.rounds{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:4px}
.rounds button{padding:6px 0;min-width:0}
.rounds button[aria-pressed=true]{color:var(--mint);border-color:currentColor}
.note{color:var(--soft);font-size:13px}
.sides{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:auto;gap:12px}
strong{display:block;position:sticky;top:0;background:var(--card);padding:8px 0;color:var(--mint)}
.candidate{display:grid;grid-template-columns:32px 1fr auto;align-items:center;gap:6px;font-size:13px;overflow-wrap:anywhere;border-top:1px solid var(--line);padding:5px 0}
img{width:32px;height:32px}
b{font-variant-numeric:tabular-nums;color:var(--soft)}
</style>
