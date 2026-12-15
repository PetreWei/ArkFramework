<script setup lang="ts">
import ClassBadge from "./ClassBadge.vue"
import SkillBadge from "./SkillBadge.vue"
import TacticalMap from "./TacticalMap.vue"
import Enemies from "./Enemies.vue"
import DuelRounds from "./DuelRounds.vue"
import Timeline from "./Timeline.vue"
import {tactics} from "./tactics"
import BattleControls from "./BattleControls.vue"
import { computed, ref } from "vue"
import {preferences} from "./stores"
import { roster, nameOf, categories, rarityColors } from "./roster"
import StagePicker from "./StagePicker.vue"
import type { StageView } from "./stages"
const {view} = defineProps<{view:StageView}>()
import {t} from "./i18n"
const panes = ["squad", "enemies", "timeline"] as const
type Pane = typeof panes[number]
const labels = computed(()=>({
  squad:view.current.category==="DUEL"?t("对战模式","Match type"):t("编队","Squad"),
  enemies:t("敌人情报","Enemies"),
  timeline:view.current.category==="DUEL"?t("回合","Rounds"):t("时间轴","Timeline")
}))
const saved = sessionStorage.stagePane as Pane
const active = ref<Pane>(panes.includes(saved) ? saved : "squad")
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
const ui=tactics(view.selection)
const map=ref<InstanceType<typeof TacticalMap>>()
const vFace={mounted(img:HTMLImageElement,{value}:{value:string}){roster.value.image(img,value,true)}}
</script>
<template>
  <StagePicker :view="view">
    <button v-if="view.history" id="stageRecords" @click="view.history"
      :title="t('本关记录','Stage records')" :aria-label="t('本关记录','Stage records')">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 4v6h6M3.4 10a9 9 0 1 1 1.3 7M12 7v5l3 2"/>
      </svg>
    </button>
    <template #battle>
      <BattleControls/>
    </template>
  </StagePicker>
  <template v-if="view.details">
    <div class="layout" :class="{mapOnly:view.current.preview==='map'}">
      <TacticalMap ref="map" :data="view.details" :ui="ui"/>
      <aside v-if="view.current.preview==='map'" class="mapNotice">
        <p class="scripted">{{ t("仅地图","Map only") }} · {{ t("本地缺少关卡文件","Level file unavailable locally") }}</p>
      </aside>
      <aside v-else class="intelPanel">
        <div class="paneTabs" role="tablist" :aria-label="t('关卡','Stage')" @keydown="navigate">
          <button v-for="pane in panes" :key="pane" role="tab" :id="'tab-'+pane"
            :aria-controls="'panel-'+pane" :aria-selected="active===pane"
            :tabindex="active===pane?0:-1" @click="selectPane(pane)">
            {{ labels[pane] }}
            <small v-if="pane==='squad' && view.current.category==='DUEL'">{{ t("仅供预览","Preview only") }}</small>
            <small v-else-if="pane==='squad' && view.current.presetRoster">{{ t("预设编队","Preset squad") }}</small>
            <small v-else-if="pane==='squad'">{{ roster.team.length }}/12</small>
            <small v-if="pane==='enemies'">{{ view.details.enemies.length }}</small>
          </button>
        </div>
        <section id="panel-squad" v-show="active==='squad'" role="tabpanel" aria-labelledby="tab-squad">
          <p class="scripted" v-if="view.current.category==='DUEL' && view.current.preset">
            <button v-if="view.current.duel" @click="selectPane('timeline')">{{ t("单人对战","Solo") }} · {{ view.current.duel.rounds.length }} {{ t("回合","Rounds") }} →</button>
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
          <div v-else class="faces" :class="{full:roster.team.length>6}">
            <button v-for="id in roster.team" :key="id" class="member" :class="{editing:roster.member?.id===id}" :style="{'--rank':rarityColors.get(id)}"
              :aria-label="nameOf(id)" :title="nameOf(id)"
              @click="roster.edit(id);preferences.mode='team'">
              <span class="facePhoto"><img v-face="id" class="portrait" alt=""><SkillBadge :id="id"/></span>
              <ClassBadge :category="categories.get(id) || ''"/>
            </button>
            <button v-if="roster.team.length<12" class="add" @click="preferences.mode='team'">
              <span aria-hidden="true">＋</span>{{ t("添加干员","Add operators") }}
            </button>
          </div>
        </section>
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
      </aside>
    </div>
  </template>
  <p v-else-if="view.current.preview==='record'" role="status">{{ view.current.code }} {{ view.current.name }} · {{ t("本地缺少关卡文件","Level file unavailable locally") }}</p>
  <p v-else role="status">{{ view.details === null ? t("加载中…","Loading…") : t("此关卡详情不可用，请检查本地关卡数据和提供程序。","Stage detail unavailable. Check local data and provider.") }}</p>
</template>
<style scoped>
#stageRecords{display:grid;place-items:center;width:36px;height:39px;padding:0;color:var(--soft)}
#picker :deep(#battle:not(:empty)){flex-wrap:nowrap;gap:7px}
#picker :deep(#battle small){max-width:135px;line-height:1.2;text-align:right;font-size:12px}
#picker :deep(#battle button){min-height:39px;white-space:nowrap}
#stageRecords:hover,#stageRecords:focus-visible{color:var(--mint);border-color:var(--line);background:var(--card)}
.layout{grid-template-columns:minmax(0,1.18fr) minmax(435px,1fr);gap:14px}
.layout.mapOnly{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:4px}
.mapNotice .scripted{padding:6px 0;text-align:center}
.intelPanel{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:8px;background:var(--card);overflow:hidden}
.paneTabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#111a23;border-bottom:1px solid var(--line)}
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
.faces button{min-width:0;padding:0;overflow:hidden;white-space:normal;background:#22303e;border:1px solid #364754;border-radius:6px}
.faces .member{position:relative;display:flex;flex-direction:column}
.facePhoto{position:relative;display:block;width:100%;aspect-ratio:1/2;max-height:calc((100cqh - 8px)/2 - 2px);background:linear-gradient(150deg,#394e5d,#141d26)}
.portrait{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
.faces.full .add{min-height:88px}
.faces .add{display:grid;align-content:center;gap:6px;border:1px dashed #425668;background:#111b24;color:var(--soft);min-height:120px}
.faces .add:only-child{grid-column:1/-1}
.add span{font-size:28px}
.faces button.member:hover{border-color:var(--rank)}
.faces .member:is(.editing,:focus-visible,:active){border-color:var(--rank);outline:2px solid var(--rank);outline-offset:-2px}
.faces .add:hover{border-color:var(--mint);color:var(--mint);background:#1a3136}
.counts{flex-wrap:wrap;color:var(--soft);font-size:13px;border-bottom:1px solid var(--line)}
.counts b{color:white;margin-left:4px}
.intelPanel :deep(.line){padding:8px 12px}
.intelPanel :deep(.line .flex span){white-space:normal;overflow-wrap:anywhere}
.intelPanel :deep(#enemies),.intelPanel :deep(#timeline){flex:1;min-height:0}
.intelPanel :deep(.table),.intelPanel :deep(#events){max-height:none;height:100%;overflow:auto}
.intelPanel :deep(#events){flex:1}
.intelPanel :deep(.labels){position:sticky;top:0;z-index:1;background:var(--card)}
@media(min-width:961px){
 .layout{height:max(480px,calc(100dvh - 178px));margin-bottom:10px;grid-template-rows:minmax(0,1fr)}
 .layout>section{display:flex;flex-direction:column;min-height:0}
 .layout :deep(#field){height:auto;flex:1}
 .layout :deep(.legend){flex-wrap:wrap}
}
@media(min-width:961px) and (max-width:1080px){
 .layout{height:max(430px,calc(100dvh - 249px))}
}
@media(max-width:960px){
 .layout{grid-template-columns:minmax(0,1fr)}
 .intelPanel{height:clamp(400px,70dvh,680px)}
}
@media(max-width:560px){
 .faces,.faces.full{grid-template-columns:repeat(3,minmax(0,1fr));padding-inline:10px;gap:8px}
 .paneTabs button{flex-wrap:wrap;gap:4px;font-size:13px}
}
</style>
