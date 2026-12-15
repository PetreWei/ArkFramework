import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {t} from "./i18n"
import {api, json, changeSystem, HttpError} from "./api"
import {roster} from "./squads"
import {checked, valid} from "./rules"
import {battleBar, pollBattle, pollDelay, acknowledge} from "./battle"
import {analysisPage} from "./analysis"
import {stage} from "./stage"
import {load} from "./selection"
import {draftWriter, pendingDraft, readDraft} from "./draft"
import {visiblePoll} from "./polling"
import {watch, watchEffect} from "vue"

document.title = "ArkFramework · Web " + location.port + " · " + document.title.split(" · ").pop();
export function shellSnapshot() {
  return { catalogIssue: ws.ready && !!ws.info?.catalog && !ws.catalogReady, storageIssue: ws.storageIssue, runtimeIssue: ws.uncertain ? "unconfirmed" : ws.live?.notice || "", mode: ws.mode, draftIssue: ws.draftIssue, english: ws.en, details: !!ws.info?.details, connection: ws.connection,
    suspended: !!ws.live?.suspended, connected: !!ws.live?.connected, owned: !!(ws.live?.owned || ws.live?.queued),
    ready: !!ws.live?.ready, scene: ws.live?.scene || "", instance: ws.live?.instance || "",
    meter: !!ws.live?.damage?.available };
}
ArkUI.mount({
  acknowledge,
  navigate(name) { ws.mode = name; },
  async language() {
    ws.variant = "";
    ws.en = !ws.en;
    sessionStorage.lang = ws.en ? "en" : "zh";
    try { await changeSystem("english=" + Number(ws.en)); }
    catch { flash(t("语言设置保存失败", "Language preference not saved")); }
  },
  async stop() {
    if (!confirm(t("关闭本地服务？请先保存编队。", "Stop local service? Save your squad first."))) return;
    try {
      await draftWriter;
      if (ws.draftIssue || pendingDraft)
        return flash(t("草稿尚未保存，请先导出编队", "Unsaved draft. Export the squad first."));
      await api("stop", "POST");
      sessionStorage.removeItem("session");
      ws.connection = "off";
    } catch { flash(t("关闭失败", "Could not stop service")); }
  },
  read: () => json("system"),
  logs: async () => (await api("logs")).text(),
  change: changeSystem,
}, shellSnapshot);
// Navigation belongs to this tab. It never acquires a shared draft revision.
watch(() => ws.mode, page => { sessionStorage.page = page })
watchEffect(() => { document.documentElement.lang = ws.en ? "en" : "zh-CN" })
watch(() => [ws.ready, ws.mode, ws.en, ws.current, ws.d], () => {
  if (!ws.ready || ws.mode === "system") return
  if (ws.mode === "team") {
    roster()
    ArkUI.teamPage()
  } else if (ws.mode === "history") analysisPage()
  else if (ws.mode === "stage") stage()
})
watch(() => [ws.ready, ws.mode, ws.en, ws.live, ws.sending, ws.uncertain, ws.current, ws.team, ws.d], battleBar)

export async function start() {
  try {
    const prefs = await json("system");
    ws.en = !!prefs.english;
    document.body.classList.toggle("compact", !!prefs.compact);
    [ws.info, ws.stages, ws.ops] = await Promise.all(["status", "stages", "operators"].map(json));
    if (ws.info?.workspaceVersion !== 4) {
      ws.connection = "incompatible";
      return;
    }
    try {
      const saved = JSON.parse(sessionStorage.squad || "[]");
      if (valid(saved)) ws.team = saved;
    } catch {
      sessionStorage.removeItem("squad");
    }
    if (ws.info.catalog) {
      const [data, slots] = await Promise.all([
        json("catalog").catch(() => null),
        ws.info.details ? json("squads").catch(() => null) : null,
      ]);
      if (data?.ops && data?.filters) {
        for (const s of ws.stages) Object.assign(s, data.filters[s.id]);
        ws.training = data.ops;
        ws.catalogReady = true;
        try {
          if (sessionStorage.training) ws.builds = checked(JSON.parse(sessionStorage.training), ws.team);
        } catch {
          sessionStorage.removeItem("training");
        }
      }
      if (Array.isArray(slots) && slots.length === 5) ws.presets = slots;
      else if (ws.info.details) ws.storageIssue = true;
    }
    await readDraft();
    if (ws.info.details) {
      await pollBattle(true);
      if (!sessionStorage.squad && !sessionStorage.stage && ws.live?.connected && !ws.live.suspended && valid(ws.live.members)) {
        if (ws.live.training && ws.catalogReady) {
          try {
            ws.builds = checked(ws.live.training, ws.live.members);
            sessionStorage.training = JSON.stringify(ws.live.training);
          } catch {
            flash(t("原生练度无效", "Invalid training"));
            ws.live = null;
          }
        }
        if (ws.live) {
          ws.team = ws.live.members!;
          sessionStorage.stage = ws.live.stage!;
          sessionStorage.squad = JSON.stringify(ws.team);
        }
      }
    }
    ws.ready = true;
    ws.connection = "online";
    const first = ws.stages.find((s) => s.id === (sessionStorage.stage || "main_01-07")) || ws.stages[0];
    if (first) load(first, true);
    const stopPoll = ws.info.details ? visiblePoll(pollBattle, pollDelay) : undefined;
    try {
      await ArkUI.watchService(connection => { ws.connection = connection; });
    } finally {
      stopPoll?.();
    }
    return;
  } catch (error) {
    if (error instanceof HttpError && [401,403].includes(error.status)) {
      ws.connection = "expired";
      return;
    }
    flash(t("无法连接，请重新启动工作台", "Cannot connect. Restart the workspace."));
  }
  ws.connection = "off";
}
start();
