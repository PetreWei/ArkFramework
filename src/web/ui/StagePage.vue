<script setup lang="ts">
import ClassBadge from "./ClassBadge.vue"
import Roster from "./Roster.vue"
import StageRecords from "./StageRecords.vue"
import TacticalMap from "./TacticalMap.vue"
import Enemies from "./Enemies.vue"
import DuelRounds from "./DuelRounds.vue"
import Timeline from "./Timeline.vue"
import {tactics} from "./tactics"

import { computed, ref } from "vue"

import { roster, nameOf, categories } from "./roster"
import StagePicker from "./StagePicker.vue"
import type { StageView } from "./stages"
const {view} = defineProps<{view:StageView}>()
import {t} from "./i18n"
const panes = ["enemies", "timeline","details","records"] as const
type Pane = typeof panes[number]
const labels = computed(()=>({
  details:t("关卡详情","Stage details"),records:t("本关记录","Records"),
  enemies:t("敌人情报","Enemies"),
  timeline:view.current.category==="DUEL"?t("回合","Rounds"):t("时间轴","Timeline")
}))
const saved = sessionStorage.stagePane as Pane
const active = ref<Pane>(panes.includes(saved) ? saved : "enemies")
function selectPane(pane:Pane) {
  active.value=pane
  sessionStorage.stagePane=pane
}
function navigate(e:KeyboardEvent) {
  const index=panes.indexOf(active.value)
  const next=({Home:0, End:panes.length-1, ArrowLeft:(index+panes.length-1)%panes.length,
    ArrowRight:(index+1)%panes.length} as Record<string,number>)[e.key]
  if(next===undefined)return
  e.preventDefault()
  selectPane(panes[next])
  document.getElementById("tab-"+active.value)?.focus()
}
const locked=computed(()=>view.current.preset || !!view.current.presetRoster)
const ui=tactics(view.selection)
const intel=ref<HTMLElement>()
const map=ref<InstanceType<typeof TacticalMap>>()
const vFace={mounted(img:HTMLImageElement,{value}:{value:string}){roster.value.image(img,value,true)}}
</script>
<template>
  <div class="operation">
    <section class="stage">
      <StagePicker :view="view"/>
      <TacticalMap v-if="view.details" ref="map" :data="view.details" :ui="ui"/>
      <p v-else class="scripted" role="status">{{ view.details===null ? t("加载中…","Loading…") : t("本地缺少关卡文件","Level file unavailable locally") }}</p>
    </section>
    <Roster v-if="!locked"/>
    <section v-else id="panel-squad" class="stage">
      <div class="head operationBar"><h2>{{ t("编队","Squad") }}</h2>
        <span>{{ t("预设编队","Preset squad") }}</span>
      </div>
          <p class="scripted" v-if="view.current.category==='DUEL' && view.current.preset">
            <button v-if="view.current.duel" @click="selectPane('timeline');intel?.scrollIntoView()" >{{ t("单人对战","Solo") }} · {{ view.current.duel.rounds.length }} {{ t("回合","Rounds") }} →</button>
            <strong v-else-if="view.current.duel===null">{{ t("仅限多人对战","Multiplayer only") }}</strong>
            <br>{{ t("本地战斗暂不支持争锋频道的对战流程。","Local battles cannot start Showdown Channel matches yet.") }}
          </p>
          <p class="scripted" v-else-if="view.current.presetRoster?.length===0">
            {{ t("本关使用关卡预设，无干员卡牌","This operation uses a preset with no operator cards.") }}
          </p>
          <div v-else-if="view.current.presetRoster" class="faces" :class="{full:view.current.presetRoster.length>6}">
            <div v-for="(id,i) in view.current.presetRoster" :key="i" class="member" :title="nameOf(id)">
              <span class="facePhoto"><img v-face="id" class="portrait" :alt="nameOf(id)"></span>
              <ClassBadge v-if="categories.has(id)" :category="categories.get(id) || ''"/>
            </div>
          </div>
          <p v-else class="scripted">{{ t("预设编队","Preset squad") }}</p>
    </section>
  </div>
  <aside ref="intel" class="intelPanel">
        <div class="paneTabs" role="tablist" :aria-label="t('关卡','Stage')" @keydown="navigate">
          <button v-for="pane in panes" :key="pane" role="tab" :id="'tab-'+pane"
            :aria-controls="'panel-'+pane" :aria-selected="active===pane"
            :tabindex="active===pane?0:-1" @click="selectPane(pane)">
            {{ labels[pane] }}
            <small v-if="pane==='enemies' && view.details">{{ view.details.enemies.length }}</small>
          </button>
        </div>
        <section v-if="active==='details'" id="panel-details" role="tabpanel" aria-labelledby="tab-details">
          <div class="details">
            <small>{{ view.current.path }}</small>
            <h2>{{ view.current.code }} {{ view.current.name }}</h2>
            <p>{{ view.current.difficulty }} · {{ view.current.id }}</p>
            <p v-if="view.current.preview">{{ t("仅供预览","Preview only") }}</p>
            <p v-if="locked">{{ t("预设编队","Preset squad") }}</p>
            <div v-if="view.details" class="counts">
              <span>{{ t("战术地图","Tactical map") }} <b>{{ view.details.cells[0]?.length }} × {{ view.details.cells.length }}</b></span>
              <span>{{ t("路线","Route") }} <b>{{ view.details.routes.length }}</b></span>
              <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
              <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
            </div>
          </div>
        </section>
        <section v-else-if="active==='records'" id="panel-records" role="tabpanel" aria-labelledby="tab-records">
          <StageRecords :view="view"/>
        </section>
        <p v-else-if="!view.details || view.current.preview==='map'" class="scripted">
          {{ view.details===null?t("加载中…","Loading…"):t("本地缺少关卡文件","Level file unavailable locally") }}
        </p>
        <template v-else>
        <section id="panel-enemies" v-show="active==='enemies'" role="tabpanel" aria-labelledby="tab-enemies">
          <Enemies :data="view.details" :ui="ui"/>
        </section>
        <section id="panel-timeline" v-show="active==='timeline'" role="tabpanel" aria-labelledby="tab-timeline">
          <DuelRounds v-if="view.current.duel" :key="view.current.id" :rules="view.current.duel" :enemies="view.details.enemies"/>
          <p class="scripted" v-else-if="view.current.duel===null">{{ t("仅限多人对战","Multiplayer only") }}</p>
          <template v-else>
          <div class="counts">
            <span>{{ t("波次","Waves") }} <b>{{ view.details.waves }}</b></span>
            <span>{{ t("常规出兵","Main spawns") }} <b>{{ view.details.total }}</b></span>
            <span v-if="view.details.branchCount">{{ t("分支出兵","Branch spawns") }} <b>{{ view.details.branchCount }}</b></span>
          </div>
          <Timeline :data="view.details" :ui="ui" @reveal="map?.reveal()"/>
          </template>
        </section>
        </template>
  </aside>
</template>
<style scoped>
.operation{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr);gap:14px;padding:12px 0;height:calc(100dvh - var(--top,69px));min-height:340px}
.stage{display:flex;flex-direction:column}
.intelPanel{height:clamp(340px,74dvh,850px);margin-bottom:16px}
.details{padding:20px;overflow:auto}
.details h2{margin-top:12px}
.intelPanel{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--card);overflow:hidden}
.paneTabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:#111a23;border-bottom:1px solid var(--line)}
.paneTabs button{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;padding:14px 4px;border:0;border-radius:0;background:none;color:var(--soft);font-weight:600;white-space:normal}
.paneTabs button:hover{background:#1b2934;color:#fff}
.paneTabs button[aria-selected=true]{color:var(--mint);background:#173034;box-shadow:inset 0 -3px var(--mint)}
.paneTabs button:focus-visible{outline:2px solid var(--mint);outline-offset:-4px}
.paneTabs small{font:12px Consolas,monospace}
.intelPanel section{border:0;border-radius:0;flex:1;min-height:0;display:flex;flex-direction:column}
.counts{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;gap:10px}
.scripted{margin:auto;padding:16px;text-align:center;color:var(--soft)}
.faces{container-type:size;flex:1;min-height:0;display:grid;grid-auto-rows:max-content;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-content:start;overflow:auto;padding:12px}
.faces.full{grid-template-columns:repeat(6,minmax(0,1fr))}
.faces .member{position:relative;display:flex;flex-direction:column}
.facePhoto{position:relative;display:block;width:100%;aspect-ratio:1/2;max-height:calc((100cqh - 8px)/2 - 2px);background:linear-gradient(150deg,#394e5d,#141d26)}
.portrait{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
.counts{flex-wrap:wrap;color:var(--soft);font-size:13px;border-bottom:1px solid var(--line)}
.counts b{color:white;margin-left:4px}
.intelPanel :deep(.line){padding:8px 12px}
.intelPanel :deep(.line .flex span){white-space:normal;overflow-wrap:anywhere}
.intelPanel :deep(#enemies),.intelPanel :deep(#timeline){flex:1;min-height:0}
.intelPanel :deep(.table),.intelPanel :deep(#events){max-height:none;height:100%;overflow:auto}
.intelPanel :deep(#events){flex:1}
.intelPanel :deep(.labels){position:sticky;top:0;z-index:1;background:var(--card)}

@media(max-width:740px){.operation{grid-template-columns:repeat(2,minmax(326px,1fr));overflow:auto;scroll-snap-type:x proximity}.operation>*{scroll-snap-align:start}.paneTabs button{font-size:12px;flex-wrap:wrap}}
</style>
