document.title = "ArkFramework · Web " + location.port + " · " + document.title.split(" · ").pop();
const $ = (id) => document.getElementById(id),
  esc = (v) => String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
function flash(msg) {
  $("toast").textContent = msg;
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => ($("toast").textContent = ""), 2300);
}
const urls = new Map();
async function image(img, id, portrait) {
  const path = (portrait ? "images/" : "avatars/") + encodeURIComponent(id);
  try {
    if (!urls.has(path))
      urls.set(
        path,
        api(path)
          .then((r) => r.blob())
          .then((blob) => URL.createObjectURL(blob)),
      );
    const url = await urls.get(path);
    if (img.isConnected) img.src = url;
    if (urls.size > 110) {
      const oldest = urls.keys().next().value;
      urls
        .get(oldest)
        .then((u) => URL.revokeObjectURL(u))
        .catch(() => {});
      urls.delete(oldest);
    }
  } catch {
    urls.delete(path);
    if (portrait && id.startsWith("char_")) return image(img, id, false);
    img.hidden = true;
  }
}
function pictures(root) {
  for (const img of root.querySelectorAll("img[data-id]"))
    image(img, img.dataset.id, img.hasAttribute("data-large"));
}
function shellSnapshot() {
  return { mode, english: en, details: !!info?.details, connection,
    connected: !!live?.connected, owned: !!(live?.owned || live?.queued),
    ready: !!live?.ready, scene: live?.scene || "", instance: live?.instance || "",
    meter: !!live?.damage?.available };
}
async function changeSystem(body) {
  const response = await fetch("/api/v1/system", {
    method: "POST", headers: { ...headers, "Content-Type": "text/plain" },
    body, signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw Error(String(response.status));
}
const updateShell = ArkUI.mount({
  navigate(name) { mode = name; render(); },
  async language() {
    variant = "";
    en = !en;
    sessionStorage.lang = en ? "en" : "zh";
    render();
    try { await changeSystem("english=" + Number(en)); }
    catch { flash(t("语言设置保存失败", "Language preference not saved")); }
  },
  async stop() {
    if (!confirm(t("关闭本地服务？请先保存编队。", "Stop local service? Save your squad first."))) return;
    try {
      await api("stop", "POST");
      sessionStorage.removeItem("session");
      connection = "off";
      status();
    } catch { flash(t("关闭失败", "Could not stop service")); }
  },
  read: () => json("system"),
  logs: async () => (await api("logs")).text(),
  change: changeSystem,
}, shellSnapshot());
function status() { updateShell(shellSnapshot()); }
function nav() {
  document.documentElement.lang = en ? "en" : "zh-CN";
  status();
}
let teamMounted = false;
function render() {
  nav();
  if (mode !== "stage") leaveStage();
  if (teamMounted && mode !== "team") {
    ArkUI.teamPage($("app"), false);
    teamMounted = false;
  }
  $("app").hidden = mode === "system";
  if ($("app").hidden) { $("app").replaceChildren(); return; }
  if (!ready) return;
  if (mode === "team") {
    roster();
    if (!teamMounted) {
      $("app").replaceChildren();
      ArkUI.teamPage($("app"), true);
      teamMounted = true;
    }
  }
  else if (mode === "history") historyPage();
  else if (mode === "live") {
    $("app").innerHTML =
      '<div class="title"><h1 id="analysisTitle"></h1><div id="battle"></div></div><section id="analysis"></section>';
  } else stage();
  battleBar();
}
function stagePath(s) {
  const name = categories[s.category] ? t(...categories[s.category]) : s.category;
  return s.area ? name + " / " + s.area : name;
}
function coordName(row, col) {
  let label = "";
  for (let n = row + 1; n; n = Math.floor((n - 1) / 26))
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label + (Number(col) + 1);
}
async function start() {
  nav();
  try {
    const prefs = await json("system");
    en = !!prefs.english;
    document.body.classList.toggle("compact", !!prefs.compact);
    [info, stages, ops] = await Promise.all(["status", "stages", "operators"].map(json));
    try {
      const saved = JSON.parse(sessionStorage.squad || "[]");
      if (valid(saved)) team = saved;
    } catch {
      sessionStorage.removeItem("squad");
    }
    if (info.details) {
      try {
        const data = await json("training");
        for (const s of stages) Object.assign(s, data.filters?.[s.id]);
        training = data.ops;
        presets = data.slots;
        if (sessionStorage.training) builds = checked(JSON.parse(sessionStorage.training), team);
      } catch {
        sessionStorage.removeItem("training");
      }
      await pollBattle(true);
      if (!sessionStorage.squad && !sessionStorage.stage && live?.connected && valid(live.members)) {
        if (live.training && presets.length) {
          try {
            builds = checked(live.training, live.members);
            sessionStorage.training = JSON.stringify(live.training);
          } catch {
            flash(t("原生练度无效", "Invalid training"));
            live = null;
          }
        }
        if (live) {
          team = live.members;
          sessionStorage.stage = live.stage;
          sessionStorage.squad = JSON.stringify(team);
        }
      }
    }
    ready = true;
    connection = "online";
    const first = stages.find((s) => s.id === (sessionStorage.stage || "main_01-07")) || stages[0];
    if (first) load(first); else render();
    let events;
    for (let i = 0; i < 6; i++) {
      events = await fetch("/api/v1/events", { headers });
      if (events.status !== 429) break;
      await new Promise((r) => setTimeout(r, 450));
    }
    if (!events.ok) throw Error();
    const reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      const frames = (pending + part.value).split("\n\n");
      pending = frames.pop();
      if (frames.some((f) => f.startsWith("event: index-changed"))) {
        connection = "changed";
        status();
      }
    }
  } catch {
    flash(t("无法连接，请重新启动工作台", "Cannot connect. Restart the workspace."));
  }
  connection = "off";
  status();
}


start();
