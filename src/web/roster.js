function operatorFilters(target) {
  const bar = target.querySelector(".bar");
  const box = document.createElement("details");
  box.className = "opFilters";
  const summary = document.createElement("summary");
  const fields = document.createElement("div");
  box.append(summary, fields);
  bar.after(box);
  function refresh() {
    fields.replaceChildren();
    const count = Object.values(opFilters).filter(Boolean).length;
    summary.textContent = t("更多筛选", "More filters") + (count ? " · " + count : "");
    for (const [key,title] of [
      ["branch",t("全部分支", "All branches")],
      ["position",t("部署位置", "Position")],
      ["factions",t("全部阵营", "All factions")],
    ]) {
      const select = document.createElement("select");
      select.setAttribute("aria-label",title);
      select.add(new Option(title, ""));
      const values = ops.filter(o => !profession || o.category === profession)
        .flatMap(o => training[o.id]?.[key] || []);
      const labels = { MELEE:t("近战","Melee"), RANGED:t("远程","Ranged"), ALL:t("不限","Any tile") };
      for (const v of [...new Set(values)].sort((a,b) => a.localeCompare(b,"zh")))
        select.add(new Option(labels[v] || v, v));
      select.value = opFilters[key];
      if (select.selectedIndex < 0) select.value = opFilters[key] = "";
      select.onchange = () => {
        opFilters[key] = select.value;
        page = 0;
        refresh();
        cards();
        fields.querySelectorAll("select")[["branch","position","factions"].indexOf(key)].focus();
      };
      fields.append(select);
    }
    const reset = document.createElement("button");
    reset.textContent = t("重置筛选","Reset filters");
    reset.onclick = () => {
      for (const k in opFilters) opFilters[k] = "";
      $("query").value = $("role").value = $("stars").value = "";
      $("role").onchange();
      refresh();
    };
    fields.append(reset);
  }
  refresh();
  box.hidden = !ops.some(o => training[o.id]?.branch);
  box.open = Object.values(opFilters).some(Boolean);
  return refresh;
}
const lookup = (id) => ops.find((o) => o.id === id);
function base(o) {
  return o.code === "R001" ? "amiya" : o.id;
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
  trainingTools();
}
function cards() {
  const matches = ops.filter(
    (o) =>
      (!profession || o.category === profession) &&
      (!stars || o.rarity === +stars) &&
      matchMeta(training[o.id], opFilters) &&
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
    '<div class="title teamTitle"><h1>' +
    esc(current ? current.code + " " + current.name : t("本地编队", "Local squad")) +
    '</h1><div class="flex"><button id="import">' +
    t("导入", "Import") +
    '</button><input hidden id="file" type="file" accept=".json"><button id="export">' +
    t("导出", "Export") +
    "</button></div>" +
    (target.id === "dock" ? "" : '<div id="battle"></div>') +
    '</div><section><div class="head"><h2 id="total"></h2><small>' +
    t(
      "点击或拖入干员 · 拖拽排序，或依次点击两个位置",
      "Click or drag to add · Drag to reorder or select two slots",
    ) +
    '</small><button id="clear">' +
    t("清空", "Clear") +
    '</button></div><div id="profiles"></div><div class="slots" id="slots"></div><div id="training"></div>' +
    '<div id="trainingTools" hidden><button id="maxLevel">' + t("精英满级","Max level") +
    '</button><button id="maxMember">' + t("满练度","Max build") +
    '</button><button id="maxSquad">' + t("全队满练度","Max squad") +
    '</button><button id="undoTraining" hidden>' + t("撤销","Undo") +
    '</button><details><summary>' + t("满练度偏好","Build preferences") +
    '</summary><select id="preferredSkill" aria-label="' + t("优先技能","Preferred skill") +
    '"><option value="">' + t("保留技能，默认 S1","Keep skill or S1") +
    '</option><option value="1">S1</option><option value="2">S2</option><option value="3">S3</option></select>' +
    '<select id="preferredModule" aria-label="' + t("优先模组","Preferred module") +
    '"><option value="">' + t("保留模组，优先 X","Keep module or X") +
    '</option><option>X</option><option>Y</option><option>Z</option><option value="none">' +
    t("不装备","Unequip") + '</option></select></details></div></section><div class="bar"><input id="query" type="search" placeholder="' +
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
  const updateFilters = operatorFilters(target);
  $("query").value = search;
  $("role").value = profession;
  $("stars").value = stars;
  $("query").oninput =
    $("role").onchange =
    $("stars").onchange =
      () => {
        search = $("query").value;
        const changed = profession !== $("role").value;
        profession = $("role").value;
        if (changed) updateFilters();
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
