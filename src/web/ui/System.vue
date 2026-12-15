<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue"
import type { Bridge, Snapshot, Settings } from "./main"

const {state,api} = defineProps<{state:Snapshot;api:Bridge}>()
const t = (zh:string,en:string) => state.english ? en : zh
const data = ref<Settings>()
const raw = ref(""), search = ref(""), severity = ref(""), pause = ref(false)
const pending = ref(false), error = ref(""), feedback = ref("")
let timer = 0, reading = false

async function refresh() {
  if (reading || document.hidden) return
  reading = true
  try {
    data.value = await api.read()
    if (!pause.value) raw.value = await api.logs()
    error.value = ""
  } catch {
    data.value = undefined
    error.value = t("无法读取系统状态","System unavailable")
  } finally { reading = false }
}
onMounted(() => { refresh(); timer = window.setInterval(refresh,1500) })
onUnmounted(() => clearInterval(timer))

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
const phaseLabel = computed(() => [
  "", t("正在启动","Starting"), t("等待游戏启动","Waiting for game"),
  t("等待游戏重新启动","Waiting for next launch"), t("正在加载","Loading"),
  t("已连接","Connected"), t("已停止，请检查加载器","Stopped · Check launcher"),
][data.value?.phase ?? 0])
const launcherLabel = computed(() => phaseLabel.value || [
  t("仅 Web","Web only"), t("可启动","Available"), t("已启动或正在启动","Starting or running"),
  t("核心已连接","Core online"), t("缺少运行文件","Missing files"), t("启动失败","Launch failed"),
][data.value?.launcher ?? 0])
const names = computed(() => [t("桌面布局","Desktop layout"),t("本地战斗","Local battle"),t("伤害统计","Damage meter")])
function pluginLabel(index:number) {
  const plugin = data.value!.plugins[index]
  if (plugin.state) return ["",t("运行中","Active"),t("已卸载","Unloaded"),t("失败","Failed"),t("处理中","Pending")][plugin.state]
  if (state.connected && (index===1 || (index===2 && state.meter))) return t("已连接","Connected")
  if (index === 0 && data.value!.browser && !plugin.installed) return t("可选","Optional")
  return plugin.installed ? t("已安装","Installed") : t("未安装","Missing")
}
async function change(body:string) {
  if (pending.value) return
  pending.value = true
  feedback.value = ""
  try {
    await api.change(body)
    feedback.value = t("已更新","Updated")
    if (body.startsWith("compact=")) document.body.classList.toggle("compact", body.endsWith("1"))
  } catch { feedback.value = t("操作未确认，请检查状态与日志","Not confirmed. Check status and logs.") }
  finally { pending.value = false; await refresh() }
}
function manage(index:number, action:number) {
  if (!data.value?.native || state.owned || pending.value) return
  const label = ["",t("加载","Load"),t("卸载","Unload"),t("重新加载","Reload")][action]
  if (action===1 || confirm(label+" · "+names.value[index]+"?"))
    change("plugin:"+index+":"+action+":"+data.value.native)
}
</script>

<template>
  <main id="system" class="wrap">
    <div class="title">
      <h1>{{ t("系统","System") }} <small>8.0</small> <small v-if="data?.build">· {{ data.build }}</small></h1>
      <span role="status">{{ error || feedback }}</span>
    </div>
    <div class="sysgrid">
      <section>
        <h2>{{ t("运行状态","Runtime") }}</h2>
        <dl>
          <div><dt>{{ t("本地服务","Local service") }}</dt><dd>{{ data ? "PID "+data.pid : "—" }}</dd></div>
          <div><dt>{{ t("系统托盘","System tray") }}</dt><dd>{{ data?.tray?t("运行中","Active"):t("不可用","Unavailable") }}</dd></div>
          <div v-if="data"><dt>{{ t("原生加载器","Native launcher") }}</dt><dd>{{ launcherLabel }}</dd></div>
          <div><dt>{{ t("原生核心","Native core") }}</dt><dd>{{ data?.native ? "PID "+data.native : state.connected?t("旧版已连接","Legacy connected"):t("未连接","Offline") }}</dd></div>
          <div v-if="data?.native"><dt>{{ t("当前界面","Active UI") }}</dt><dd>{{ data.headless ? t("仅浏览器","Browser only") : t("原生与浏览器","Native + browser") }}</dd></div>
          <div><dt>{{ t("游戏状态","Game state") }}</dt><dd>{{ state.connected ? state.owned?t("本地战斗中","Local battle"):state.ready?t("主页就绪","Ready"):state.scene || t("连接中","Connecting") : t("未连接","Offline") }}</dd></div>
        </dl>
        <p v-if="data?.launchFailed" class="launch-error" role="alert">
          {{ t("上次加载失败","Last launch failed") }}
          <span v-if="data.launchError"> · Windows {{ data.launchError }}</span>
          <br>{{ t("请查看加载器窗口中的详细信息。","Check the launcher window for details.") }}
        </p>
        <p v-if="data?.phase===2">{{ t("请从鹰角启动器正常启动游戏。","Start the game from the official launcher.") }}</p>
        <p v-if="data?.phase===3">{{ t("当前游戏未连接。加载器会等待下次启动。","The current game is offline. The launcher is waiting for the next launch.") }}</p>
        <p v-if="data && !data.phase && !state.connected && !data.native && [1,5].includes(data.launcher)">
          {{ data.tray ? t("右键任务栏托盘中的 ArkFramework，选择「启动原生加载器」。", "Right-click the ArkFramework tray icon and choose 启动原生加载器 (Start native launcher).") : t("托盘不可用，可运行 ArkFramework.exe --desktop。","Tray unavailable. Run ArkFramework.exe --desktop.") }}
        </p>
        <p v-if="data?.launcher && data.missingFiles.length" class="launch-error" role="status">
          {{ t("下次启动原生核心缺少以下文件","Missing files for the next native launch") }}
          <br><code>{{ data.missingFiles.join(" · ") }}</code>
        </p>
        <div class="prefs" v-if="data">
          <small v-if="data.browserBuild">{{ t("纯 Web 版 · 无桌面渲染组件","Web edition · No desktop renderer") }}</small>
          <template v-else>
            <label><input type="checkbox" :checked="!!data.browser" :disabled="pending" @change="change('browser=' + (data.browser?0:1))">{{ t("仅使用浏览器界面","Browser UI only") }}</label>
            <small v-if="data.native && !!data.headless !== !!data.browser" role="status">
              {{ t("界面模式已更改，下次启动原生核心时生效。重启网页不会切换当前模式。","Mode changed. The next core launch applies it. Refreshing this page keeps the current mode.") }}
            </small>
            <small v-else>{{ data.browser ? t("浏览器模式无需桌面布局插件","Desktop layout is optional in browser mode") : t("原生界面需要桌面布局插件","Native UI requires the desktop layout plugin") }}</small>
          </template>
          <label><input type="checkbox" :checked="!!data.compact" :disabled="pending" @change="change('compact=' + (data.compact?0:1))">{{ t("紧凑布局","Compact layout") }}</label>
        </div>
      </section>
      <section>
        <h2>{{ t("插件管理","Plugins") }}</h2>
        <div class="plugin" v-for="(p,i) in data?.plugins" v-show="!data?.browserBuild || i!==0" :key="p.name">
          <div><b>{{ names[i] }}</b><small>{{ p.name }}</small></div>
          <span :class="{good:p.state===1 || (!p.state && state.connected && (i===1 || i===2 && state.meter))}">{{ pluginLabel(i) }}</span>
          <div class="actions" v-if="data?.native && p.state">
            <button v-if="p.state===1" :disabled="pending||state.owned" @click="manage(i,3)">{{ t("重载","Reload") }}</button>
            <button :disabled="pending||state.owned||p.state===4" @click="manage(i,p.state===1?2:1)">{{ p.state===1?t("卸载","Unload"):t("加载","Load") }}</button>
          </div>
        </div>
        <p v-if="data && !data.native">{{ t("插件操作需要运行同目录的 8.0 原生核心。当前仅显示安装和连接状态。","Plugin actions require an 8.0 core in this runtime. Showing installation and connection status only.") }}</p>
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
#system dd {margin:0}
.plugin {padding:13px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.plugin div:first-child {flex:1;min-width:160px}
.plugin small {display:block;margin-top:3px}
#system p {margin:16px 0 0}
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
