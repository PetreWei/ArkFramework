import type {SquadInfo} from "./metrics"
import {catalog, preferences, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {t, roles} from "./i18n"
import {saveSlot} from "./api"
import {image} from "./images"
import {save, snapshot, restore} from "./training"
import {defaults, limits, lastUnlockedSkill, matchMeta, unlocked, lookup, valid, base, checked, promote} from "./rules"
import {byRelease, deploymentCost, type Member} from "./roster"

export function updateBuild(key:keyof Member, value:string) {
  const m = { ...(squad.builds[squad.editing] ?? defaults(squad.editing)) };
  if(key === "id") return;
  if(key === "module") m.module = value;
  else m[key] = Number(value);
  if (key === "elite") m.level = catalog.training[squad.editing].levels[m.elite];
  const selected = catalog.training[m.id].skills[m.skill-1];
  if (!selected || !unlocked(m, selected.gate)) m.skill = lastUnlockedSkill(m);
  const {cap, max} = limits(m);
  m.skillLevel = Math.min(m.skillLevel, cap || 1);
  if (!max) m.module = "";
  m.moduleLevel = max ? Math.max(1, Math.min(max, m.moduleLevel)) : 0;
  Object.assign(squad.builds, checked([m], [squad.editing]));
  save();
  roster();
}
export function applyTraining(action:string, skill:string, mod:string, potential=6) {
  const before = squad.team.map(id => ({...(squad.builds[id] ?? defaults(id))}));
  const next = action === "redo" ? squad.redoTraining : action === "undo" ? squad.undoTraining : before.map(m => {
    if(action==="potential")return {...m,potential}
    if(action==="equipment") {
      const preferred=promote(m,true,skill,mod)
      const next={...m,skill:skill?preferred.skill:m.skill,module:mod?preferred.module:m.module}
      const {cap,max}=limits(next)
      if(skill && (preferred.skill!==Number(skill) || !cap)) next.skill=m.skill
      else if(skill) next.skillLevel=Math.min(m.skillLevel,cap)
      if(mod==="none") {next.module="";next.moduleLevel=0}
      else if(mod && (!max || !catalog.training[m.id].modules.find(x=>x.id===preferred.module)?.code.endsWith("-"+mod))) next.module=m.module
      else if(mod)next.moduleLevel=Math.max(1,Math.min(max,m.moduleLevel))
      return next
    }
    return action === "all" || m.id === squad.editing ? promote(m, action !== "level", skill, mod) : m
  });
  Object.assign(squad.builds, checked(next, squad.team));
  save();
  if (action !== "undo") squad.undoTraining = before;
  else squad.redoTraining = before;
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
  const next = [...squad.team];
  if (old < 0) next.splice(to, 0, id);
  else if (old === to) return;
  else if (to >= next.length) next.push(...next.splice(old, 1));
  else [next[old], next[to]] = [next[to], next[old]];
  squad.team = next;
  squad.editing = id;
  save();
  roster();
}
export function removeMember(i:number) {
  squad.team = squad.team.filter((_, index) => index !== i);
  save();
  roster();
}
export async function storeTeam(info:SquadInfo={},copy=false) {
  if (squad.savingSlot || !squad.team.length || !catalog.current) return;
  const index=copy ? squad.presets.length : squad.slotIndex;
  if (index>=256) return;
  if (squad.presets[index] && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return;
  squad.savingSlot = true;
  roster();
  try {
    const saved = await saveSlot({slot:index + 1,
      expected:squad.presets[index] ?? null, squad:{...info,...snapshot()}});
    if (!Array.isArray(saved) && saved.error === "slot-conflict" && saved.slots) {
      squad.presets = saved.slots;
      return flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."));
    }
    if (!Array.isArray(saved) && saved.error === "slot-corrupt")
      return flash(t("编队文件损坏，已保留原文件", "Invalid squad file. Original preserved."));
    if (!Array.isArray(saved)) throw Error();
    squad.presets = saved;
    squad.slotIndex = index;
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
    team: [...squad.team], ops: catalog.ops, training: catalog.training, member, limits: member ? limits(member) : null,
    classes: Object.fromEntries(Object.entries(roles).map(([k,v]) => [k,t(...v)])),
    presets: squad.presets, slotIndex: squad.slotIndex, savingSlot: squad.savingSlot, canSave: !!catalog.current && !!squad.team.length && squad.team.every(id => catalog.training[id]),
    canRedo: !!squad.redoTraining, canUndo: !!squad.undoTraining, image,
    builds:squad.builds,
    sortTeam() {
      const classes=Object.keys(roles)
      const keys=new Map(squad.team.map(id=>{
        const op=lookup(id)!
        const index=classes.indexOf(op.category)
        const build=squad.builds[id] ?? (catalog.training[id] ? defaults(id) : undefined)
        return [id,{rarity:op.rarity,role:index<0?classes.length:index,cost:deploymentCost(id,build)}]
      }))
      squad.team=[...squad.team].sort((a,b)=>{
        const left=keys.get(a)!, right=keys.get(b)!
        return right.rarity-left.rarity || left.role-right.role || left.cost-right.cost || byRelease(a,b)
      })
      save()
      roster()
    },
    move, removeMember, storeTeam, recallTeam, exportTeam, importTeam,
    updateBuild, applyTraining, matchMeta, unlocked,
    selectSlot(index) { squad.slotIndex = index; roster(); },
    edit(id) { squad.editing = id; roster(); },
    clear() {
      if (!confirm(t("清空当前编队？", "Clear squad?"))) return;
      squad.team = [];
      save();
      roster();
    }
  });
}
