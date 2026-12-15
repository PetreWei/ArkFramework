import type {RecordEntry} from "./metrics"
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
type Preset=RecordEntry["squad"]
function emptySlot():Preset {
  const stage=catalog.current!
  return {stage:stage.id,label:stage.code,members:[]}
}
export function storeTeam() {
  if (!catalog.current || !squad.team.length || squad.savingSlot) return
  const index=squad.slotIndex
  const old=squad.presets[index]
  if (old?.members.length && !confirm(t("覆盖这个编队槽？", "Overwrite this slot?"))) return
  return writeSlot(index,{...old,...snapshot()})
}
export async function renameSlot(index:number,name:string) {
  if(!catalog.current || index<0 || index>=squad.presets.length)return false
  const old=squad.presets[index]
  if((old?.name||"")===name)return true
  return writeSlot(index,{...(old??emptySlot()),name})
}
export async function newSlot() {
  if(!catalog.current || squad.savingSlot || squad.presets.length>=256)return false
  const index=squad.presets.length
  const draft=snapshot()
  const saved=squad.presets.some(p=>p && p.stage===draft.stage && p.members.length===draft.members.length &&
    p.members.every((m,i)=>(Object.keys(draft.members[i]) as (keyof Member)[]).every(k=>m[k]===draft.members[i][k])))
  if(draft.members.length && !saved && !confirm(t("新建空编队会清空未保存的更改。继续吗？","Discard unsaved changes and create an empty squad?")))return false
  if(!await writeSlot(index,emptySlot()))return false
  squad.slotIndex=index
  if(catalog.current && JSON.stringify(snapshot())===JSON.stringify(draft)){
    squad.team=[]
    squad.builds={}
    save()
  }
  roster()
  return true
}
async function writeSlot(index:number, next:Preset) {
  if (squad.savingSlot || index>=256) return false
  squad.savingSlot = true;
  roster();
  try {
    const saved = await saveSlot({slot:index + 1,
      expected:squad.presets[index] ?? null, squad:next});
    if (!Array.isArray(saved) && saved.error === "slot-conflict" && saved.slots) {
      squad.presets = saved.slots;
      flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."));
      return false;
    }
    if (!Array.isArray(saved) && saved.error === "slot-corrupt") {
      flash(t("编队文件损坏，已保留原文件", "Invalid squad file. Original preserved."));
      return false;
    }
    if (!Array.isArray(saved)) throw Error();
    squad.presets = saved;
    flash(t("编队已保存到本机", "Squad saved locally"));
    return true;
  } catch {
    flash(t("保存失败", "Save failed"));
    return false;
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
    move, removeMember, storeTeam, newSlot, renameSlot, recallTeam, exportTeam, importTeam,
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
