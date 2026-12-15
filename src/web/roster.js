function valid(ids) {
  return (
    Array.isArray(ids) &&
    ids.length <= 12 &&
    ids.every(lookup) &&
    new Set(ids.map((x) => base(lookup(x)))).size === ids.length
  );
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
  roster();
}
function removeMember(i) {
  team.splice(i, 1);
  chosen = -1;
  save();
  roster();
}
function chooseSlot(i) {
  if (chosen >= 0 && chosen !== i) return move(team[chosen], i);
  if (team[i]) editing = team[i];
  chosen = team[i] && chosen !== i ? i : -1;
  roster();
}
let savingSlot = false;
async function storeTeam() {
  if (savingSlot || !team.length || !current) return;
  if (presets[slotIndex] && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return;
  savingSlot = true;
  roster();
  try {
    presets = await postBattle({action:"saveSlot", slot:slotIndex + 1, squad:snapshot()});
    flash(t("编队已保存到本机", "Squad saved locally"));
  } catch {
    flash(t("保存失败", "Save failed"));
  } finally {
    savingSlot = false;
    roster();
  }
}
function recallTeam() {
  try {
    restore(presets[slotIndex]);
    flash(t("已切换编队", "Squad loaded"));
  } catch {
    flash(t("编队与当前数据不兼容", "Incompatible squad"));
  }
}
function exportTeam() {
  const a = document.createElement("a");
  const data = presets.length && current ? {version:2, ...snapshot()} : {version:1, operators:team};
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
  a.download = "ark-squad.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importTeam(file) {
  try {
    if (!file) return;
    if (file.size > 16384) throw Error();
    const obj = JSON.parse(await file.text());
    if (obj.version === 2) return restore(obj);
    if (obj.version !== 1 || !valid(obj.operators)) throw Error();
    builds = {};
    team = obj.operators;
    chosen = -1;
    save();
    roster();
  } catch {
    flash(t("导入失败，已保留原编队", "Invalid squad. Original kept."));
  }
}
function roster() {
  if (!team.includes(editing)) editing = team[0] || "";
  const member = training[editing] ? (builds[editing] ??= defaults(editing)) : null;
  ArkUI.updateRoster({
    english: en, title: current ? current.code + " " + current.name : t("本地编队", "Local squad"),
    team: [...team], chosen, ops, training, member, limits: member ? limits(member) : null,
    classes: Object.fromEntries(Object.entries(roles).map(([k,v]) => [k,t(...v)])),
    presets, slotIndex, savingSlot, canSave: !!current && !!team.length && team.every(id => training[id]),
    canUndo: !!undoTraining, image,
    move, removeMember, chooseSlot, storeTeam, recallTeam, exportTeam, importTeam,
    updateBuild, applyTraining, matchMeta, unlocked,
    selectSlot(index) { slotIndex = index; roster(); },
    edit(id) { editing = id; chosen = -1; roster(); },
    clear() {
      if (!confirm(t("清空当前编队？", "Clear squad?"))) return;
      team = [];
      chosen = -1;
      save();
      roster();
    }
  });
}
