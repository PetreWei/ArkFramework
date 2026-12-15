async function load(e) {
  current = e;
  followStage = true;
  category = e.category || "";
  zone = e.zone || "";
  keywords = "";
  if (variant && kind(e) !== variant) variant = "";
  if (restriction && e.preset !== (restriction === "preset")) restriction = "";
  if (scope === "star" && !starred.has(e.id)) scope = "";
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
    '<div id="picker"></div><div class="title stageTitle"><div class="stepper"></div><div><div class="stagePath">' +
    esc(stagePath(current)) +
    '</div><h1 class="pick"><b>' +
    esc(current.code) +
    "</b>" +
    esc(current.name) +
    "<small>" +
    esc(kind(current)) +
    '</small></h1></div><div class="stats"></div><div id="battle"></div></div>';
  stagePicker();
  neighbours(stages, current).forEach((e, index) => {
    const b = document.createElement("button");
    b.textContent = index ? "›" : "‹";
    const label = index ? t("下一关", "Next stage") : t("上一关", "Previous stage");
    b.setAttribute("aria-label", label);
    b.title = e ? label + " · " + e.code + " " + e.name : label;
    b.disabled = !e;
    if (e) b.onclick = () => selectStage(e);
    app.querySelector(".stepper").append(b);
  });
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
