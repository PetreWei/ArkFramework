<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, toRef } from "vue"
import {visiblePoll} from "./polling"
import { HttpError } from "./api"
import type { Bridge, Snapshot, Settings } from "./main"

const props=defineProps<{state:Snapshot;api:Bridge;data?:Settings;failed:boolean;refresh:()=>Promise<void>}>()
const {state,api,refresh}=props
const data=toRef(props,"data")
import {t} from "./i18n"
import {companionLabel} from "./rules"
const version = document.title.split(" · ").pop()
const logFailed=ref(false)
const raw = ref(""), search = ref(""), severity = ref(""), pause = ref(false)
const pending = ref(false), feedback = ref("")
let stopPoll:(()=>void)|undefined
let reading = false
const checking=ref(false)
async function check(){
  if(checking.value)return
  checking.value=true
  try { await Promise.all([api.checkConnection(),refresh()]) }
  finally { checking.value=false }
}

async function readLogs() {
  if (reading || document.hidden || pause.value) return
  reading = true
  try {
    const text = await api.logs()
    if (!pause.value) raw.value = text
    logFailed.value = false
  } catch { logFailed.value = true }
  finally { reading = false }
}
onMounted(() => { void readLogs(); stopPoll = visiblePoll(readLogs, () => 1500) })
onUnmounted(() => stopPoll?.())

function failureReason(code:number) {
  switch(code >>> 0){
    case 1223: return t("操作已取消","Request cancelled")
    case 5: return t("访问被拒绝","Access denied")
    case 2: case 3: return t("找不到文件或路径","File or path not found")
    case 1460: case 258: return t("等待响应超时","Response timed out")
    case 0xc0000005: return t("进程因访问冲突退出","Process exited after an access violation")
    default: return t("请查看下方运行日志","See the runtime log below")
  }
}

const lines = computed(() => raw.value.split(/\r?\n/).filter(line => line &&
  (!severity.value || line.includes("]["+severity.value+"] ")) &&
  line.toLowerCase().includes(search.value.trim().toLowerCase())))
function download() {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob(["\ufeff"+lines.value.join("\r\n")], {type:"text/plain;charset=utf-8"}))
  link.download = "ArkFramework-"+Date.now()+".log"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
}
const names = computed(() => [t("本地战斗","Local battle"),t("伤害统计","Damage meter")])
function pluginLabel(index:number) {
  const plugin = data.value!.plugins[index]
  if (plugin.state) return ["",t("运行中","Active"),t("已卸载","Unloaded"),t("失败","Failed"),t("处理中","Pending")][plugin.state]
  if (state.connected && (index===0 || (index===1 && state.meter))) return t("已连接","Connected")
  return plugin.installed ? t("已安装","Installed") : t("未安装","Missing")
}
async function change(body:string) {
  if (pending.value) return
  pending.value = true
  feedback.value = ""
  try {
    await api.change(body)
    feedback.value = body==="cancel-wait" ? t("已请求停止等待","Stop requested") : t("已更新","Updated")
    if (body.startsWith("compact=")) document.body.classList.toggle("compact", body.endsWith("1"))
  } catch (error) {
    const code = error instanceof HttpError ? error.status : 0
    feedback.value = code === 409 ? t("状态已改变或插件正忙，请检查最新状态","State changed or plugin busy. Check current status.")
      : code === 503 ? t("原生核心未连接","Core unavailable")
      : code === 504 ? t("操作超时，结果未知。请检查日志，避免重复提交。","Outcome unknown. Check logs before repeating.")
      : t("操作未确认，请检查状态与日志","Not confirmed. Check status and logs.")
  }
  finally { pending.value = false; await refresh() }
}
function manage(index:number, action:number) {
  if (!data.value?.native || state.owned || state.suspended || pending.value) return
  const label = ["",t("加载","Load"),t("卸载","Unload"),t("重新加载","Reload")][action]
  if (action===1 || confirm(label+" · "+names.value[index]+"?"))
    change("plugin:"+data.value.plugins[index].id+":"+action+":"+data.value.native)
}
</script>

<template>
  <main id="system" class="wrap">
    <div class="title">
      <h1>{{ t("系统","System") }} <small>{{ version }}</small> <small v-if="data?.build">· {{ data.build }}</small></h1>
      <span role="status">{{ failed ? t("无法读取系统状态","System unavailable") : feedback }}</span>
    </div>
    <div class="sysgrid">
      <section>
        <div class="logbar">
          <h2>{{ t("连接状态","Connection") }}</h2>
          <button v-if="state.details && !state.connected" id="checkConnection" :disabled="checking" @click="check">{{ checking ? t("连接中","Connecting") : t("刷新","Refresh") }}</button>
        </div>
        <dl>
          <div><dt>{{ t("本地服务","Local service") }}</dt><dd>{{ data ? "PID "+data.pid : "—" }}</dd></div>
          <div><dt>{{ t("系统托盘","System tray") }}</dt><dd>{{ data?.tray?t("运行中","Active"):t("不可用","Unavailable") }}</dd></div>
          <div><dt>{{ t("游戏状态","Game state") }}</dt><dd>{{ state.suspended ? t("游戏已最小化","Game minimized") : state.connected ? state.owned?t("本地战斗中","Local battle"):state.ready?t("主页就绪","Ready"):state.scene || t("连接中","Connecting") : companionLabel(data) }}<small v-if="data?.native"> · PID {{ data.native }}</small></dd></div>
          <div v-if="data && (data.managed || data.phase)" id="sessionOwner">
            <dt>{{ t("监视会话","Monitoring") }}</dt>
            <dd>{{ data.managed ? t("工作台管理","Workbench") : t("独立窗口","Separate window") }}</dd>
          </div>
        </dl>
        <p v-if="data?.launchFailed && !state.connected && !data.native" class="launch-error" role="alert">
          {{ t("上次加载失败","Last launch failed") }}
          <span v-if="data.launchError"> · Windows {{ data.launchError }}</span>
          <br>{{ failureReason(data.launchError) }}
        </p>
        <aside id="connectionGuide" v-if="data && !state.connected && !data.native && !data.phase && [1,4,5,6].includes(data.launcher)"
               aria-labelledby="guideTitle">
          <h3 id="guideTitle">{{ t("启用游戏连接","Enable game connection") }}</h3>
          <p v-if="data.launcher===4 || data.missingFiles.length">
            {{ t("请先补齐运行文件，再刷新状态。","Restore the missing runtime files, then refresh the status.") }}
          </p>
          <p v-else-if="!data.tray">{{ t("系统托盘不可用，请重新打开工作台。","System tray unavailable. Reopen the workbench.") }}</p>
          <ol v-else>
            <li id="gameFirstHint" v-if="data.launcher===6">{{ t("没有可重连的会话，请先退出游戏。","No session is available to reconnect to. Close the game first.") }}</li>
            <li>{{ t("右键任务栏托盘中的 ArkFramework，选择「Enable game connection…」。", "Right-click the ArkFramework tray icon and choose Enable game connection…") }}</li>
            <li>{{ t("如有 Windows 权限提示，请核对后确认。","If Windows asks for permission, review the prompt before approving.") }}</li>
            <li>{{ t("请从鹰角启动器正常启动游戏。","Start the game from the official launcher.") }}</li>
          </ol>
        </aside>
        <p v-if="data?.native && !state.connected && state.details" id="pluginHint">
          {{ t("核心已连接，本地战斗尚未响应。请查看下方插件状态，工作台会自动重连。","The core is online. Local Battle has not responded yet. Check the plugin status below. The workbench will reconnect automatically.") }}
        </p>
        <p v-if="data?.phase===2 && !data.native && !state.connected">{{ t("请从鹰角启动器正常启动游戏。","Start the game from the official launcher.") }}</p>
        <p v-if="data?.phase===3 && !data.native && !state.connected">{{ t("请从官方启动器重新启动游戏。","Restart the game from the official launcher.") }}</p>
        <p v-if="data && !data.native && !state.connected && (data.phase===2 || data.phase===3)" id="waitHint">
          <button v-if="data.managed" id="cancelWait" :disabled="pending" @click="change('cancel-wait')">
            {{ t("停止等待游戏","Stop waiting for game") }}
          </button>
          <template v-else>{{ t("关闭诊断窗口即可停止等待。","Close the diagnostic window to stop waiting.") }}</template>
        </p>
        <p v-if="data?.launcher && data.missingFiles.length" class="launch-error" role="status">
          {{ t("下次启动原生核心缺少以下文件","Missing files for the next native launch") }}
          <br><code>{{ data.missingFiles.join(" · ") }}</code>
        </p>
        <div class="prefs" v-if="data">
          <label><input type="checkbox" :checked="!!data.compact" :disabled="pending" @change="change('compact=' + (data.compact?0:1))">{{ t("紧凑布局","Compact layout") }}</label>
        </div>
      </section>
      <section>
        <h2>{{ t("插件管理","Plugins") }}</h2>
        <div class="plugin" v-for="(p,i) in data?.plugins" :key="p.name">
          <div><b>{{ names[i] }}</b><small>{{ p.name }}</small></div>
          <span :class="{good:p.state===1 || (!p.state && state.connected && (i===0 || i===1 && state.meter))}">{{ pluginLabel(i) }}</span>
          <div class="actions" v-if="data?.native && p.state">
            <button v-if="p.state===1" :disabled="pending||state.suspended||state.owned" @click="manage(i,3)">{{ t("重载","Reload") }}</button>
            <button :disabled="pending||state.suspended||state.owned||p.state===4" @click="manage(i,p.state===1?2:1)">{{ p.state===1?t("卸载","Unload"):t("加载","Load") }}</button>
          </div>
        </div>
        <p v-if="data && !data.native">{{ t("插件操作需要运行同目录的原生核心。当前仅显示安装和连接状态。","Plugin actions require a native core in this runtime. Showing installation and connection status only.") }}</p>
        <p v-else-if="state.suspended">{{ t("恢复游戏窗口后可管理插件。","Restore the game window to manage plugins.") }}</p>
        <p v-else-if="state.owned">{{ t("战斗结束后可管理插件。","Plugin controls unlock after battle.") }}</p>
      </section>
    </div>
    <section class="syslog">
      <div class="logbar">
        <h2>{{ t("运行日志","Runtime log") }}</h2>
        <input type="search" v-model="search" :placeholder="t('搜索日志','Search logs')" :aria-label="t('搜索日志','Search logs')">
        <select v-model="severity" :aria-label="t('日志级别','Severity')">
          <option value="">{{ t("全部级别","All levels") }}</option>
          <option value="1">{{t("信息","Info")}}</option><option value="2">{{t("警告","Warning")}}</option><option value="3">{{t("错误","Error")}}</option>
        </select>
        <button @click="pause=!pause">{{ pause?t("继续","Resume"):t("暂停","Pause") }}</button>
        <button @click="download" :disabled="!lines.length">{{ t("导出","Export") }} · {{ lines.length }}</button>
      </div>
      <p v-if="logFailed" class="launch-error" role="status">{{ t("无法刷新日志","Log refresh failed") }}</p>
      <pre tabindex="0">{{ [...lines].reverse().join("\n") || t("暂无匹配记录","No matching entries") }}</pre>
      <small>{{ t("最近 96 KiB · 新记录在前 · 导出当前筛选结果","Latest 96 KiB · Newest first · Export filtered entries") }}</small>
    </section>
  </main>
</template>
<style>
#status.offline:before { background:#e68576 }
body.compact .wrap {width:97%;max-width:1700px}
body.compact header .wrap {height:54px}
body.compact .title {padding:10px 0}
body.compact :is(button,input,select) {padding:5px 9px}
#system {padding-bottom:24px}
#system .title span,.good {color:var(--mint)}
#system small,#system p,#system dt {color:var(--soft);font-size:13px;font-weight:400}
#system .title small {margin-left:6px}
#system h2 {font-size:16px;margin:0}
.sysgrid {display:grid;grid-template-columns: minmax(300px,2fr) 3fr; gap:16px}
#system section {padding:20px;min-width:0}
#system dl {margin:12px 0}
#system dl div,.plugin,.logbar,.actions {display:flex;align-items:center;gap:10px}
#system dl div {justify-content:space-between;padding:4px 0}
#system dd {margin:0;text-align:right;overflow-wrap:anywhere}
#system dt {flex-shrink:0}
.plugin {padding:13px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.plugin div:first-child {flex:1;min-width:160px}
.plugin small {display:block;margin-top:3px}
#system p {margin:16px 0 0}
#connectionGuide {margin:14px 0;padding:14px;border:1px solid var(--line);border-radius:6px}
#connectionGuide h3 {font-size:14px;color:var(--mint);margin:0}
#connectionGuide ol {margin:8px 0 0;padding-inline-start:20px;color:var(--soft);font-size:13px;line-height:1.5}
#connectionGuide li+li {margin-top:6px}
#connectionGuide li::marker {color:var(--mint)}
#system .launch-error {color:#ffad99;border-left:3px solid currentColor;padding:6px 12px;background:#ee745310}
.prefs {border-top:1px solid var(--line);padding-top:10px}
.prefs label {display:block;cursor:pointer;margin:6px 0}
.prefs input {accent-color:var(--mint);margin:0 9px 0 0}
.prefs small {margin-left:22px}
.syslog {margin-top:16px}
.logbar {flex-wrap:wrap}
.logbar h2 {margin-right:auto}
.logbar input {flex:1;max-width:340px;min-width:150px}
.syslog pre {font:13px/1.75 Consolas,monospace;background:#0e141b;white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;height:clamp(185px,28vh,450px);overflow:auto;color:#c5d5e4}
@media(max-width:800px){.sysgrid {grid-template-columns:1fr}body.compact header .wrap{height:auto}#system section{padding:14px}}
</style>
