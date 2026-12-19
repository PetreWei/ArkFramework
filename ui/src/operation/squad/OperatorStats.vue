<script setup lang="ts">
import OperatorInfo from "./OperatorInfo.vue"
import {computed} from "vue"
import {t,type Member} from "./roster"
import {operatorStats} from "./operatorStats"

const props=defineProps<{member:Member}>()
const values=computed(()=>operatorStats(props.member))
const fields=[
  ["生命上限","Max HP","M10 2h4v8h8v4h-8v8h-4v-8H2v-4h8z"],
  ["攻击","ATK","M2 2l5 2 11 11 2-2 1.5 1.5-2 2L22 19l-3 3-2.5-2.5-2 2L13 20l2-2L4 7z M22 2l-2 5-5 5-3-3 5-5z M9 12l3 3-3 3 2 2-1.5 1.5-2-2L5 22l-3-3 2.5-2.5-2-2L4 13l2 2z"],
  ["防御","DEF","M12 1Q16 4 21 4v7q0 7-9 12Q3 18 3 11V4q5 0 9-3z"],
  ["法术抗性","RES","M12 0 24 12 12 24 0 12z M12 4 4 12l8 8 8-8z M12 7l5 5-5 5-5-5z"],
  ["再部署","Redeploy time","M4 2h16v2h-1v3l-5 5 5 5v3h1v2H4v-2h1v-3l5-5-5-5V4H4z M7 4v2l5 5 5-5V4z M7 19l5-4 5 4v-1l-5-5-5 5z"],
  ["部署费用","DP cost","M12 0 24 12 12 24 0 12z M17 8a6.5 6.5 0 1 0 0 8l-2-2a3.7 3.7 0 1 1 0-4z"],
  ["阻挡数","Block count","M1 3l6-2 6 2v8q0 5-6 8-6-3-6-8z M15 4l3 1v8q0 5-6 8l-2-1q5-4 5-9z M20 6l3 1v8q0 5-6 8l-2-1q5-4 5-9z"],
  ["攻击间隔","Attack interval","M22 1l-2 5-6 6-2 3-2 2-3-3 2-2 3-2 6-7z M3 12l8 8-2 1-3-3-4 4-1-2 3-4-2-2z M17 11a6 6 0 1 0 0 12 6 6 0 1 0 0-12z M16 13h2v3h3v2h-5z"]
] as const
const note=computed(()=>t("不含天赋和战斗加成","Excludes talents and battle buffs"))
</script>

<template>
  <div class="statPanel">
    <div class="operatorStats">
      <div v-for="([zh,en,path],i) in fields" :key="en" class="stat"
        :title="t(zh,en)+' · '+note">
        <svg viewBox="0 0 24 24" role="img" :aria-label="t(zh,en)">
          <path :d="path" fill="currentColor" fill-rule="evenodd"/>
        </svg>
        <span>{{ values ? values[i]+(i===4 || i===7 ? "s" : "") : "—" }}</span>
      </div>
    </div>
    <OperatorInfo :member="member"/>
  </div>
</template>

<style scoped>
.statPanel{display:flex;container-type:inline-size;border-top:1px solid var(--line);background:#101820}
.operatorStats{flex:1;min-width:0;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));padding:8px;gap:6px 0}
.stat{display:flex;align-items:center;justify-content:center;gap:5px;cursor:help;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
.stat+.stat{border-left:1px solid var(--line)}
svg{width:22px;height:22px;padding:3px;background:#253340;color:#def1f7;border-radius:3px;flex:none}
@container(max-width:625px){
  .operatorStats{padding-inline:2px}
  .stat{font-size:12px;gap:3px}
  svg{width:18px;height:18px;padding:2px}
}
@container(max-width:505px){
  .stat{flex-direction:column;gap:2px}
}
@container(max-width:335px){
  .stat{font-size:10px}
}
</style>
