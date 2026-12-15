import {catalog, preferences, session, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {json, postBattle} from "./api"
import {t} from "./i18n"
import {load} from "./selection"
import {save, snapshot, restore} from "./training"
import {analysisPage} from "./analysis"
import {canReturn, launchBlock, valid, runtimePhase} from "./rules"

export function battleBar() {
  if (preferences.mode === "system") return;
  if (!session.info?.details || preferences.mode === "history" || !session.ready) return;
  const online = session.live?.connected;
  const canEnd = !session.uncertain && canReturn(session.live);
  const reason = launchBlock();
  const phase = runtimePhase(session.live);
  const state = session.uncertain || phase === "suspended" ? reason :
    session.live?.notice === "transition-timeout" ? t("场景切换超时，请查看系统日志", "Transition delayed · Check logs") :
    session.live?.notice === "launch-failed" ? t("上次启动失败", "Previous launch failed") : {
      offline: t("插件未连接", "Plugin offline"),
      queued: t("等待启动", "Queued"),
      ready: catalog.current?.preset ? t("暂不支持预设关卡", "Preset stage unavailable") : t("主页就绪", "Ready"),
      waiting: t("等待主页", "Waiting for home"),
      starting: t("启动中", "Starting"),
      active: t("本地战斗中", "In local battle"),
      busy: t("场景切换中", "Changing scene"),
      returning: t("正在返回", "Returning"),
      failed: t("启动失败", "Failed"),
    }[phase];
  ArkUI.updateControls({
    mode: preferences.mode, english: preferences.en, online: !!online, canEnd: !!canEnd, reason, state,
    sending: session.sending || session.uncertain || !!session.live?.suspended, send: sendBattle, pull: pullTeam,
  });
  if (preferences.mode === "live") analysisPage();
}
export function pullTeam() {
  if (!session.live?.connected || session.live.suspended || session.sending) return;
  const stage = catalog.stages.find((s) => s.id === session.live?.stage);
  if (!stage || !valid(session.live.members)) return flash(t("当前预设不支持导入", "Unsupported preset"));
  if (catalog.catalogReady) {
    try {
      return restore({ stage: stage.id, members: session.live.training ?? [] });
    } catch {
      return flash(t("无法读取练度", "Cannot read training"));
    }
  }
  squad.team = [...session.live.members];
  squad.chosen = -1;
  save();
  load(stage);
}
export async function pollBattle(initial = false) {
  if (!initial && (session.sending || session.reading || document.hidden)) return;
  session.reading = true;
  const generation = session.requestGeneration;
  try {
    const result = await json("battle");
    if (generation !== session.requestGeneration || result.error === "busy") return;
    const reconnect = !initial && !result.suspended && result.connected && (!session.live?.connected || session.live.instance !== result.instance);
    session.live = result.suspended ? { ...session.live, ...result, ready: false } : result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === session.requestGeneration) session.live = null;
  } finally {
    session.reading = false;
  }
}

export function pollDelay() {
  if (session.live?.suspended) return 1000;
  if (!session.live?.connected) return 3000;
  if (session.live.queued || session.live.owned) return 280;
  return preferences.mode === "history" ? 2500 : preferences.mode === "live" ? 700 : 1400;
}
// A fresh snapshot proves connectivity, never the outcome of a lost command.
// Acknowledging only unlocks the UI. No command is replayed.
export function acknowledge() {
  if (!session.uncertain || !session.live?.connected || !session.live.instance || session.live.suspended || session.sending) return;
  session.uncertain = false;
  sessionStorage.removeItem("unconfirmed");
}
export async function sendBattle(action:"start"|"sync"|"end") {
  if (session.uncertain || session.sending || !session.live?.connected || session.live.suspended || !catalog.current) return;
  if (action === "end") {
    if (!canReturn(session.live)) return;
  } else if (launchBlock()) return;
  if (!session.live.instance) return;
  const payload = action==="end" ? { action, instance: session.live.instance }
    : { action, instance: session.live.instance, stage: catalog.current.id, members: [...squad.team], training:snapshot().members };
  session.requestGeneration++;
  session.sending = true;
  try {
    // Reloading mid-request loses the response, so mark the tab before sending.
    sessionStorage.unconfirmed = "1";
    const reply = await postBattle(payload);
    if (reply.error === "unconfirmed" || (!reply.connected && !reply.error && !reply.suspended)) throw Error();
    sessionStorage.removeItem("unconfirmed");
    if (reply.suspended) {
      session.live = { ...session.live, suspended: true, ready: false };
      return;
    }
    if (reply.connected) session.live = reply;
    else if (reply.error) session.live = null;
    if (reply.connected && !reply.error && action === "start") {
      preferences.mode = "live";
    }
    if (reply.error) {
      flash(
        reply.error === "preset"
          ? t("暂不支持预设关卡", "Preset stage unavailable")
          : t("请求未执行", "Request rejected") + " · " + reply.error,
      );
    } else
      flash(
        action === "sync"
          ? t("已更新原生草稿", "Native draft updated")
          : action === "start"
            ? t("启动请求已接收", "Launch queued")
            : t("正在返回", "Returning"),
      );
  } catch {
    session.uncertain = true;
    session.live = null;
    flash(t("未确认执行结果，请检查系统页", "No confirmation. Check System."));
  } finally {
    session.sending = false;
  }
}
