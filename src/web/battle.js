const renderedControls = new WeakMap();
function battleBar() {
  if (mode === "system") status();
  const bar = $("battle");
  if (!info?.details || !bar) return;
  updateLive();
  const online = live?.connected;
  const canEnd = canReturn(live);
  const reason = launchBlock();
  const canSend = !reason;
  const state =
    online && live.ready && current?.preset
      ? t("预设关卡请使用原生面板", "Preset stage · Use native panel")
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
  const controls = [];
  const button = (id, label, enabled, style = "") =>
    controls.push(
      '<button id="' + id + '" class="' + style + '"' +
      (enabled && !sending ? "" : " disabled") + ">" + label + "</button>",
    );
  if (mode === "team") {
    button("pull", t("读取原生编队", "Pull native"), online);
    button("sync", t("同步到原生", "Sync to native"), canSend);
  }
  if (mode === "live" && online) controls.push("<b>" + state + "</b>");
  if (canEnd) button("end", t("结束并返回", "End & return"), true, "return");
  else if (mode !== "live") {
    if (reason) controls.push('<small role="status">' + esc(reason) + "</small>");
    button("launch", t("开始本地战斗", "Start local battle"), canSend, "primary");
  }
  const html = controls.join("");
  bar.title = mode === "live" ? "" : state;
  if (renderedControls.get(bar) === html) return;
  renderedControls.set(bar, html);
  bar.innerHTML = html;
  if ($("sync")) $("sync").onclick = () => sendBattle("sync");
  if ($("launch")) $("launch").onclick = () => sendBattle("start");
  if ($("end")) $("end").onclick = () => sendBattle("end");
  if (!$("pull")) return;
  $("pull").onclick = () => {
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
  };
}
async function pollBattle(initial = false) {
  if (!initial && (sending || reading || document.hidden)) return;
  reading = true;
  const generation = requestGeneration;
  try {
    const result = await json("battle");
    if (generation !== requestGeneration || result.error === "busy") return;
    const reconnect = !initial && result.connected && (!live?.connected || live.instance !== result.instance);
    live = result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === requestGeneration) live = null;
  } finally {
    reading = false;
    battleBar();
    setTimeout(tick, live?.owned ? 280 : live?.connected ? 700 : 3000);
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
  if (sending || !live?.connected || !current) return;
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
    if (reply.connected) live = reply;
    if (reply.connected && !reply.error && action === "start") {
      mode = "live";
      render();
    }
    if (reply.error) {
      flash(
        reply.error === "preset"
          ? t("预设关卡请使用原生面板", "Use the native panel for preset stages")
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
    flash(t("未确认执行结果，请检查原生面板", "No confirmation. Check native panel."));
  } finally {
    sending = false;
    battleBar();
  }
}
