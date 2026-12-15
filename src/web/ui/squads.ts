import {catalog, preferences, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {t, roles} from "./i18n"
import {saveSlot} from "./api"
import {image} from "./images"
import {save, snapshot, restore} from "./training"
import {defaults, limits, matchMeta, unlocked, lookup, valid, base, checked, promote} from "./rules"
import type {Member} from "./roster"

export function updateBuild(key:keyof Member, value:string) {
  const m = { ...(squad.builds[squad.editing] ?? defaults(squad.editing)) };
  if(key === "id") return;
  if(key === "module") m.module = value;
  else m[key] = Number(value);
  if (key === "elite") m.level = catalog.training[squad.editing].levels[m.elite];
  const {cap, max} = limits(m);
  if (!cap) m.skill = 0;
  m.skillLevel = Math.min(m.skillLevel, cap || 1);
  if (!max) m.module = "";
  m.moduleLevel = max ? Math.max(1, Math.min(max, m.moduleLevel)) : 0;
  Object.assign(squad.builds, checked([m], [squad.editing]));
  save();
  roster();
}
export function applyTraining(action:string, skill:string, mod:string) {
  const before = squad.team.map(id => ({...(squad.builds[id] ?? defaults(id))}));
  const next = action === "undo" ? squad.undoTraining : before.map(m =>
    action === "all" || m.id === squad.editing ? promote(m, action !== "level", skill, mod) : m);
  Object.assign(squad.builds, checked(next, squad.team));
  save();
  if (action !== "undo") squad.undoTraining = before;
  roster();
}

export function move(id:string, to:number) {
  if (!lookup(id)) return;
  const old = squad.team.indexOf(id);
  if (old < 0) {
    if (squad.team.some((x) => base(lookup(x)!) === base(lookup(id)!)))
      return flash(t("同一干员的不同形态无法同时入队", "An alternate form is already assigned"));
    if (squad.team.length >= 12) return flash(t("编队已满", "Squad full"));
  }
  const next = squad.team.filter(member => member !== id);
  next.splice(to, 0, id);
  squad.team = next;
  squad.editing = id;
  squad.chosen = -1;
  save();
  roster();
}
export function removeMember(i:number) {
  squad.team = squad.team.filter((_, index) => index !== i);
  squad.chosen = -1;
  save();
  roster();
}
export function chooseSlot(i:number) {
  if (squad.chosen >= 0 && squad.chosen !== i) return move(squad.team[squad.chosen], i);
  if (squad.team[i]) squad.editing = squad.team[i];
  squad.chosen = squad.team[i] && squad.chosen !== i ? i : -1;
  roster();
}

export async function storeTeam() {
  if (squad.savingSlot || !squad.team.length || !catalog.current) return;
  if (squad.presets[squad.slotIndex] && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return;
  squad.savingSlot = true;
  roster();
  try {
    const saved = await saveSlot({slot:squad.slotIndex + 1,
      expected:squad.presets[squad.slotIndex] ?? null, squad:snapshot()});
    if (!Array.isArray(saved) && saved.error === "slot-conflict" && saved.slots) {
      squad.presets = saved.slots;
      return flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."));
    }
    if (!Array.isArray(saved) && saved.error === "slot-corrupt")
      return flash(t("编队文件损坏，已保留原文件", "Invalid squad file. Original preserved."));
    if (!Array.isArray(saved)) throw Error();
    squad.presets = saved;
    flash(t("编队已保存到本机", "Squad saved locally"));
  } catch {
    flash(t("保存失败", "Save failed"));
  } finally {
    squad.savingSlot = false;
    roster();
  }
}
export function recallTeam() {
  try {
    restore(squad.presets[squad.slotIndex]);
    flash(t("已切换编队", "Squad loaded"));
  } catch {
    flash(t("编队与当前数据不兼容", "Incompatible squad"));
  }
}
export function exportTeam() {
  const a = document.createElement("a");
  const data = catalog.catalogReady && catalog.current ? {version:2, ...snapshot()} : {version:1, operators:squad.team};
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
    squad.builds = {};
    squad.team = obj.operators;
    squad.chosen = -1;
    save();
    roster();
  } catch {
    flash(t("导入失败，已保留原编队", "Invalid squad. Original kept."));
  }
}
export function roster() {
  if (!squad.team.includes(squad.editing)) squad.editing = squad.team[0] || "";
  const member = catalog.training[squad.editing] ? (squad.builds[squad.editing] ??= defaults(squad.editing)) : null;
  ArkUI.updateRoster({
    english: preferences.en, title: catalog.current ? catalog.current.code + " " + catalog.current.name : t("本地编队", "Local squad"),
    team: [...squad.team], chosen: squad.chosen, ops: catalog.ops, training: catalog.training, member, limits: member ? limits(member) : null,
    classes: Object.fromEntries(Object.entries(roles).map(([k,v]) => [k,t(...v)])),
    presets: squad.presets, slotIndex: squad.slotIndex, savingSlot: squad.savingSlot, canSave: !!catalog.current && !!squad.team.length && squad.team.every(id => catalog.training[id]),
    canUndo: !!squad.undoTraining, image,
    move, removeMember, chooseSlot, storeTeam, recallTeam, exportTeam, importTeam,
    updateBuild, applyTraining, matchMeta, unlocked,
    selectSlot(index) { squad.slotIndex = index; roster(); },
    edit(id) { squad.editing = id; squad.chosen = -1; roster(); },
    clear() {
      if (!confirm(t("清空当前编队？", "Clear squad?"))) return;
      squad.team = [];
      squad.chosen = -1;
      save();
      roster();
    }
  });
}
