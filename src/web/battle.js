function battleBar() {
  if (mode === "system") return status();
  if (!info?.details || mode === "history" || !ready) return;
  const online = live?.connected;
  const canEnd = canReturn(live);
  const reason = launchBlock();
  const state = live?.suspended ? reason :
    online && live.ready && current?.preset
      ? t("暂不支持预设关卡", "Preset stage unavailable")
      : !online
        ? t("插件未连接", "Plugin offline")
        : live.queued
          ? t("等待启动", "Queued")
          : [
              live.ready ? t("主页就绪", "Ready") : t("等待主页", "Waiting for home"),
              t("启动中", "Starting"),
              t("本地战斗中", "In local battle"),
              t("正在返回", "Returning"),
              t("启动失败", "Failed"),
            ][live.phase];
  ArkUI.updateControls({
    mode, english: en, online: !!online, canEnd: !!canEnd, reason, state,
    sending: sending || !!live?.suspended, send: sendBattle, pull: pullTeam,
  });
  if (mode === "live") analysisPage();
}
function pullTeam() {
  if (!live?.connected || live.suspended || sending) return;
  const stage = stages.find((s) => s.id === live.stage);
  if (!stage || !valid(live.members)) return flash(t("当前预设不支持导入", "Unsupported preset"));
  if (presets.length) {
    try {
      return restore({ stage: live.stage, members: live.training });
    } catch {
      return flash(t("无法读取练度", "Cannot read training"));
    }
  }
  team = [...live.members];
  chosen = -1;
  save();
  load(stage);
}
async function pollBattle(initial = false) {
  if (!initial && (sending || reading || document.hidden)) return;
  reading = true;
  const generation = requestGeneration;
  try {
    const result = await json("battle");
    if (generation !== requestGeneration || result.error === "busy") return;
    const reconnect = !initial && !result.suspended && result.connected && (!live?.connected || live.instance !== result.instance);
    live = result.suspended ? { ...live, ...result, ready: false } : result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === requestGeneration) live = null;
  } finally {
    reading = false;
    battleBar();
    setTimeout(tick, live?.suspended ? 1000 : live?.owned ? 280 : live?.connected ? 700 : 3000);
  }
}
function tick() {
  if (sending || reading || document.hidden) {
    setTimeout(tick, 750);
    return;
  }
  pollBattle();
}
async function sendBattle(action) {
  if (sending || !live?.connected || live.suspended || !current) return;
  if (action === "end") {
    if (!canReturn(live)) return;
  } else if (launchBlock()) return;
  const payload = { action, instance: live.instance, stage: current.id, members: [...team] };
  if (action !== "end") payload.training = snapshot().members;
  requestGeneration++;
  sending = true;
  battleBar();
  try {
    const reply = await postBattle(payload);
    if (reply.suspended) {
      live = { ...live, suspended: true, ready: false };
      return;
    }
    if (reply.connected) live = reply;
    if (reply.connected && !reply.error && action === "start") {
      mode = "live";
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
    live = null;
    flash(t("未确认执行结果，请检查系统页", "No confirmation. Check System."));
  } finally {
    sending = false;
    battleBar();
  }
}
