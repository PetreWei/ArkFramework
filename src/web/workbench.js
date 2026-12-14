"use strict";
const $ = (id) => document.getElementById(id),
  esc = (v) => String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const token = location.hash.slice(1) || sessionStorage.session;
history.replaceState(null, "", "/");
if (token) sessionStorage.session = token;
const headers = { Authorization: "Bearer " + token };
async function api(path, method = "GET") {
  const r = await fetch("/api/v1/" + path, { headers, method });
  if (!r.ok) throw Error(String(r.status));
  return r;
}
async function json(path) {
  return (await api(path)).json();
}
let en = sessionStorage.lang === "en",
  mode = "stage",
  stages = [],
  ops = [],
  team = [],
  current,
  d,
  info,
  ready = false,
  connection = "loading",
  serial = 0;
let filter = -1,
  selected = -1,
  group = "*",
  zoom = 1,
  dx = 0,
  dy = 0,
  cell = null,
  showRoute = true;
const t = (zh, english) => (en ? english : zh);
const roles = {
  PIONEER: ["先锋", "Vanguard"],
  WARRIOR: ["近卫", "Guard"],
  TANK: ["重装", "Defender"],
  SNIPER: ["狙击", "Sniper"],
  CASTER: ["术师", "Caster"],
  MEDIC: ["医疗", "Medic"],
  SUPPORT: ["辅助", "Supporter"],
  SPECIAL: ["特种", "Specialist"],
};
const role = (o) => (roles[o.category] ? t(...roles[o.category]) : o.category);
function kind(e) {
  return e.id.endsWith("#f#")
    ? t("突袭", "Challenge")
    : e.id.endsWith("#s#")
      ? t("六星", "Six-star")
      : e.id.startsWith("tough_")
        ? t("磨难", "Adverse")
        : t("普通", "Normal");
}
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
function status() {
  $("status").textContent = {
    online: t("本地在线", "Local online"),
    loading: t("正在连接", "Connecting"),
    off: t("服务已断开", "Disconnected"),
    changed: t("索引已变更，请重启", "Index changed · Restart"),
  }[connection];
}
function nav() {
  document.documentElement.lang = en ? "en" : "zh-CN";
  $("lang").textContent = en ? "简中" : "EN";
  $("stop").title = t("关闭本地服务", "Stop local service");
  $("stop").setAttribute("aria-label", $("stop").title);
  status();
  battleBar();
  $("nav").innerHTML =
    '<button id="stageTab">' +
    t("关卡情报", "Stage intel") +
    '</button><button id="teamTab">' +
    t("编队管理", "Squad") +
    " · " +
    team.length +
    "/12</button>";
  $(mode + "Tab").className = "on";
  $("stageTab").onclick = () => {
    mode = "stage";
    render();
  };
  $("teamTab").onclick = () => {
    mode = "team";
    render();
  };
}
function render() {
  nav();
  if (!ready) return;
  if (mode === "team") roster();
  else stage();
}
$("lang").onclick = () => {
  en = !en;
  sessionStorage.lang = en ? "en" : "zh";
  render();
};
$("stop").onclick = async () => {
  if (!confirm(t("关闭服务？请先导出需要保留的编队。", "Stop service? Export your squad first to keep it.")))
    return;
  try {
    await api("stop", "POST");
  } finally {
    sessionStorage.removeItem("session");
    connection = "off";
    status();
  }
};
let category = "",
  squadPanel = false,
  showLabels = true;
const categories = {
  MAIN: ["主线", "Main"],
  SUB: ["支线", "Side"],
  ACTIVITY: ["活动", "Events"],
  DAILY: ["资源", "Supplies"],
  CAMPAIGN: ["剿灭", "Annihilation"],
  CLIMB_TOWER: ["保全派驻", "SSS"],
  GUIDE: ["教学", "Tutorial"],
};
function coordName(row, col) {
  let label = "";
  for (let n = row + 1; n; n = Math.floor((n - 1) / 26))
    label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label + (Number(col) + 1);
}
function pick() {
  const dialog = $("picker");
  dialog.innerHTML =
    '<div class="flex"><input type="search" id="search" placeholder="' +
    t("关卡名称、编号或 ID", "Name, code or ID") +
    '"><button id="close">✕</button></div><div id="categories"></div><div id="results"></div>';
  const input = $("search"),
    results = $("results");
  const counts = new Map([["", stages.length]]);
  for (const e of stages) counts.set(e.category, (counts.get(e.category) || 0) + 1);
  for (const id of [
    "",
    ...Object.keys(categories),
    ...Array.from(counts.keys()).filter((id) => id && !categories[id]),
  ]) {
    if (!counts.has(id)) continue;
    const b = document.createElement("button");
    b.textContent =
      (id ? (categories[id] ? t(...categories[id]) : id) : t("全部", "All")) + " · " + counts.get(id);
    b.setAttribute("aria-pressed", id === category);
    b.onclick = () => {
      category = id;
      for (const btn of $("categories").children) btn.setAttribute("aria-pressed", btn === b);
      search();
    };
    $("categories").append(b);
  }
  function search() {
    const q = input.value.trim().toLowerCase();
    const rows = stages.filter(
      (e) =>
        (!category || category === e.category) &&
        [e.name, e.code, e.id].some((x) => x.toLowerCase().includes(q)),
    );
    if (q) rows.sort((a, b) => Number(b.code.toLowerCase() === q) - Number(a.code.toLowerCase() === q));
    results.scrollTop = 0;
    results.replaceChildren();
    let n = 0;
    function more() {
      for (const e of rows.slice(n, n + 80)) {
        const b = document.createElement("button");
        b.className = "result" + (current === e ? " on" : "");
        b.innerHTML = "<b>" + esc(e.code) + "</b>" + esc(e.name) + "<small>" + kind(e) + "</small>";
        results.append(b);
        b.onclick = () => {
          dialog.close();
          load(e);
        };
      }
      n += 80;
    }
    more();
    results.onscroll = () => {
      if (n < rows.length && results.scrollTop + results.clientHeight >= results.scrollHeight - 30) more();
    };
    if (!rows.length) results.textContent = t("无匹配关卡", "No matches");
  }
  $("close").onclick = () => dialog.close();
  input.oninput = search;
  input.onkeydown = (e) => {
    if (e.key === "Enter") results.querySelector("button")?.click();
  };
  search();
  dialog.showModal();
  input.focus();
}
async function load(e) {
  current = e;
  sessionStorage.stage = e.id;
  const v = ++serial;
  d = null;
  filter = selected = -1;
  group = "*";
  zoom = 1;
  dx = dy = 0;
  cell = null;
  render();
  try {
    const next = info.details ? await json("stages/" + encodeURIComponent(e.id)) : false;
    if (serial !== v) return;
    d = next;
  } catch {
    if (serial !== v) return;
    d = false;
  }
  if (d?.events.length) selected = 0;
  if (mode === "stage") render();
}
function stage() {
  const app = $("app");
  if (!current) {
    app.textContent = t("未找到本地资源索引", "Local index unavailable");
    return;
  }
  app.innerHTML =
    '<div class="title"><button class="pick" id="choose"><b>' +
    esc(current.code) +
    "</b>" +
    esc(current.name) +
    "<small>" +
    kind(current) +
    '</small>⌄</button><div class="stats"></div></div>';
  $("choose").onclick = pick;
  if (!d) {
    app.append(
      d === null
        ? t("加载中…", "Loading…")
        : t(
            "此关卡详情不可用，请检查本地关卡数据和提供程序。",
            "Stage detail unavailable. Check local data and provider.",
          ),
    );
    return;
  }
  document.querySelector(".stats").innerHTML = [
    [t("波次", "Waves"), d.waves],
    [t("主线声明", "Main spawns"), d.total],
    [t("分支声明", "Branch spawns"), d.branchCount],
  ]
    .map(([a, b]) => "<span>" + a + "<b>" + b + "</b></span>")
    .join("");
  app.insertAdjacentHTML(
    "beforeend",
    '<div class="layout"><section><div class="head"><h2>' +
      t("战术地图", "Tactical map") +
      '</h2><div class="controls"><button id="coords"></button><button id="route"></button><button id="minus">−</button><button id="fit"></button><button id="plus">+</button></div></div><div id="field"></div><div class="legend">' +
      [
        ["#ff7565", t("入口", "Entry")],
        ["#61adff", t("目标点", "Goal")],
        ["#8899aa", t("高台", "High ground")],
        ["#ffd071", t("检查点连线", "Checkpoints")],
      ]
        .map(([c, n]) => '<span><i style="background:' + c + '"></i>' + n + "</span>")
        .join("") +
      '<span id="coord"></span></div></section><section id="side"><div id="switches"></div><div id="enemies"></div><div id="dock"></div></section></div><section id="timeline"></section>',
  );
  const toggle = () => {
    $("enemies").hidden = squadPanel;
    $("dock").hidden = !squadPanel;
    $("switches").innerHTML =
      '<button id="showEnemies">' +
      t("敌人情报", "Enemies") +
      " · " +
      d.enemies.length +
      '</button><button id="showSquad">' +
      t("编队", "Squad") +
      ' <span id="badge">' +
      team.length +
      "/12</span></button>";
    for (const id of ["showEnemies", "showSquad"]) {
      const squad = id === "showSquad";
      $(id).setAttribute("aria-pressed", squad === squadPanel);
      $(id).onclick = () => {
        squadPanel = squad;
        toggle();
      };
    }
    if (squadPanel && !$("slots")) roster($("dock"));
  };
  toggle();
  enemies();
  timeline();
  map();
}
function map() {
  const f = $("field"),
    rows = d.cells.length,
    cols = d.cells[0].length,
    W = cols * 50,
    H = rows * 50;
  const event = d.events[selected],
    path = event && !event.branch ? d.routes[event.route] : null;
  $("route").textContent = t("路线", "Route") + (path ? " " + (event.route + 1) : " —");
  $("route").disabled = !path;
  $("route").className = path && showRoute ? "on" : "";
  $("route").onclick = () => {
    showRoute = !showRoute;
    map();
  };
  let svg =
    '<svg viewBox="-16 -16 ' +
    (W + 32) +
    " " +
    (H + 32) +
    '"><defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#ffffff28" stroke-width="2"/></pattern></defs><g id="grid">';
  let labels = "";
  d.cells.forEach((row, y) =>
    row.forEach((c, x) => {
      const entry = c.key.startsWith("tile_start") || c.key === "tile_flystart",
        goal = c.key === "tile_end",
        wall = c.key === "tile_wall" || c.terrain === "RANGED",
        hole = c.key === "tile_hole",
        other = c.key !== "tile_road" && !wall && !entry && !goal;
      const fill = entry ? "#833a38" : goal ? "#20558b" : hole ? "#090f17" : wall ? "#647582" : "#344450",
        stroke = entry ? "#ff7868" : goal ? "#6ebaff" : wall ? "#95a6b1" : "#4b606d";
      svg +=
        '<g class="tile" data-x="' +
        x +
        '" data-y="' +
        y +
        '" transform="translate(' +
        x * 50 +
        " " +
        y * 50 +
        ')"><rect width="48" height="48" rx="2" fill="' +
        fill +
        '" stroke="' +
        stroke +
        '"/>';
      if (wall) svg += '<path d="M0 41h48v7H0" fill="#3b4a58"/><path d="M4 4h40" stroke="#adbac3"/>';
      if (entry || goal || other) svg += '<rect width="48" height="48" fill="url(#hatch)"/>';
      if (entry || goal)
        svg +=
          '<path d="' +
          (entry ? "M16 15l10 9-10 9m10-18 10 9-10 9" : "M14 14h20v13l-10 8-10-8Z") +
          '" fill="none" stroke="' +
          stroke +
          '" stroke-width="3"/>';
      if (showLabels && !entry && !goal)
        labels += `<text class="cellLabel" x="${x * 50 + 4}" y="${y * 50 + 13}">${coordName(rows - 1 - y, x)}</text>`;
      svg += '<rect width="48" height="48" fill="transparent"/></g>';
    }),
  );
  if (showRoute && path) {
    const points = path.map(([x, y]) => [x * 50 + 24, (rows - 1 - y) * 50 + 24]);
    svg +=
      '<g pointer-events="none"><polyline points="' +
      points.join(" ") +
      '" stroke="#ffd071" stroke-width="3" stroke-dasharray="6 5" fill="none"/>' +
      points
        .map(
          ([x, y]) =>
            '<circle cx="' + x + '" cy="' + y + '" r="5" fill="#ffd071" stroke="#473720" stroke-width="2"/>',
        )
        .join("") +
      "</g>";
  }
  f.innerHTML = svg + labels + "</g></svg>";
  $("coords").textContent = t("坐标", "Grid");
  $("coords").setAttribute("aria-pressed", showLabels);
  $("coords").onclick = () => {
    showLabels = !showLabels;
    map();
  };
  function transform() {
    zoom = Math.min(4, Math.max(1, zoom));
    dx = Math.max((-W * zoom) / 2, Math.min((W * zoom) / 2, dx));
    dy = Math.max((-H * zoom) / 2, Math.min((H * zoom) / 2, dy));
    if (zoom === 1) dx = dy = 0;
    $("grid").setAttribute(
      "transform",
      "translate(" +
        (dx + (W * (1 - zoom)) / 2) +
        " " +
        (dy + (H * (1 - zoom)) / 2) +
        ") scale(" +
        zoom +
        ")",
    );
    $("fit").textContent = Math.round(zoom * 100) + "%";
  }
  $("minus").onclick = () => {
    zoom -= 0.25;
    transform();
  };
  $("plus").onclick = () => {
    zoom += 0.25;
    transform();
  };
  $("fit").onclick = () => {
    zoom = 1;
    transform();
  };
  transform();
  f.onwheel = (e) => {
    e.preventDefault();
    zoom += e.deltaY > 0 ? -0.25 : 0.25;
    transform();
  };
  function inspect(tile) {
    if (!tile) return;
    const { x, y } = tile.dataset,
      c = d.cells[y][x];
    $("coord").textContent =
      coordName(rows - 1 - y, x) +
      "  (" +
      x +
      ", " +
      (rows - 1 - y) +
      ")  " +
      c.key.replace("tile_", "") +
      " · " +
      c.terrain;
  }
  let drag;
  f.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, dx, dy, e.target.closest(".tile")];
    f.setPointerCapture(e.pointerId);
  };
  f.onpointermove = (e) => {
    if (!drag) {
      if (!cell) inspect(e.target.closest(".tile"));
      return;
    }
    const scale = f.firstChild.getScreenCTM().a;
    dx = drag[2] + (e.clientX - drag[0]) / scale;
    dy = drag[3] + (e.clientY - drag[1]) / scale;
    transform();
  };
  f.onpointercancel = () => (drag = null);
  f.onlostpointercapture = () => (drag = null);
  f.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
      const tile = drag[4];
      cell =
        tile && cell !== tile.dataset.x + "," + tile.dataset.y ? tile.dataset.x + "," + tile.dataset.y : null;
      highlight();
    }
    drag = null;
  };
  function highlight() {
    f.querySelector(".sel")?.classList.remove("sel");
    $("coord").textContent = cols + " × " + rows;
    if (cell) {
      const [x, y] = cell.split(","),
        tile = f.querySelector('[data-x="' + x + '"][data-y="' + y + '"]');
      tile.classList.add("sel");
      inspect(tile);
    }
  }
  highlight();
  f.onpointerleave = () => {
    if (!cell) highlight();
  };
}

function enemies() {
  const box = $("enemies"),
    scroll = box.querySelector(".table")?.scrollTop || 0;
  box.innerHTML =
    '<div class="table"><div class="line labels"><button id="all">' +
    t("全部敌人", "All enemies") +
    "</button>" +
    t("生命,攻击,防御,数量", "HP,ATK,DEF,Qty")
      .split(",")
      .map((x) => "<span>" + x + "</span>")
      .join("") +
    "</div>" +
    d.enemies
      .map(
        (e, i) =>
          '<button class="line ' +
          (i === filter ? "on" : "") +
          '" title="' +
          esc(e.id) +
          " · RES " +
          esc(e.resist) +
          " · " +
          t("分支", "Branch") +
          " " +
          e.branchCount +
          '"><span class="flex"><img alt="" data-large data-id="' +
          esc(e.id) +
          '">' +
          esc(e.name) +
          "</span><span>" +
          esc(e.hp) +
          "</span><span>" +
          esc(e.attack) +
          "</span><span>" +
          esc(e.defense) +
          "</span><b>" +
          e.count +
          (e.branchCount ? " +" + e.branchCount : "") +
          "</b></button>",
      )
      .join("") +
    "</div>";
  const choose = (i) => {
    filter = i;
    group = "*";
    selected = d.events.findIndex((a) => i < 0 || a.enemy === i);
    showRoute = true;
    enemies();
    timeline();
    map();
  };
  $("all").onclick = () => choose(-1);
  $("all").className = filter < 0 ? "on" : "";
  box.querySelectorAll("button.line").forEach((b, i) => (b.onclick = () => choose(filter === i ? -1 : i)));
  box.querySelector(".table").scrollTop = scroll;
  pictures(box);
}
function timeline() {
  const box = $("timeline"),
    groups = new Map();
  d.events.forEach((a, i) => {
    if (filter >= 0 && a.enemy !== filter) return;
    const id = a.wave + "/" + a.fragment;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(i);
  });
  const label = (a) =>
    (a.branch ? t("分支 ", "Branch ") + esc(a.branch) : t("波次 ", "Wave ") + a.wave) +
    "  /  " +
    t("片段 ", "Fragment ") +
    a.fragment;
  box.innerHTML =
    '<div class="head"><h2>' +
    t("出兵时间轴", "Spawn timeline") +
    "</h2><small>" +
    t("片段内相对秒数 · 橙色为条件出兵", "Seconds within fragment · Amber = conditional") +
    '</small><select id="groups"><option value="*">' +
    t("全部片段", "All fragments") +
    "</option>" +
    Array.from(
      groups,
      ([id, list]) => '<option value="' + id + '">' + label(d.events[list[0]]) + "</option>",
    ).join("") +
    '</select></div><div class="scroll" id="events"></div>';
  $("groups").value = group;
  $("groups").onchange = (e) => {
    group = e.target.value;
    selected = (groups.get(group) || groups.values().next().value || [-1])[0];
    timeline();
    showRoute = true;
    map();
  };
  const sections = Array.from(groups).filter(([id]) => group === "*" || group === id);
  if (!sections.length) $("events").textContent = t("无出兵记录", "No spawns");
  let page = 0;
  function more() {
    for (const [, ids] of sections.slice(page, page + 10)) {
      const a = d.events[ids[0]],
        end = (b) => b.delay + Math.max(0, b.count - 1) * b.interval;
      const max = Math.max(5, Math.ceil(ids.reduce((m, i) => Math.max(m, end(d.events[i])), 0) / 5) * 5);
      let html =
        '<div class="group">' +
        label(a) +
        "　<small>" +
        t("波次 / 片段前延迟", "Wave / fragment delay") +
        "　" +
        a.waveDelay +
        "s / " +
        a.fragmentDelay +
        's</small></div><div class="event"><small></small><div class="track">';
      for (let n = 0; n <= 5; n++)
        html += '<span class="tick" style="left:' + n * 20 + '%">' + (max * n) / 5 + "s</span>";
      html += "</div></div>";
      for (const i of ids) {
        const b = d.events[i],
          left = (100 * b.delay) / max;
        html +=
          '<button data-event="' +
          i +
          '" class="event ' +
          (i === selected ? "on " : "") +
          (b.conditional ? "conditional" : "") +
          '" title="' +
          t("间隔 ", "Interval ") +
          b.interval +
          's"><span>' +
          esc(d.enemies[b.enemy].name) +
          " × " +
          b.count +
          '</span><div class="track"><em style="left:' +
          left +
          "%;width:" +
          ((end(b) - b.delay) * 100) / max +
          '%"></em>';
        for (let k = 0; k < b.count; k += Math.ceil(b.count / 80))
          html += '<i style="left:' + ((b.delay + k * b.interval) * 100) / max + '%"></i>';
        html +=
          "</div><small>+" +
          b.delay +
          "s　" +
          (b.conditional ? t("条件", "Cond.") : b.route >= 0 ? t("路线 ", "Route ") + (b.route + 1) : "—") +
          "</small></button>";
      }
      $("events").insertAdjacentHTML("beforeend", html);
    }
    page += 10;
  }
  more();
  $("events").onscroll = (e) => {
    let b = e.target;
    if (page < sections.length && b.scrollTop + b.clientHeight > b.scrollHeight - 100) more();
  };
  $("events").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    selected = +b.dataset.event;
    $("events").querySelector(".on")?.classList.remove("on");
    b.classList.add("on");
    showRoute = true;
    map();
    if ($("field").getBoundingClientRect().bottom < 150) $("field").scrollIntoView({ block: "center" });
  };
}
let search = "",
  profession = "",
  stars = "",
  page = 0,
  dragId = "",
  chosen = -1;
const lookup = (id) => ops.find((o) => o.id === id);
function base(o) {
  return o.code === "R001" ? "amiya" : o.id;
}
let training = {},
  presets = [],
  builds = {},
  slotIndex = 0,
  editing = "";
const unlocked = (m, [e, l]) => m.elite > e || (m.elite === e && m.level >= l);
function defaults(id) {
  return {
    id,
    elite: 0,
    level: training[id].levels[0],
    potential: 1,
    skill: 0,
    skillLevel: 1,
    module: "",
    moduleLevel: 0,
  };
}
function limits(m) {
  const op = training[m.id],
    skill = op.skills[m.skill - 1],
    mod = op.modules.find((x) => x.id === m.module);
  let cap = 0;
  if (skill && unlocked(m, skill.gate)) {
    cap = 1;
    for (const gate of skill.ranks) {
      if (!unlocked(m, gate) || cap === 10) break;
      cap++;
    }
  }
  return { cap, max: mod && unlocked(m, mod.gate) ? mod.max : 0 };
}
function checked(rows, ids) {
  if (!Array.isArray(rows) || rows.length !== ids.length) throw Error();
  return Object.fromEntries(
    rows.map((m, i) => {
      const op = training[ids[i]];
      const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
      if (
        !op ||
        m.id !== ids[i] ||
        !inRange(m.elite, 0, op.levels.length - 1) ||
        !inRange(m.level, 1, op.levels[m.elite]) ||
        !inRange(m.potential, 1, 6) ||
        !inRange(m.skill, 0, op.skills.length) ||
        typeof m.module !== "string"
      )
        throw Error();
      const { cap, max } = limits(m);
      if (!inRange(m.skillLevel, 1, m.skill ? cap : 1) || !inRange(m.moduleLevel, m.module ? 1 : 0, max))
        throw Error();
      return [m.id, Object.fromEntries(Object.keys(defaults(m.id)).map((k) => [k, m[k]]))];
    }),
  );
}
function snapshot() {
  return { stage: current.id, label: current.code, members: team.map((id) => builds[id] ?? defaults(id)) };
}
function restore(squad) {
  const ids = squad.members.map((m) => m.id),
    stage = stages.find((s) => s.id === squad.stage);
  if (!stage || !valid(ids)) throw Error();
  builds = checked(squad.members, ids);
  team = ids;
  editing = team[0];
  chosen = -1;
  save();
  load(stage);
}
function profiles() {
  const box = $("profiles");
  if (!presets.length) {
    box.hidden = true;
    return;
  }
  box.innerHTML =
    '<select id="squadSlot" aria-label="' +
    t("编队槽", "Squad slot") +
    '"></select><button id="recall">' +
    t("切换", "Load") +
    '</button><button id="storeTeam">' +
    t("保存编队", "Save squad") +
    "</button>";
  presets.forEach((p, i) => {
    const summary = p?.members?.length
      ? p.label + " · " + (lookup(p.members[0]?.id)?.name || "?") + " ×" + p.members.length
      : t("空", "Empty");
    $("squadSlot").add(new Option(t("编队 ", "Squad ") + (i + 1) + " / " + summary, i));
  });
  $("squadSlot").value = slotIndex;
  $("squadSlot").onchange = (e) => {
    slotIndex = +e.target.value;
    profiles();
  };
  $("recall").disabled = !presets[slotIndex];
  $("recall").onclick = () => {
    try {
      restore(presets[slotIndex]);
      flash(t("已切换编队", "Squad loaded"));
    } catch {
      flash(t("编队与当前数据不兼容", "Incompatible squad"));
    }
  };
  $("storeTeam").disabled = !team.length;
  $("storeTeam").onclick = async (e) => {
    if (presets[slotIndex] && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return;
    e.target.disabled = true;
    try {
      const r = await fetch("/api/v1/battle", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "saveSlot", slot: slotIndex + 1, squad: snapshot() }),
      });
      if (!r.ok) throw Error();
      presets = await r.json();
      flash(t("编队已保存到本机", "Squad saved locally"));
    } catch {
      flash(t("保存失败", "Save failed"));
    } finally {
      if ($("profiles")) profiles();
    }
  };
}
function editor() {
  const box = $("training");
  if (!team.includes(editing)) editing = team[0];
  const op = training[editing];
  box.hidden = !op;
  if (!op) return;
  const m = (builds[editing] ??= defaults(editing));
  box.replaceChildren();
  function field(key, title, values, selected, change) {
    const label = document.createElement("label"),
      control = document.createElement("select");
    label.textContent = title;
    control.id = "edit-" + key;
    for (const [value, name, disabled] of values) {
      const option = new Option(name, value);
      option.disabled = !!disabled;
      control.add(option);
    }
    control.value = selected;
    control.disabled = values.length <= 1;
    control.onchange = () => {
      if (change) change(control.value);
      else {
        m[key] = key === "module" ? control.value : +control.value;
        if (key === "elite") m.level = op.levels[m.elite];
        const { cap, max } = limits(m);
        if (!cap) m.skill = 0;
        m.skillLevel = Math.min(m.skillLevel, cap || 1);
        if (!max) m.module = "";
        m.moduleLevel = max ? Math.max(1, Math.min(max, m.moduleLevel)) : 0;
        save();
      }
      editor();
    };
    label.append(control);
    box.append(label);
  }
  const nums = (n, fmt = (x) => x) => Array.from({ length: n }, (_, i) => [i + 1, fmt(i + 1)]);
  const gate = (x) => (unlocked(m, x.gate) ? "" : " · E" + x.gate[0] + " Lv." + x.gate[1]);
  field(
    "id",
    t("配置干员", "Operator"),
    team.map((id) => [id, lookup(id).name]),
    editing,
    (id) => {
      editing = id;
      chosen = -1;
      slots();
    },
  );
  field(
    "elite",
    t("精英化", "Elite"),
    op.levels.map((_, i) => [i, "E" + i]),
    m.elite,
  );
  field("level", t("等级", "Level"), nums(op.levels[m.elite]), m.level);
  field("potential", t("潜能", "Potential"), nums(6), m.potential);
  const none = t("无", "None"),
    { cap, max } = limits(m);
  field(
    "skill",
    t("技能", "Skill"),
    [[0, none], ...op.skills.map((x, i) => [i + 1, "S" + (i + 1) + gate(x), !!gate(x)])],
    m.skill,
  );
  field(
    "skillLevel",
    t("技能等级", "Skill rank"),
    cap ? nums(cap, (n) => (n > 7 ? t("专精 ", "M") + (n - 7) : n)) : [[1, "—"]],
    m.skillLevel,
  );
  field(
    "module",
    t("模组", "Module"),
    [["", none], ...op.modules.map((x) => [x.id, x.code + " · " + x.name + gate(x), !!gate(x)])],
    m.module,
  );
  field("moduleLevel", t("模组等级", "Module rank"), max ? nums(max) : [[0, "—"]], m.moduleLevel);
}

function save() {
  if (presets.length && team.every((id) => training[id]))
    sessionStorage.training = JSON.stringify(team.map((id) => builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(team);
  nav();
}
function move(id, to) {
  if (!lookup(id)) return;
  const old = team.indexOf(id);
  if (old < 0) {
    if (team.some((x) => base(lookup(x)) === base(lookup(id))))
      return flash(t("同一干员的不同形态无法同时入队", "An alternate form is already assigned"));
    if (team.length >= 12) return flash(t("编队已满", "Squad full"));
  } else team.splice(old, 1);
  team.splice(to, 0, id);
  editing = id;
  chosen = -1;
  save();
  slots();
  cards();
}
function drag(b, id) {
  b.draggable = true;
  b.ondragstart = (e) => {
    dragId = id;
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  };
  b.ondragend = () => (dragId = "");
}
function slots() {
  const list = $("slots");
  list.replaceChildren();
  if ($("badge")) $("badge").textContent = team.length + "/12";
  if ($("total")) $("total").textContent = team.length + " / 12";
  for (let i = 0; i < 12; i++) {
    const b = document.createElement("div"),
      id = team[i];
    b.className = "slot" + (id ? " filled" : "") + (chosen === i ? " over" : "");
    b.tabIndex = 0;
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", i + 1 + " " + (id ? lookup(id).name : t("空位", "Empty")));
    b.innerHTML = id
      ? '<img data-id="' +
        esc(id) +
        '" alt=""><label>' +
        esc(lookup(id).name) +
        "</label><b>" +
        String(i + 1).padStart(2, "0") +
        '</b><button aria-label="' +
        t("移除", "Remove") +
        '">×</button>'
      : "+";
    if (id) {
      drag(b, id);
      b.querySelector("button").onclick = (e) => {
        e.stopPropagation();
        team.splice(i, 1);
        chosen = -1;
        save();
        slots();
        cards();
      };
    }
    b.onclick = () => {
      if (chosen >= 0 && chosen !== i) move(team[chosen], i);
      else {
        if (id) editing = id;
        chosen = id && chosen !== i ? i : -1;
        slots();
      }
    };
    b.onkeydown = (e) => {
      if (e.target === b && e.key === "Enter") b.click();
    };
    b.ondragover = (e) => {
      if (dragId) {
        e.preventDefault();
        b.classList.add("over");
      }
    };
    b.ondragleave = () => b.classList.remove("over");
    b.ondrop = (e) => {
      e.preventDefault();
      b.classList.remove("over");
      if (dragId) move(dragId, i);
      dragId = "";
    };
    list.append(b);
  }
  pictures(list);
  profiles();
  editor();
}
function cards() {
  const matches = ops.filter(
    (o) =>
      (!profession || o.category === profession) &&
      (!stars || o.rarity === +stars) &&
      [o.id, o.name, o.code].some((x) => x.toLowerCase().includes(search.trim().toLowerCase())),
  );
  if ($("quick"))
    for (const btn of $("quick").children) btn.setAttribute("aria-pressed", btn.dataset.role === profession);
  const list = $("cards");
  list.scrollTop = 0;
  list.replaceChildren();
  $("pages").textContent =
    matches.length + " · " + (matches.length ? page + 1 : 0) + " / " + Math.ceil(matches.length / 24);
  $("prev").disabled = page === 0;
  $("next").disabled = (page + 1) * 24 >= matches.length;
  for (const o of matches.slice(page * 24, page * 24 + 24)) {
    const b = document.createElement("button"),
      index = team.indexOf(o.id);
    b.className = "card" + (index >= 0 ? " on" : "");
    b.style.setProperty(
      "--rank",
      ["", "#ccc", "#a6df72", "#61bbfa", "#ceacff", "#ffcf73", "#ff9756"][o.rarity],
    );
    b.innerHTML =
      (mode === "stage" ? '<img data-id="' : '<img data-large data-id="') +
      esc(o.id) +
      '" alt=""><b>' +
      (index >= 0 ? "✓ " + (index + 1) : o.rarity + " ★") +
      "</b><label>" +
      esc(o.name) +
      "<small>" +
      esc(role(o)) +
      "</small></label>";
    b.title = o.id;
    drag(b, o.id);
    b.onclick = () => {
      if (index >= 0) {
        team.splice(index, 1);
        chosen = -1;
        save();
        slots();
        cards();
      } else move(o.id, team.length);
    };
    list.append(b);
  }
  pictures(list);
}
function roster(target = $("app")) {
  target.innerHTML =
    '<div class="title"><h1>' +
    t("本地编队", "Local squad") +
    '</h1><div class="flex"><button id="import">' +
    t("导入", "Import") +
    '</button><input hidden id="file" type="file" accept=".json"><button class="primary" id="export">' +
    t("导出编队", "Export squad") +
    '</button></div></div><section><div class="head"><h2 id="total"></h2><small>' +
    t(
      "点击或拖入干员 · 拖拽排序，或依次点击两个位置",
      "Click or drag to add · Drag to reorder or select two slots",
    ) +
    '</small><button id="clear">' +
    t("清空", "Clear") +
    '</button></div><div id="profiles"></div><div class="slots" id="slots"></div><div id="training"></div></section><div class="bar"><input id="query" type="search" placeholder="' +
    t("搜索干员、编号或 ID", "Operator name, code or ID") +
    '"><select id="role"><option value="">' +
    t("全部职业", "All classes") +
    "</option>" +
    Object.entries(roles)
      .map(([k, v]) => '<option value="' + k + '">' + t(...v) + "</option>")
      .join("") +
    '</select><select id="stars"><option value="">' +
    t("全部星级", "All rarities") +
    "</option>" +
    [6, 5, 4, 3, 2, 1].map((n) => '<option value="' + n + '">' + n + " ★</option>").join("") +
    '</select><div class="controls"><button id="prev">‹</button><span id="pages"></span><button id="next">›</button></div></div><div class="cards" id="cards"></div><footer>' +
    t(
      "点击队员调整练度。保存编队会记录关卡、顺序及练度。",
      "Select a member to edit. Saved squads include stage, order and training.",
    ) +
    "</footer>";
  if (target.id === "dock") {
    target.querySelector(".title").remove();
    target.querySelector(".head").remove();
    const quick = document.createElement("div");
    quick.id = "quick";
    target.querySelector(".bar").before(quick);
    for (const [id, names] of Object.entries(roles)) {
      const b = document.createElement("button");
      b.textContent = t(...names);
      b.dataset.role = id;
      b.onclick = () => {
        $("role").value = profession === id ? "" : id;
        $("role").onchange();
      };
      quick.append(b);
    }
  }
  $("query").value = search;
  $("role").value = profession;
  $("stars").value = stars;
  $("query").oninput =
    $("role").onchange =
    $("stars").onchange =
      () => {
        search = $("query").value;
        profession = $("role").value;
        stars = $("stars").value;
        page = 0;
        cards();
      };
  $("prev").onclick = () => {
    page--;
    cards();
  };
  $("next").onclick = () => {
    page++;
    cards();
  };
  if (target.id === "dock") {
    slots();
    cards();
    return;
  }
  $("clear").onclick = () => {
    if (confirm(t("清空当前编队？", "Clear squad?"))) {
      team = [];
      chosen = -1;
      save();
      slots();
      cards();
    }
  };
  $("export").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            presets.length ? { version: 2, ...snapshot() } : { version: 1, operators: team },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = "ark-squad.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $("import").onclick = () => $("file").click();
  $("file").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 16384) throw Error();
      const obj = JSON.parse(await f.text());
      if (obj.version === 2) return restore(obj);
      if (obj.version !== 1 || !valid(obj.operators)) throw Error();
      builds = {};
      team = obj.operators;
      chosen = -1;
      save();
      render();
    } catch {
      flash(t("导入失败，已保留原编队", "Invalid squad. Original kept."));
    } finally {
      e.target.value = "";
    }
  };
  slots();
  cards();
}
function valid(ids) {
  return (
    Array.isArray(ids) &&
    ids.length <= 12 &&
    ids.every(lookup) &&
    new Set(ids.map((x) => base(lookup(x)))).size === ids.length
  );
}
async function start() {
  nav();
  try {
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
    load(stages.find((s) => s.id === (sessionStorage.stage || "main_01-07")) || stages[0]);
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

let live = null,
  sending = false,
  reading = false,
  lastBar = "";
let meterActive = false,
  previousMeter = "";
function damageMeter() {
  const box = $("meter");
  box.hidden = false;
  const m = live?.damage,
    active = !!(live?.owned || live?.queued);
  if (active && !meterActive) box.open = true;
  meterActive = active;
  $("meterTitle").textContent = t("伤害统计", "Damage meter");
  const elapsed = m?.elapsed || 0;
  const rows = [...(m?.rows || [])].sort((a, b) => b.actual - a.actual);
  const total = rows.reduce((sum, r) => sum + r.actual, 0);
  const fmt = (value) =>
    value.toLocaleString(en ? "en-US" : "zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dps = (value) => (elapsed > 0 ? fmt(value / elapsed) : "—");
  const label = !live?.connected
    ? t("连接已断开", "Disconnected")
    : live.queued
      ? t("等待战斗事件", "Waiting for events")
      : !m?.available
        ? active
          ? t("统计未连接", "Meter unavailable")
          : t("等待本地战斗", "Waiting for a local battle")
        : !m.battle
          ? t("等待战斗事件", "Waiting for events")
          : m.ended || !active
            ? t("上次战斗", "Last battle")
            : t("实时", "Live");
  $("meterStatus").textContent =
    label +
    (m?.partial ? t(" · 部分数据", " · Partial") : "") +
    (m?.battle
      ? "  /  " +
        elapsed.toFixed(2) +
        " s  /  " +
        t("总伤害 ", "Total ") +
        fmt(total) +
        "  /  " +
        dps(total) +
        " DPS"
      : "");
  const body = rows.length
    ? "<table><thead><tr>" +
      [t("干员", "Operator"), t("实际伤害", "HP damage"), "DPS", t("占比", "Share")]
        .map((x) => "<th>" + x + "</th>")
        .join("") +
      "</tr></thead><tbody>" +
      rows
        .map((r) => {
          const percent = total > 0 ? (100 * r.actual) / total : 0;
          return (
            "<tr><td>" +
            esc(lookup(r.id)?.name || r.id) +
            "</td><td>" +
            fmt(r.actual) +
            "</td><td>" +
            dps(r.actual) +
            '</td><td><progress max="100" value="' +
            percent +
            '"></progress>' +
            percent.toFixed(2) +
            "%</td></tr>"
          );
        })
        .join("") +
      "</tbody></table>"
    : "";
  if (body !== previousMeter) previousMeter = $("meterRows").innerHTML = body;
}
function battleBar() {
  const bar = $("battle");
  if (!info?.details) return;
  bar.hidden = false;
  damageMeter();
  const online = live?.connected;
  const canEnd = online && (live.queued || (live.owned && [1, 2].includes(live.phase)));
  const canSend =
    online &&
    presets.length &&
    live.training &&
    team.every((id) => training[id]) &&
    live.ready &&
    current &&
    team.length &&
    !sending;
  const state = !online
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
  const nativeStage = online ? stages.find((s) => s.id === live.stage)?.code || live.stage : "";
  const summary = online ? esc(nativeStage) + " · " + live.members.length + "/12" : "";
  const html =
    "<b>" +
    state +
    '</b><small title="' +
    esc((live?.members || []).map((id) => lookup(id)?.name || id).join(" / ")) +
    '">' +
    summary +
    "</small>" +
    '<button id="pull" ' +
    (!online || sending ? "disabled" : "") +
    ">" +
    t("读取原生编队", "Pull native") +
    "</button>" +
    '<button id="sync" ' +
    (!canSend ? "disabled" : "") +
    ">" +
    t("同步到原生", "Sync to native") +
    "</button>" +
    '<button id="launch" class="primary" ' +
    (!canSend ? "disabled" : "") +
    ">" +
    t("开始本地战斗", "Start local battle") +
    " · " +
    esc(current?.code || "") +
    " (" +
    team.length +
    ")</button>" +
    '<button id="end" class="return" ' +
    (!canEnd || sending ? "disabled" : "") +
    ">" +
    t("结束并返回", "End & return") +
    "</button>";
  if (lastBar === html) return;
  lastBar = bar.innerHTML = html;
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
  $("sync").onclick = () => sendBattle("sync");
  $("launch").onclick = () => sendBattle("start");
  $("end").onclick = () => sendBattle("end");
}
async function pollBattle(initial = false) {
  if (!initial && (sending || reading || document.hidden)) return;
  reading = true;
  try {
    const result = await json("battle");
    if (!sending && result.error !== "busy") live = result;
  } catch {
    if (!sending) live = null;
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
  if (sending || !live?.connected) return;
  const payload = { action, instance: live.instance, stage: current.id, members: [...team] };
  if (action !== "end") payload.training = snapshot().members;
  sending = true;
  battleBar();
  try {
    const r = await fetch("/api/v1/battle", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) throw Error();
    const reply = await r.json();
    if (reply.connected) live = reply;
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
start();
