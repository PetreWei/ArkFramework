function selectStage(e) {
  recentStages = [e.id, ...recentStages.filter((x) => x !== e.id)].slice(0, 24);
  sessionStorage.recentStages = JSON.stringify(recentStages);
  load(e);
}
function stagePicker() {
  const panel = $("picker");
  panel.innerHTML =
    '<div id="facets"><select id="categories"></select><select id="area"></select>' +
    '<select id="variant"></select><select id="restriction"></select><select id="scope"></select>' +
    '<input type="search" id="search" placeholder="' +
    t("编号、名称、章节、活动或 ID", "Code, name, chapter, event or ID") +
    '"><button id="reset">' + t("重置", "Reset") +
    '</button><button id="toggleResults" aria-controls="matches"></button></div>' +
    '<div id="matches" hidden><div id="hits" role="status"></div><div id="results"></div></div>';
  const input = $("search"),
    results = $("results");
  input.value = keywords;
  const counts = new Map([["", stages.length]]);
  for (const e of stages) counts.set(e.category, (counts.get(e.category) || 0) + 1);
  function facet(id, title, items, value, apply) {
    const el = $(id);
    el.setAttribute("aria-label", title);
    el.replaceChildren(new Option(title, ""));
    for (const [k, name] of items) el.add(new Option(name, k));
    el.value = value;
    el.onchange = () => {
      if (id === "categories" || id === "area") followStage = false;
      apply(el.value);
      search();
    };
  }
  function areas() {
    const zones = new Map();
    for (const s of stages)
      if (s.zone && (!category || category === s.category))
        zones.set(s.zone, category ? s.area : stagePath(s));
    facet(
      "area",
      t("全部章节与活动", "All chapters and events"),
      [...zones].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true })),
      zone,
      (v) => (zone = v),
    );
    $("area").hidden = !zones.size;
  }
  const types = [...new Set([...Object.keys(categories), ...counts.keys()])]
    .filter((id) => id && counts.has(id))
    .map((id) => [id, (categories[id] ? t(...categories[id]) : id) + " · " + counts.get(id)]);
  facet("categories", t("全部", "All") + " · " + stages.length, types, category, (value) => {
    category = value;
    zone = "";
    areas();
  });
  $("categories").setAttribute("aria-label", t("关卡分类", "Stage category"));
  areas();
  facet(
    "variant",
    t("全部难度", "All difficulties"),
    [...new Set(stages.map(kind))].map((x) => [x, x]),
    variant,
    (v) => (variant = v),
  );
  facet(
    "restriction",
    t("编队限制", "Squad rules"),
    [
      ["free", t("自由编队", "Custom")],
      ["preset", t("预设编队", "Preset")],
    ],
    restriction,
    (v) => (restriction = v),
  );
  $("restriction").hidden = !stages.some((s) => s.preset !== undefined);
  facet(
    "scope",
    t("所有关卡", "All stages"),
    [
      ["star", t("收藏", "Starred")],
      ["recent", t("最近选择", "Recent")],
    ],
    scope,
    (v) => (scope = v),
  );
  const toggle = $("toggleResults");
  function expand(open) {
    $("matches").hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? t("收起 ▴", "Hide ▴") : t("关卡 ▾", "Stages ▾");
  }
  function search() {
    expand(true);
    if (followStage && input.value.trim()) {
      // Direct code searches can cross chapters until a user explicitly scopes them.
      category = zone = "";
      $("categories").value = "";
      areas();
      followStage = false;
    }
    keywords = input.value;
    const q = keywords.trim().toLowerCase(),
      tokens = q.split(/[\s/／]+/);
    const rows = stages.filter(
      (s) =>
        (!category || category === s.category) &&
        (!zone || s.zone === zone) &&
        (!variant || kind(s) === variant) &&
        (!restriction || s.preset === (restriction === "preset")) &&
        (!scope || (scope === "star" ? starred.has(s.id) : recentStages.includes(s.id))) &&
        tokens.every((word) =>
          [s.code, s.id, s.name, stagePath(s), kind(s)].some((x) => x?.toLowerCase().includes(word)),
        ),
    );
    const rank = (s) =>
      q
        ? s.code.toLowerCase() === q || s.id.toLowerCase() === q
          ? 0
          : s.code.toLowerCase().startsWith(q)
            ? 1
            : 2
        : scope === "recent"
          ? recentStages.indexOf(s.id)
          : 0;
    rows.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.code.localeCompare(b.code, "en", { numeric: true }) ||
        Number(kind(a) !== t("普通", "Normal")) - Number(kind(b) !== t("普通", "Normal")),
    );
    $("hits").textContent = rows.length + " / " + stages.length + t(" 个关卡", " stages");
    results.scrollTop = 0;
    results.replaceChildren();
    let n = 0;
    function more() {
      for (const e of rows.slice(n, n + 60)) {
        const row = document.createElement("div"),
          b = document.createElement("button"),
          star = document.createElement("button");
        row.className = "stageChoice";
        b.className = "result" + (current === e ? " on" : "");
        b.innerHTML =
          "<b>" +
          esc(e.code) +
          "</b><span>" +
          esc(e.name) +
          "<small>" +
          esc(stagePath(e)) +
          "</small></span><small>" +
          esc(kind(e)) +
          (e.preset ? t(" · 预设", " · Preset") : "") +
          "</small>";
        b.title = stagePath(e) + " / " + e.code + " " + e.name + " · " + e.id;
        b.onclick = () => selectStage(e);
        function mark() {
          star.textContent = starred.has(e.id) ? "★" : "☆";
          star.setAttribute("aria-pressed", starred.has(e.id));
          star.setAttribute("aria-label", t("收藏 ", "Star ") + e.code + " " + kind(e));
        }
        mark();
        star.onclick = () => {
          if (starred.has(e.id)) starred.delete(e.id);
          else starred.add(e.id);
          sessionStorage.starred = JSON.stringify([...starred]);
          mark();
          if (scope === "star") search();
        };
        row.append(b, star);
        results.append(row);
      }
      n += 60;
    }
    more();
    results.onscroll = () => {
      if (n < rows.length && results.scrollTop + results.clientHeight >= results.scrollHeight - 40) more();
    };
    if (!rows.length)
      results.textContent = t("没有匹配项，请重置筛选。", "No matches. Reset filters to search again.");
  }
  $("reset").onclick = () => {
    followStage = false;
    keywords = category = zone = variant = restriction = scope = "";
    stagePicker();
    $("search").focus();
  };
  toggle.onclick = () => {
    if ($("matches").hidden) search();
    else expand(false);
  };
  panel.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape" && !$("matches").hidden) {
      e.preventDefault();
      expand(false);
      toggle.focus();
    }
  };
  input.oninput = search;
  input.onfocus = () => {
    if ($("matches").hidden) search();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) results.querySelector(".result")?.click();
  };
  expand(false);
}
