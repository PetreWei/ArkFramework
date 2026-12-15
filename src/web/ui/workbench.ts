import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {t, categories} from "./i18n"
import {api, json, changeSystem} from "./api"
import {roster, valid} from "./squads"
import {checked} from "./rules"
import {battleBar, pollBattle} from "./battle"
import {analysisPage} from "./analysis"
import {stage, load} from "./stage"
import {saveDraft, draftWriter, pendingDraft, readDraft} from "./draft"
import type {Stage} from "./stages"

document.title = "ArkFramework · Web " + location.port + " · " + document.title.split(" · ").pop();
export function shellSnapshot() {
  return { runtimeIssue: ws.uncertain ? "unconfirmed" : ws.live?.notice || "", mode: ws.mode, draftIssue: ws.draftIssue, english: ws.en, details: !!ws.info?.details, connection: ws.connection,
    suspended: !!ws.live?.suspended, connected: !!ws.live?.connected, owned: !!(ws.live?.owned || ws.live?.queued),
    ready: !!ws.live?.ready, scene: ws.live?.scene || "", instance: ws.live?.instance || "",
    meter: !!ws.live?.damage?.available };
}
const updateShell = ArkUI.mount({
  navigate(name) { ws.mode = name; saveDraft(); render(); },
  async language() {
    ws.variant = "";
    ws.en = !ws.en;
    sessionStorage.lang = ws.en ? "en" : "zh";
    render();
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
      status();
    } catch { flash(t("关闭失败", "Could not stop service")); }
  },
  read: () => json("system"),
  logs: async () => (await api("logs")).text(),
  change: changeSystem,
}, shellSnapshot());
export function status() { updateShell(shellSnapshot()); }
export function nav() {
  document.documentElement.lang = ws.en ? "en" : "zh-CN";
  status();
}
export function render() {
  nav();
  if (ws.mode === "system" || !ws.ready) return;
  if (ws.mode === "team") {
    roster();
    ArkUI.teamPage();
  } else if (ws.mode === "history") analysisPage();
  else if (ws.mode === "stage") stage();
  battleBar();
}
export function stagePath(s:Stage) {
  const name = categories[s.category] ? t(...categories[s.category]) : s.category;
  return s.area ? name + " / " + s.area : name;
}
export async function start() {
  nav();
  try {
    const prefs = await json("system");
    ws.en = !!prefs.english;
    document.body.classList.toggle("compact", !!prefs.compact);
    [ws.info, ws.stages, ws.ops] = await Promise.all(["status", "stages", "operators"].map(json));
    if (ws.info?.workspaceVersion !== 2) throw Error("Unsupported workspace API");
    try {
      const saved = JSON.parse(sessionStorage.squad || "[]");
      if (valid(saved)) ws.team = saved;
    } catch {
      sessionStorage.removeItem("squad");
    }
    if (ws.info.details) {
      try {
        const data = await json("training");
        for (const s of ws.stages) Object.assign(s, data.filters?.[s.id]);
        ws.training = data.ops;
        ws.presets = data.slots;
        if (sessionStorage.training) ws.builds = checked(JSON.parse(sessionStorage.training), ws.team);
      } catch {
        sessionStorage.removeItem("training");
      }
    }
    await readDraft();
    if (ws.info.details) {
      await pollBattle(true);
      if (!sessionStorage.squad && !sessionStorage.stage && ws.live?.connected && !ws.live.suspended && valid(ws.live.members)) {
        if (ws.live.training && ws.presets.length) {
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
    if (first) load(first, true); else render();
    await ArkUI.watchService(connection => {
      ws.connection = connection;
      status();
    });
  } catch {
    flash(t("无法连接，请重新启动工作台", "Cannot connect. Restart the workspace."));
  }
  ws.connection = "off";
  status();
}
start();
