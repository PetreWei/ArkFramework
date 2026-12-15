import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {json, postBattle} from "./api"
import {t} from "./i18n"
import {render, status} from "./workbench"
import {load} from "./stage"
import {save, snapshot, restore} from "./training"
import {analysisPage} from "./analysis"
import {canReturn, launchBlock} from "./rules"
import {valid} from "./squads"

export function battleBar() {
  if (ws.ready) status();
  if (ws.mode === "system") return;
  if (!ws.info?.details || ws.mode === "history" || !ws.ready) return;
  const online = ws.live?.connected;
  const canEnd = canReturn(ws.live);
  const reason = launchBlock();
  const state = ws.live?.suspended ? reason :
    ws.live?.notice === "transition-timeout" ? t("场景切换超时，请查看系统日志", "Transition delayed · Check logs") :
    ws.live?.notice === "launch-failed" ? t("上次启动失败", "Previous launch failed") :
    online && ws.live?.ready && ws.current?.preset
      ? t("暂不支持预设关卡", "Preset stage unavailable")
      : !online
        ? t("插件未连接", "Plugin offline")
        : ws.live?.queued
          ? t("等待启动", "Queued")
          : [
              ws.live?.ready ? t("主页就绪", "Ready") : t("等待主页", "Waiting for home"),
              t("启动中", "Starting"),
              t("本地战斗中", "In local battle"),
              t("正在返回", "Returning"),
              t("启动失败", "Failed"),
            ][ws.live?.phase ?? 0];
  ArkUI.updateControls({
    mode: ws.mode, english: ws.en, online: !!online, canEnd: !!canEnd, reason, state,
    sending: ws.sending || !!ws.live?.suspended, send: sendBattle, pull: pullTeam,
  });
  if (ws.mode === "live") analysisPage();
}
export function pullTeam() {
  if (!ws.live?.connected || ws.live.suspended || ws.sending) return;
  const stage = ws.stages.find((s) => s.id === ws.live?.stage);
  if (!stage || !valid(ws.live.members)) return flash(t("当前预设不支持导入", "Unsupported preset"));
  if (ws.presets.length) {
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
    if (result.connected && !result.suspended) ws.uncertain = false;
    ws.live = result.suspended ? { ...ws.live, ...result, ready: false } : result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === ws.requestGeneration) ws.live = null;
  } finally {
    ws.reading = false;
    battleBar();
    setTimeout(tick, ws.live?.suspended ? 1000 : ws.live?.owned ? 280 : ws.live?.connected ? 700 : 3000);
  }
}
export function tick() {
  if (ws.sending || ws.reading || document.hidden) {
    setTimeout(tick, 750);
    return;
  }
  pollBattle();
}
export async function sendBattle(action:"start"|"sync"|"end") {
  if (ws.sending || !ws.live?.connected || ws.live.suspended || !ws.current) return;
  if (action === "end") {
    if (!canReturn(ws.live)) return;
  } else if (launchBlock()) return;
  if (!ws.live.instance) return;
  const payload = action==="end" ? { action, instance: ws.live.instance }
    : { action, instance: ws.live.instance, stage: ws.current.id, members: [...ws.team], training:snapshot().members };
  ws.requestGeneration++;
  ws.sending = true;
  battleBar();
  try {
    const reply = await postBattle(payload);
    if (reply.error === "unconfirmed") throw Error();
    if (reply.suspended) {
      ws.live = { ...ws.live, suspended: true, ready: false };
      return;
    }
    if (reply.connected) ws.live = reply;
    if (reply.connected && !reply.error && action === "start") {
      ws.mode = "live";
      render();
    }
    if (reply.error) {
      flash(
        reply.error === "preset"
          ? t("暂不支持预设关卡", "Preset stage unavailable")
          : t("请求未执行", "Request rejected") + " · " + reply.error,
      );
    } else if (!reply.connected) throw Error();
    else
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
    battleBar();
  }
}
