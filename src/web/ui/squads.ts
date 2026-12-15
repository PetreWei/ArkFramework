import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {t, roles} from "./i18n"
import {postBattle} from "./api"
import {image} from "./images"
import {save, snapshot, restore, updateBuild, applyTraining} from "./training"
import {defaults, limits, matchMeta, unlocked} from "./rules"
import type {Operator} from "./roster"

export function valid(ids:unknown): ids is string[] {
  return (
    Array.isArray(ids) &&
    ids.length <= 12 &&
    ids.every(lookup) &&
    new Set(ids.map((x) => base(lookup(x)!))).size === ids.length
  );
}
export const lookup = (id:string) => ws.ops.find((o) => o.id === id);
export function base(o:Operator) {
  return o.code === "R001" ? "amiya" : o.id;
}
export function move(id:string, to:number) {
  if (!lookup(id)) return;
  const old = ws.team.indexOf(id);
  if (old < 0) {
    if (ws.team.some((x) => base(lookup(x)!) === base(lookup(id)!)))
      return flash(t("同一干员的不同形态无法同时入队", "An alternate form is already assigned"));
    if (ws.team.length >= 12) return flash(t("编队已满", "Squad full"));
  } else ws.team.splice(old, 1);
  ws.team.splice(to, 0, id);
  ws.editing = id;
  ws.chosen = -1;
  save();
  roster();
}
export function removeMember(i:number) {
  ws.team.splice(i, 1);
  ws.chosen = -1;
  save();
  roster();
}
export function chooseSlot(i:number) {
  if (ws.chosen >= 0 && ws.chosen !== i) return move(ws.team[ws.chosen], i);
  if (ws.team[i]) ws.editing = ws.team[i];
  ws.chosen = ws.team[i] && ws.chosen !== i ? i : -1;
  roster();
}

export async function storeTeam() {
  if (ws.savingSlot || !ws.team.length || !ws.current) return;
  if (ws.presets[ws.slotIndex] && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return;
  ws.savingSlot = true;
  roster();
  try {
    const saved = await postBattle({action:"saveSlot", slot:ws.slotIndex + 1,
      expected:ws.presets[ws.slotIndex] ?? null, squad:snapshot()});
    if (!Array.isArray(saved) && saved.error === "slot-conflict" && saved.slots) {
      ws.presets = saved.slots;
      return flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."));
    }
    if (!Array.isArray(saved) && saved.error === "slot-corrupt")
      return flash(t("编队文件损坏，已保留原文件", "Invalid squad file. Original preserved."));
    if (!Array.isArray(saved)) throw Error();
    ws.presets = saved;
    flash(t("编队已保存到本机", "Squad saved locally"));
  } catch {
    flash(t("保存失败", "Save failed"));
  } finally {
    ws.savingSlot = false;
    roster();
  }
}
export function recallTeam() {
  try {
    restore(ws.presets[ws.slotIndex]);
    flash(t("已切换编队", "Squad loaded"));
  } catch {
    flash(t("编队与当前数据不兼容", "Incompatible squad"));
  }
}
export function exportTeam() {
  const a = document.createElement("a");
  const data = ws.presets.length && ws.current ? {version:2, ...snapshot()} : {version:1, operators:ws.team};
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
  a.download = "ark-squad.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export async function importTeam(file:File) {
  try {
    if (!file) return;
    if (file.size > 16384) throw Error();
    const obj = JSON.parse(await file.text());
    if (obj.version === 2) return restore(obj);
    if (obj.version !== 1 || !valid(obj.operators)) throw Error();
    ws.builds = {};
    ws.team = obj.operators;
    ws.chosen = -1;
    save();
    roster();
  } catch {
    flash(t("导入失败，已保留原编队", "Invalid squad. Original kept."));
  }
}
export function roster() {
  if (!ws.team.includes(ws.editing)) ws.editing = ws.team[0] || "";
  const member = ws.training[ws.editing] ? (ws.builds[ws.editing] ??= defaults(ws.editing)) : null;
  ArkUI.updateRoster({
    english: ws.en, title: ws.current ? ws.current.code + " " + ws.current.name : t("本地编队", "Local squad"),
    team: [...ws.team], chosen: ws.chosen, ops: ws.ops, training: ws.training, member, limits: member ? limits(member) : null,
    classes: Object.fromEntries(Object.entries(roles).map(([k,v]) => [k,t(...v)])),
    presets: ws.presets, slotIndex: ws.slotIndex, savingSlot: ws.savingSlot, canSave: !!ws.current && !!ws.team.length && ws.team.every(id => ws.training[id]),
    canUndo: !!ws.undoTraining, image,
    move, removeMember, chooseSlot, storeTeam, recallTeam, exportTeam, importTeam,
    updateBuild, applyTraining, matchMeta, unlocked,
    selectSlot(index) { ws.slotIndex = index; roster(); },
    edit(id) { ws.editing = id; ws.chosen = -1; roster(); },
    clear() {
      if (!confirm(t("清空当前编队？", "Clear squad?"))) return;
      ws.team = [];
      ws.chosen = -1;
      save();
      roster();
    }
  });
}
