function trainingTools() {
  const tools = $("trainingTools");
  if (!tools) return;
  tools.hidden = !training[editing];
  if (tools.hidden) return;
  const all = $("maxSquad");
  all.disabled = !team.every(id => training[id]);
  const undo = $("undoTraining");
  undo.hidden = !undoTraining;
  function apply(ids, full) {
    const before = team.map(id => ({...(builds[id] ?? defaults(id))}));
    const next = before.map(m => ids.includes(m.id)
      ? promote(m,full,$("preferredSkill").value,$("preferredModule").value) : m);
    const changes = checked(next, team);
    Object.assign(builds, changes);
    save();
    undoTraining = before;
    slots();
  }
  $("maxLevel").onclick = () => apply([editing], false);
  $("maxMember").onclick = () => apply([editing], true);
  all.onclick = () => apply(team, true);
  undo.onclick = () => {
    Object.assign(builds, checked(undoTraining, team));
    save();
    slots();
  };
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
      presets = await postBattle({ action: "saveSlot", slot: slotIndex + 1, squad: snapshot() });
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
  if (op.skills.length) field(
    "skill",
    t("技能", "Skill"),
    [[0, none], ...op.skills.map((x, i) => [i + 1, "S" + (i + 1) + gate(x), !!gate(x)])],
    m.skill,
  );
  if (cap) field(
    "skillLevel",
    t("技能等级", "Skill rank"),
    nums(cap, (n) => (n > 7 ? t("专精 ", "M") + (n - 7) : n)),
    m.skillLevel,
  );
  if (op.modules.length) field(
    "module",
    t("模组", "Module"),
    [["", none], ...op.modules.map((x) => [x.id, x.code + " · " + x.name + gate(x), !!gate(x)])],
    m.module,
  );
  if (max) field("moduleLevel", t("模组等级", "Module rank"), nums(max), m.moduleLevel);
}

function save() {
  undoTraining = null;
  if ($("undoTraining")) $("undoTraining").hidden = true;
  if (presets.length && team.every((id) => training[id]))
    sessionStorage.training = JSON.stringify(team.map((id) => builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(team);
  battleBar();
}
