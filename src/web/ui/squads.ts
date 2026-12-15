import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {t, roles} from "./i18n"
import {saveSlot} from "./api"
import {image} from "./images"
import {save, snapshot, restore} from "./training"
import {defaults, limits, matchMeta, unlocked, lookup, valid, base, checked, promote} from "./rules"
import type {Member} from "./roster"

export function updateBuild(key:keyof Member, value:string) {
  const m = { ...(ws.builds[ws.editing] ?? defaults(ws.editing)) };
  if(key === "id") return;
  if(key === "module") m.module = value;
  else m[key] = Number(value);
  if (key === "elite") m.level = ws.training[ws.editing].levels[m.elite];
  const {cap, max} = limits(m);
  if (!cap) m.skill = 0;
  m.skillLevel = Math.min(m.skillLevel, cap || 1);
  if (!max) m.module = "";
  m.moduleLevel = max ? Math.max(1, Math.min(max, m.moduleLevel)) : 0;
  Object.assign(ws.builds, checked([m], [ws.editing]));
  save();
  roster();
}
export function applyTraining(action:string, skill:string, mod:string) {
  const before = ws.team.map(id => ({...(ws.builds[id] ?? defaults(id))}));
  const next = action === "undo" ? ws.undoTraining : before.map(m =>
    action === "all" || m.id === ws.editing ? promote(m, action !== "level", skill, mod) : m);
  Object.assign(ws.builds, checked(next, ws.team));
  save();
  if (action !== "undo") ws.undoTraining = before;
  roster();
}

export function move(id:string, to:number) {
  if (!lookup(id)) return;
  const old = ws.team.indexOf(id);
  if (old < 0) {
    if (ws.team.some((x) => base(lookup(x)!) === base(lookup(id)!)))
      return flash(t("同一干员的不同形态无法同时入队", "An alternate form is already assigned"));
    if (ws.team.length >= 12) return flash(t("编队已满", "Squad full"));
  }
  const next = ws.team.filter(member => member !== id);
  next.splice(to, 0, id);
  ws.team = next;
  ws.editing = id;
  ws.chosen = -1;
  save();
  roster();
}
export function removeMember(i:number) {
  ws.team = ws.team.filter((_, index) => index !== i);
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
    const saved = await saveSlot({slot:ws.slotIndex + 1,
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
  const data = ws.catalogReady && ws.current ? {version:2, ...snapshot()} : {version:1, operators:ws.team};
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
