<script setup lang="ts">
import { computed } from "vue"
import {page,toast} from "./pages"
import Analysis from "./Analysis.vue"
import Roster from "./Roster.vue"
import StagePage from "./StagePage.vue"
import System from "./System.vue"
import type { Bridge, Snapshot } from "./main"

const { api, state } = defineProps<{api:Bridge; state:Snapshot}>()
const t = (zh: string, en: string) => state.english ? en : zh
const tabs = computed(() => [
  ["stage",t("关卡","Stages")], ["team",t("编队","Squad")],
  ...(state.details ? [["live",t("实时战斗","Live")], ["history",t("战斗记录","History")]] : []),
  ["system",t("系统","System")],
])
const status = computed(() => ({
  online:t("本地在线","Local online"), loading:t("正在连接","Connecting"),
  off:t("服务已断开","Disconnected"), changed:t("索引已更新，请重启服务","Index changed · Restart"),
}[state.connection]))
</script>

<template>
  <header><div class="wrap">
    <strong><svg width="36" height="34" viewBox="0 0 36 34" aria-hidden="true"><path fill="#5be2cf" d="M1 31 17 2l4 8-11 21zm12 0 5-9h8l5 9z"/><path fill="white" d="m20 19 4-7 11 19h-3l-7-12z"/></svg>ArkFramework</strong>
    <nav :aria-label="t('工作台','Workspace')">
      <button v-for="[key,label] in tabs" :key="key" :id="key+'Tab'" :class="{on:state.mode===key}"
        :aria-current="state.mode===key?'page':undefined" @click="api.navigate(key)">{{ label }}</button>
    </nav>
    <div class="tools">
      <span id="status" :class="{offline:state.connection==='off'}">{{ status }}</span>
      <button id="lang" @click="api.language">{{ t("EN","简中") }}</button>
      <button id="stop" :title="t('关闭本地服务','Stop local service')" :aria-label="t('关闭本地服务','Stop local service')" @click="api.stop">⏻</button>
    </div>
  </div></header>
  <div v-if="state.runtimeIssue" class="wrap draft-warning" role="alert">
    {{ state.runtimeIssue === "unconfirmed"
      ? t("上次操作结果未知，正在重新查询。请勿重复操作。","Checking the last request. Do not repeat it.")
      : state.runtimeIssue === "transition-timeout"
      ? t("场景切换超过 30 秒。请检查系统日志，工作台不会自动重试。","Transition over 30 seconds. Check System logs. No automatic retry.")
      : t("上次启动失败，请查看系统日志。","Last launch failed. Check System logs.") }}
  </div>
  <div v-if="state.draftIssue" class="wrap draft-warning" role="alert">
    {{ state.draftIssue === "conflict"
      ? t("其他标签页已更新草稿。此页已暂停自动保存，请先备份编队再刷新。","Draft changed in another tab. Autosave paused. Back up this squad before refreshing.")
      : state.draftIssue === "read"
        ? t("无法读取本地草稿，已暂停自动保存。","Cannot read the local draft. Autosave paused.")
        : t("草稿未写入磁盘，请先备份编队。","Draft not saved to disk. Back up your squad.") }}
  </div>
  <System v-if="state.mode==='system'" :state="state" :api="api" />
  <main v-else id="app" class="wrap">
    <template v-if="page?.kind==='stage'">
      <StagePage v-if="page.view" :key="page.view.selection+':'+state.english" :view="page.view"/>
      <p v-else role="status">{{ t("未找到本地资源索引","Local index unavailable") }}</p>
    </template>
    <Roster v-else-if="page?.kind==='team'"/>
    <Analysis v-else-if="page?.kind==='analysis'" :key="page.view.history?'history':'live'" :view="page.view"/>
  </main>
  <div id="toast" role="status">{{ toast }}</div>
</template>

<style scoped>
.draft-warning { padding-block: 10px; color: #ffca74; }
</style>
