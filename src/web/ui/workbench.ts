import {catalog, preferences, session, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {t,languages} from "./i18n"
import {localize} from "./localize"
import {api, json, changeSystem, expired, monitor, openSystem} from "./api"
import {parseIndex} from "./contract"
import {latestOperation} from "./stages"
import {restoreEditor} from "./startup"
import {connectSquad,flushSquad} from "./squads"
import {battleBar, pollBattle, pollDelay, acknowledge} from "./battle"
import {analysisPage} from "./analysis"
import {stage} from "./stage"
import {load} from "./selection"
import {draftWriter, pendingDraft, readDraft} from "./draft"
import {visiblePoll} from "./polling"
import {ref, watch, watchEffect} from "vue"

document.title = "ArkFramework · Web " + location.port + " · " + document.title.split(" · ").pop();
export function shellSnapshot() {
  return { catalogIssue: session.ready && !!session.info?.catalog && !catalog.catalogReady, storageIssue: squad.storageIssue, runtimeIssue: session.uncertain ? "unconfirmed" : session.live?.notice || "", mode: preferences.mode, draftIssue: squad.draftIssue, english: preferences.en, details: !!session.info?.details, connection: session.connection,
    suspended: !!session.live?.suspended, connected: !!session.live?.connected, owned: !!(session.live?.owned || session.live?.queued),
    ready: !!session.live?.ready, scene: session.live?.scene || "", instance: session.live?.instance || "",
    meter: !!session.live?.damage?.available };
}
async function checkConnection() {
  if(session.info?.details && session.connection==="online")await pollBattle()
}
ArkUI.mount({
  checkConnection,
  acknowledge,
  navigate(name) { preferences.mode = name; },
  async language(code) {
    if(!session.ready)return
    await localize(code,true)
  },
  async stop() {
    if (!confirm(t("退出工作台并停止由它启动的监视？游戏和外部会话将保持运行。", "Quit the workbench and stop any monitoring it started? The game and external sessions will stay open."))) return;
    try {
      await flushSquad();
      await draftWriter;
      if (squad.draftIssue || pendingDraft)
        return flash(t("草稿尚未保存，请先导出编队", "Unsaved draft. Export the squad first."));
      await api("stop", "POST");
      sessionStorage.removeItem("session");
      session.connection = "off";
    } catch { flash(t("关闭失败", "Could not stop service")); }
  },
  read: async signal => (await api("system","GET",signal)).json(),
  logs: async () => (await api("logs")).text(),
  change: changeSystem,
}, shellSnapshot);
// Navigation belongs to this tab. It never acquires a shared draft revision.
watch(() => preferences.mode, page => { sessionStorage.page = page })
watchEffect(() => { document.documentElement.lang = preferences.locale })
watch(() => [session.ready, preferences.mode, preferences.locale, catalog.current, catalog.d], () => {
  if (!session.ready || preferences.mode === "system") return
  if (preferences.mode === "history") analysisPage()
  else if (preferences.mode === "stage") stage()
})
watch(() => [session.ready, preferences.mode, preferences.locale, session.live, session.sending, session.uncertain, catalog.current, squad.team, catalog.d], battleBar)

function setBadge(name:string) {
  const link=document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if(!link || link.dataset.current===name || !Object.hasOwn(link.dataset,name))return
  const icon=link.dataset[name]
  if(!icon?.startsWith("data:image/svg+xml;base64,"))return
  link.href=icon
  link.dataset.current=name
}

export async function start() {
  try {
    const prefs = await json("system");
    preferences.locale = Object.hasOwn(languages,prefs.locale) ? prefs.locale : prefs.english ? "en" : "zh-CN";
    preferences.en = preferences.locale==="en";
    document.body.classList.toggle("compact", !!prefs.compact);
    const [status, stages, operators] = await Promise.all([json("status"), json("stages"), json("operators")]);
    const index = parseIndex(status, stages, operators);
    if (typeof index === "string") {
      session.connection = index;
      return;
    }
    session.info = index.info;
    catalog.stages = index.stages;
    catalog.ops = index.ops;
    await restoreEditor(session.info);
    await localize(preferences.locale);
    await readDraft();
    if (session.info.details) {
      await pollBattle(true);
      if(monitor) preferences.mode="live"
    }
    if(openSystem)preferences.mode="system"
    session.ready = true;
    session.connection = "online";
    const first = catalog.stages.find(s => s.id === sessionStorage.stage)
      ?? catalog.stages.find(s => s.id === catalog.recentStages[0])
      ?? latestOperation(catalog.stages.filter(s => s.category === "MAIN"))
      ?? catalog.stages[0];
    if (first) load(first, true);
    connectSquad();
    const visible=ref(!document.hidden)
    const visibility=()=>{visible.value=!document.hidden}
    document.addEventListener("visibilitychange",visibility)
    const focus=()=>{if(!session.live?.connected || session.live.suspended)void checkConnection()}
    window.addEventListener("focus",focus)
    const streaming=()=>!!(visible.value && preferences.mode==="live" && session.live?.owned &&
      !session.sending && !session.live.suspended && !session.live.queued && session.live.instance)
    let received=0
    const stopPoll = session.info.details ? visiblePoll(async()=>{
      if (!streaming() || Date.now()-received>1200) await pollBattle()
    }, pollDelay) : undefined;
    try {
      await ArkUI.watchService(connection => {
        session.connection=connection
        if(connection==="off" || connection==="expired")setBadge("offline")
      }, {
        badge:setBadge,
        enabled:streaming,
        subscribe:restart=>watch(streaming,()=>{received=0;restart()},{flush:"sync"}),
        receive:result=>{
          if(!streaming() || session.reading || !result?.connected || result.error ||
             result.instance!==session.live?.instance) return
          received=Date.now()
          session.live=result
        }
      });
    } finally {
      window.removeEventListener("focus",focus)
      document.removeEventListener("visibilitychange",visibility)
      stopPoll?.();
    }
    return;
  } catch (error) {
    if (expired(error)) {
      session.connection = "expired";
      return;
    }
    flash(t("无法连接，请重新启动工作台", "Cannot connect. Restart the workspace."));
  }
  session.connection = "off";
}
start();
