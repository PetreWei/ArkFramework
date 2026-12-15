import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {json, postBattle} from "./api"
import {t} from "./i18n"
import {load} from "./selection"
import {save, snapshot, restore} from "./training"
import {analysisPage} from "./analysis"
import {canReturn, launchBlock, valid, runtimePhase} from "./rules"

export function battleBar() {
  if (ws.mode === "system") return;
  if (!ws.info?.details || ws.mode === "history" || !ws.ready) return;
  const online = ws.live?.connected;
  const canEnd = !ws.uncertain && canReturn(ws.live);
  const reason = launchBlock();
  const phase = runtimePhase(ws.live);
  const state = ws.uncertain || phase === "suspended" ? reason :
    ws.live?.notice === "transition-timeout" ? t("场景切换超时，请查看系统日志", "Transition delayed · Check logs") :
    ws.live?.notice === "launch-failed" ? t("上次启动失败", "Previous launch failed") : {
      offline: t("插件未连接", "Plugin offline"),
      queued: t("等待启动", "Queued"),
      ready: ws.current?.preset ? t("暂不支持预设关卡", "Preset stage unavailable") : t("主页就绪", "Ready"),
      waiting: t("等待主页", "Waiting for home"),
      starting: t("启动中", "Starting"),
      active: t("本地战斗中", "In local battle"),
      busy: t("场景切换中", "Changing scene"),
      returning: t("正在返回", "Returning"),
      failed: t("启动失败", "Failed"),
    }[phase];
  ArkUI.updateControls({
    mode: ws.mode, english: ws.en, online: !!online, canEnd: !!canEnd, reason, state,
    sending: ws.sending || ws.uncertain || !!ws.live?.suspended, send: sendBattle, pull: pullTeam,
  });
  if (ws.mode === "live") analysisPage();
}
export function pullTeam() {
  if (!ws.live?.connected || ws.live.suspended || ws.sending) return;
  const stage = ws.stages.find((s) => s.id === ws.live?.stage);
  if (!stage || !valid(ws.live.members)) return flash(t("当前预设不支持导入", "Unsupported preset"));
  if (ws.catalogReady) {
    try {
      return restore({ stage: stage.id, members: ws.live.training ?? [] });
    } catch {
      return flash(t("无法读取练度", "Cannot read training"));
    }
  }
  ws.team = [...ws.live.members];
  ws.chosen = -1;
  save();
  load(stage);
}
export async function pollBattle(initial = false) {
  if (!initial && (ws.sending || ws.reading || document.hidden)) return;
  ws.reading = true;
  const generation = ws.requestGeneration;
  try {
    const result = await json("battle");
    if (generation !== ws.requestGeneration || result.error === "busy") return;
    const reconnect = !initial && !result.suspended && result.connected && (!ws.live?.connected || ws.live.instance !== result.instance);
    ws.live = result.suspended ? { ...ws.live, ...result, ready: false } : result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === ws.requestGeneration) ws.live = null;
  } finally {
    ws.reading = false;
  }
}

export function pollDelay() {
  if (ws.live?.suspended) return 1000;
  if (!ws.live?.connected) return 3000;
  if (ws.live.queued || ws.live.owned) return 280;
  return ws.mode === "history" ? 2500 : 700;
}
// A fresh snapshot proves connectivity, never the outcome of a lost command.
// Acknowledging only unlocks the UI. No command is replayed.
export function acknowledge() {
  if (!ws.uncertain || !ws.live?.connected || !ws.live.instance || ws.live.suspended || ws.sending) return;
  ws.uncertain = false;
  sessionStorage.removeItem("unconfirmed");
}
export async function sendBattle(action:"start"|"sync"|"end") {
  if (ws.uncertain || ws.sending || !ws.live?.connected || ws.live.suspended || !ws.current) return;
  if (action === "end") {
    if (!canReturn(ws.live)) return;
  } else if (launchBlock()) return;
  if (!ws.live.instance) return;
  const payload = action==="end" ? { action, instance: ws.live.instance }
    : { action, instance: ws.live.instance, stage: ws.current.id, members: [...ws.team], training:snapshot().members };
  ws.requestGeneration++;
  ws.sending = true;
  try {
    // Reloading mid-request loses the response, so mark the tab before sending.
    sessionStorage.unconfirmed = "1";
    const reply = await postBattle(payload);
    if (reply.error === "unconfirmed" || (!reply.connected && !reply.error && !reply.suspended)) throw Error();
    sessionStorage.removeItem("unconfirmed");
    if (reply.suspended) {
      ws.live = { ...ws.live, suspended: true, ready: false };
      return;
    }
    if (reply.connected) ws.live = reply;
    else if (reply.error) ws.live = null;
    if (reply.connected && !reply.error && action === "start") {
      ws.mode = "live";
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
    ws.uncertain = true;
    ws.live = null;
    flash(t("未确认执行结果，请检查系统页", "No confirmation. Check System."));
  } finally {
    ws.sending = false;
  }
}
