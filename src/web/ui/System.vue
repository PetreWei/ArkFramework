<script setup lang="ts">
import { computed, ref, toRef } from "vue"
import {diagnosticSummary,lastFailure,windowsCode} from "./diagnostics"
import RuntimeLog from "./RuntimeLog.vue"
import { HttpError } from "./api"
import type { Bridge, Snapshot, Settings } from "./main"

const props=defineProps<{state:Snapshot;api:Bridge;data?:Settings;failed:boolean;refresh:()=>Promise<void>}>()
const {state,api,refresh}=props
const data=toRef(props,"data")
import {t} from "./i18n"
import {companionLabel, sessionState} from "./rules"
const version = document.title.split(" · ").pop()
const session=computed(()=>sessionState(data.value))
const waiting=computed(()=>!state.connected && (session.value==="waiting" || session.value==="restart"))
const showGuide=computed(()=>!state.connected && !data.value?.phase &&
  ["closed","gameFirst","missing","failed"].includes(session.value))
const canEnable=computed(()=>!!data.value && !data.value.native && !data.value.phase &&
  !state.connected && data.value.missingFiles.length===0 &&
  ["closed","gameFirst","failed"].includes(session.value))
const failure=computed(()=>state.connected ? null : lastFailure(data.value))
const previous=computed(()=>session.value==="failed" ? false :
  !data.value?.launchFailed || waiting.value || session.value==="loading")
const errorCode=computed(()=>windowsCode(failure.value?.code ?? 0))
function exportDiagnostics(){
  if(!data.value)return
  const link=document.createElement("a")
  const text=diagnosticSummary(data.value,state,session.value)
  link.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}))
  link.download="ArkFramework-diagnostics-"+Date.now()+".txt"
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
const pending = ref(false), feedback = ref("")
const checking=ref(false)
async function check(){
  if(checking.value)return
  checking.value=true
  try { await Promise.all([api.checkConnection(),refresh()]) }
  finally { checking.value=false }
}

function failureReason(code:number) {
  switch(code >>> 0){
    case 1223: return t("操作已取消","Request cancelled")
    case 5: return t("访问被拒绝","Access denied")
    case 2: case 3: return t("找不到文件或路径","File or path not found")
    case 1460: case 258: return t("等待响应超时","Response timed out")
    case 170: return t("上一个会话仍在关闭","The previous session is still closing")
    case 0xc0000005: return t("进程因访问冲突退出","Process exited after an access violation")
    default: return t("请查看下方运行日志","See the runtime log below")
  }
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
    feedback.value = body==="connect"
      ? t("已请求连接，请确认 Windows 权限提示","Connection requested. Approve the Windows permission prompt.")
      : body==="cancel-wait" ? t("已请求停止等待","Stop requested") : t("已更新","Updated")
    if (body.startsWith("compact=")) document.body.classList.toggle("compact", body.endsWith("1"))
  } catch (error) {
    const code = error instanceof HttpError ? error.status : 0
    feedback.value = body==="connect"
      ? code === 409 ? t("当前状态无法启用连接，请检查最新状态","Connection cannot start in the current state. Check current status.")
        : code === 503 ? t("无法启动原生加载器","Native loader unavailable")
        : t("操作未确认，请检查状态与日志","Not confirmed. Check status and logs.")
      : code === 409 ? t("状态已改变或插件正忙，请检查最新状态","State changed or plugin busy. Check current status.")
        : code === 503 ? t("原生核心未连接","Core unavailable")
        : code === 504 ? t("操作超时，结果未知。请检查日志，避免重复提交。","Outcome unknown. Check logs before repeating.")
        : t("操作未确认，请检查状态与日志","Not confirmed. Check status and logs.")
  }
  finally { await refresh(); pending.value = false }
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
          <button id="diagnosticReport" :disabled="!data || pending" @click="exportDiagnostics"
            :title="t('仅导出连接和插件状态，不含日志或游戏数据','Connection and plugin status only. Excludes logs and game data.')">{{ t("导出诊断","Export diagnostics") }}</button>
          <button v-if="state.details && !state.connected" id="checkConnection" :disabled="checking" @click="check">{{ checking ? t("连接中","Connecting") : t("刷新","Refresh") }}</button>
        </div>
        <dl>
          <div><dt>{{ t("本地服务","Local service") }}</dt><dd>{{ data ? "PID "+data.pid : "—" }}</dd></div>
          <div><dt>{{ t("系统托盘","System tray") }}</dt><dd>{{ !data?"—":data.tray?t("运行中","Active"):t("不可用","Unavailable") }}</dd></div>
          <div><dt>{{ t("游戏状态","Game state") }}</dt><dd>{{ state.suspended ? t("游戏已最小化","Game minimized") : state.connected ? state.owned?t("本地战斗中","Local battle"):state.ready?t("主页就绪","Ready"):state.scene || t("连接中","Connecting") : failed ? t("无法读取系统状态","System unavailable") : companionLabel(data) }}<small v-if="data?.native"> · PID {{ data.native }}</small></dd></div>
          <div v-if="data && (data.managed || data.phase)" id="sessionOwner">
            <dt>{{ t("监视会话","Monitoring") }}</dt>
            <dd>{{ data.managed ? t("工作台管理","Workbench") : t("独立窗口","Separate window") }}</dd>
          </div>
        </dl>
        <p v-if="failure" class="launch-error" :class="{previous}" :role="previous?'status':'alert'">
          {{ previous ? t("上次连接错误","Previous connection error") : t("上次加载失败","Last launch failed") }}
          <time v-if="failure.observedAtMs" :datetime="new Date(failure.observedAtMs).toISOString()">{{ new Date(failure.observedAtMs).toLocaleString() }}</time>
          <br>{{ failureReason(failure.code) }}
          <code v-if="errorCode"> · Windows {{ errorCode }}</code>
        </p>
        <aside id="connectionGuide" v-if="data && showGuide"
               aria-labelledby="guideTitle">
          <h3 id="guideTitle">{{ t("启用游戏连接","Enable game connection") }}</h3>
          <p v-if="session==='missing' || data.missingFiles.length">
            {{ t("请先补齐运行文件，再刷新状态。","Restore the missing runtime files, then refresh the status.") }}
          </p>
          <ol v-else>
            <li id="gameFirstHint" v-if="session==='gameFirst'">{{ t("没有可重连的会话，请先退出游戏。","No session is available to reconnect to. Close the game first.") }}</li>
            <li>{{ t("选择下方按钮启用连接。","Select Enable game connection below.") }}</li>
            <li>{{ t("如有 Windows 权限提示，请核对后确认。","If Windows asks for permission, review the prompt before approving.") }}</li>
            <li>{{ t("请从鹰角启动器正常启动游戏。","Start the game from the official launcher.") }}</li>
          </ol>
          <button id="enableConnection" v-if="!data.missingFiles.length" :disabled="pending || checking || !canEnable"
            @click="change('connect')">{{ t("启用游戏连接","Enable game connection") }}</button>
        </aside>
        <p v-if="data?.native && !state.connected && state.details" id="pluginHint">
          {{ t("核心已连接，本地战斗尚未响应。请查看下方插件状态，工作台会自动重连。","The core is online. Local Battle has not responded yet. Check the plugin status below. The workbench will reconnect automatically.") }}
        </p>
        <p v-if="waiting && session==='waiting'">{{ t("请从鹰角启动器正常启动游戏。","Start the game from the official launcher.") }}</p>
        <p v-if="waiting && session==='restart'">{{ t("请从官方启动器重新启动游戏。","Restart the game from the official launcher.") }}</p>
        <p v-if="data && waiting && data.phase" id="waitHint">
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
    <RuntimeLog :api="api" :pid="data?.native" />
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
#system .launch-error time {display:inline-block;margin-inline-start:8px;font-size:12px}
#system .launch-error.previous {color:#ffca74;background:#ffca740a}
#system .launch-error {color:#ffad99;border-left:3px solid currentColor;padding:6px 12px;background:#ee745310}
.prefs {border-top:1px solid var(--line);padding-top:10px}
.prefs label {display:block;cursor:pointer;margin:6px 0}
.prefs input {accent-color:var(--mint);margin:0 9px 0 0}
.prefs small {margin-left:22px}
.syslog {margin-top:16px}
.logbar {flex-wrap:wrap}
.logbar h2 {margin-right:auto}
.logbar input {flex:1;max-width:340px;min-width:150px}
@media(max-width:800px){.sysgrid {grid-template-columns:1fr}body.compact header .wrap{height:auto}#system section{padding:14px}}
</style>
