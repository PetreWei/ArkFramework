<script setup lang="ts">
import {HttpError,monitor} from "../api/api"
import { computed,ref,watch,onMounted,onUnmounted } from "vue"
import {page,toast,flash} from "./pages"
import BattleReport from "../history/BattleReport.vue"

import OperationPage from "../operation/OperationPage.vue"
import SystemPage from "../system/SystemPage.vue"
import {snapshotReader,visiblePoll} from "../api/polling"
import type { Bridge, Snapshot, Settings } from "./main"

const { api, state } = defineProps<{api:Bridge; state:Snapshot}>()
import {t,languages} from "../i18n/i18n"
import {preferences} from "./stores"
import {authorizationHint,canConnect,connectionNotice,launchTiming} from "../operation/stage/rules"
const header=ref<HTMLElement>()
const size=new ResizeObserver(([entry])=>{
  document.documentElement.style.setProperty("--top",entry.target.getBoundingClientRect().height+"px")
})
onMounted(()=>size.observe(header.value!))
onUnmounted(()=>size.disconnect())
const companion=ref<Settings>()
const settingsFailed=ref(false)
const needsSettings=computed(()=>state.mode==="system" ||
  (state.connection==="online" && state.details && !state.connected))
const settings=snapshotReader(api.read,value=>{
  companion.value=value
  settingsFailed.value=!value
})
function refreshSettings(){
  return needsSettings.value && !document.hidden ? settings.refresh() : Promise.resolve()
}
watch(needsSettings,(active,_,cleanup)=>{
  if(!active){
    companion.value=undefined
    settingsFailed.value=false
    return
  }
  if(!document.hidden)void settings.poll()
  const stop=visiblePoll(settings.poll,()=>state.mode==="system"?1500:2000)
  cleanup(()=>{stop();settings.invalidate()})
},{immediate:true})
// Recheck immediately when a core appears or the battle plugin becomes active.
watch(()=>[companion.value?.native,companion.value?.plugins.find(p=>p.id===1)?.state].join("/"),()=>{
  if(companion.value?.native && !state.connected)void api.checkConnection()
})
const notice=computed(()=>state.connection==="online" && state.details ? connectionNotice(state,companion.value) : "")
const connecting=ref(false)
const quickConnect=computed(()=>!monitor && state.connection==="online" &&
  !settingsFailed.value && !state.suspended && canConnect(companion.value,state.connected))
async function connectGame(){
  if(connecting.value || !quickConnect.value)return
  connecting.value=true
  try { await api.change("connect") }
  catch(error) {
    const code=error instanceof HttpError ? error.status : 0
    flash(code===409 ? t("当前状态无法启用连接，请检查最新状态","Connection cannot start in the current state. Check current status.")
      : code===503 ? t("无法启动连接代理","Connection broker unavailable")
      : t("操作未确认，请检查状态与日志","Not confirmed. Check status and logs."))
  }
  finally {
    try { await refreshSettings() }
    finally { connecting.value=false }
  }
}
const tabs = computed(() => [
  ["stage",t("作战","Operation")],
  ...(state.details ? [["live",t("实时","Live")], ["history",t("记录","History")]] : []),
  ["system",t("系统","System")],
])
const status = computed(() => ({
  expired:t("会话已过期，请从 EXE 重新打开","Session expired · Reopen from EXE"),
  invalid:t("目录数据异常，请检查索引后重启工作台","Invalid catalog · Check the index and restart"),
  incompatible:t("版本不兼容，请更新工作台","Incompatible workspace version"),
  online:t("本地在线","Local online"), loading:t("正在连接","Connecting"),
  off:t("服务已断开","Disconnected"), changed:t("索引已更新，请重启服务","Index changed · Restart"),
}[state.connection]))
</script>

<template>
  <header ref="header"><div class="wrap">
    <strong><svg width="36" height="34" viewBox="0 0 36 34" aria-hidden="true"><path fill="#5be2cf" d="M1 31 17 2l4 8-11 21zm12 0 5-9h8l5 9z"/><path fill="white" d="m20 19 4-7 11 19h-3l-7-12z"/></svg>ArkFramework</strong>
    <nav v-if="!monitor" :aria-label="t('工作台','Workspace')">
      <button v-for="[key,label] in tabs" :key="key" :id="key+'Tab'" :class="{on:state.mode===key}"
        :aria-current="state.mode===key?'page':undefined" @click="api.navigate(key)">{{ label }}</button>
    </nav>
    <div class="tools">
      <div class="connection" role="status">
        <button v-if="quickConnect" id="quickConnect" :disabled="connecting" @click="connectGame"
          :title="authorizationHint() + ' · ' + launchTiming(companion)">{{ connecting ? t('连接中','Connecting') : t('授权连接','Authorize connection') }}</button>
        <button v-else-if="!notice && !monitor && state.connection==='online' && state.mode!=='system'" id="status"
          :title="t('查看连接状态','View connection details')" @click="api.navigate('system')">{{ status }}</button>
        <span v-else id="status" :class="{offline:state.connection==='off'}">{{ status }}</span>
        <button v-if="notice && !monitor && state.mode!=='system'" id="connectionNotice"
          :title="t('查看连接状态','View connection details')" @click="api.navigate('system')">{{ notice }}</button>
        <span v-else-if="notice" id="connectionNotice">{{ notice }}</span>
      </div>
      <select id="lang" :aria-label="t('语言','Language')" :value="preferences.locale" @change="api.language(($event.target as HTMLSelectElement).value)">
        <option v-for="(label,key) in languages" :key="key" :value="key" :lang="key">{{ label }}</option>
      </select>
    </div>
  </div></header>
  <div v-if="state.runtimeIssue" class="wrap draft-warning" role="alert">
    {{ state.runtimeIssue === "unconfirmed"
      ? t("上次操作结果未知。请先核对游戏状态，工作台不会自动重试。","Last result unknown. Check the game state. No automatic retry.")
      : state.runtimeIssue === "transition-timeout"
      ? t("场景切换超过 30 秒。请检查系统日志，工作台不会自动重试。","Transition over 30 seconds. Check System logs. No automatic retry.")
      : t("上次启动失败，请查看系统日志。","Last launch failed. Check System logs.") }}
    <button v-if="state.runtimeIssue==='unconfirmed'" :disabled="!state.connected || state.suspended || !state.instance"
            @click="api.acknowledge">{{ t("已核对，解除锁定","Reviewed · Unlock") }}</button>
  </div>
  <div v-if="state.catalogIssue" class="wrap draft-warning" role="alert">
    {{ t("无法加载练度资料，请检查本地资料目录。","Could not load training data. Check the local catalog.") }}
  </div>
  <div v-if="state.storageIssue" class="wrap draft-warning" role="alert">
    {{ t("无法读取 workspace.db，编队槽已停用。请检查文件权限和数据库版本。","Cannot read workspace.db. Squad slots disabled. Check permissions and database version.") }}
  </div>
  <div v-if="state.draftIssue" class="wrap draft-warning" role="alert">
    {{ state.draftIssue === "conflict"
      ? t("其他标签页已更新草稿。此页已暂停自动保存，请先备份编队再刷新。","Draft changed in another tab. Autosave paused. Back up this squad before refreshing.")
      : state.draftIssue === "read"
        ? t("无法读取本地草稿，已暂停自动保存。","Cannot read the local draft. Autosave paused.")
        : t("草稿未写入磁盘，请先备份编队。","Draft not saved to disk. Back up your squad.") }}
  </div>
  <SystemPage :data="companion" :failed="settingsFailed" :refresh="refreshSettings" v-if="state.mode==='system'" :state="state" :api="api" />
  <main v-else id="app" class="wrap">
    <template v-if="page?.kind==='stage'">
      <OperationPage v-if="page.view" :view="page.view"/>
      <p v-else role="status">{{ t("未找到本地资源索引","Local index unavailable") }}</p>
    </template>

    <BattleReport v-else-if="page?.kind==='analysis'" :key="page.view.history?'history':'live'" :view="page.view"/>
  </main>
  <div id="toast" role="status">{{ toast }}</div>
</template>

<style scoped>
#quickConnect{padding:4px 9px;min-height:28px;height:auto;white-space:nowrap;color:var(--mint);border-color:currentColor;font-size:13px}
.connection:has(#quickConnect){max-width:none}
.connection{display:flex;align-items:center;gap:8px;line-height:1.3;text-align:right;font-size:12px;max-width:220px}
button:is(#connectionNotice,#status){font:inherit;padding:0;min-height:0;height:auto;background:none;border:0;border-radius:0;cursor:pointer}
button:is(#connectionNotice,#status):hover{text-decoration:underline}
header #connectionNotice{color:#ffca74;border-inline-start:1px solid var(--soft);padding-inline-start:8px;white-space:nowrap}
.connection:has(#connectionNotice) #status{white-space:nowrap}
@media(max-width:1250px){
  header .wrap{gap:14px;flex-wrap:nowrap}
  nav{gap:4px}
  nav button{padding-inline:8px}
  .tools{gap:7px}
}
@media(max-width:960px){
  header .wrap{flex-wrap:wrap;height:auto;min-height:68px;padding-top:9px;gap:8px}
  nav{order:3;width:100%;height:40px;justify-content:space-between}
}
@media(max-width:600px){
  .tools{display:contents}
  #lang{margin-left:auto;min-width:0;max-width:110px}
  .connection{order:2;max-width:none;width:100%}
  header strong{font-size:16px;gap:4px}
  nav button{font-size:13px;padding-inline:4px}
}
.draft-warning { padding-block: 10px; color: #ffca74; }
</style>
