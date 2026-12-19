import {catalog, preferences, session, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {t,languages} from "../i18n/i18n"
import {localize} from "../i18n/localize"
import {api, json, changeSystem, expired, monitor, openSystem} from "../api/api"
import {parseIndex} from "../api/apiContract"
import {latestOperation} from "../operation/stage/stageCatalog"
import {restoreEditor} from "./startup"
import {connectSquad,flushSquad} from "../operation/squad/squads"
import {battleBar, pollBattle, acknowledge} from "../operation/battle"
import {analysisPage} from "../operation/intelligence/analysis"
import {stage} from "../operation/stage/useStageSelection"
import {load} from "../operation/stage/selection"
import {draftWriter, pendingDraft, readDraft} from "../operation/draft"
import {checkConnection,watchRuntime} from "../api/battleSubscription"
import {watch, watchEffect} from "vue"

document.title = "ArkFramework · Web " + location.port + " · " + document.title.split(" · ").pop();
export function shellSnapshot() {
  return { catalogIssue: session.ready && !!session.info?.catalog && !catalog.catalogReady, storageIssue: squad.storageIssue, runtimeIssue: session.uncertain ? "unconfirmed" : session.live?.notice || "", mode: preferences.mode, draftIssue: squad.draftIssue, english: preferences.en, details: !!session.info?.details, connection: session.connection,
    suspended: !!session.live?.suspended, connected: !!session.live?.connected, owned: !!(session.live?.owned || session.live?.queued),
    ready: !!session.live?.ready, scene: session.live?.scene || "", instance: session.live?.instance || "",
    meter: !!session.live?.damage?.available };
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
    await watchRuntime()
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
