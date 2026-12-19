import {maxSquadMembers, squadLimit} from "./capacity"
import type {RecordEntry} from "../../live/metrics"
import {catalog, preferences, squad} from "../../app/stores"
import {flash} from "../../app/pages"
import * as ArkUI from "../../app/main"
import {t, roles} from "../../i18n/i18n"
import {unpackSlots} from "../../app/startup"
import {saveSlot} from "../../api/api"
import {image} from "../../components/images"
import {save, snapshot, restore} from "./training"
import {defaults, limits, lastUnlockedSkill, matchMeta, unlocked, lookup, valid, base, checked, promote} from "../stage/rules"
import {byRarity, type Member} from "./roster"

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
  edited();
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
  edited();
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
    if (squad.team.length >= maxSquadMembers) return flash(t("编队已满", "Squad full"));
  }
  const next = [...squad.team];
  if (old < 0) next.splice(to, 0, id);
  else if (old === to) return;
  else if (to >= next.length) next.push(...next.splice(old, 1));
  else [next[old], next[to]] = [next[to], next[old]];
  squad.team = next;
  squad.editing = id;
  edited();
  roster();
}
export function removeMember(i:number) {
  squad.team = squad.team.filter((_, index) => index !== i);
  edited();
  roster();
}
export function defaultSquadName(i:number){
  return String.fromCharCode(65+i)
}
type Preset=RecordEntry["squad"]
function emptySlot():Preset {
  const stage=catalog.current!
  return {stage:stage.id,label:stage.code,members:[]}
}
function matchesSquad(p:Preset|null, members:Member[]) {
  return p && p.members.length===members.length &&
    p.members.every((m,i)=>(Object.keys(members[i]) as (keyof Member)[]).every(k=>(k==="trust" ? m.trust??200 : m[k])===members[i][k]))
}
function activate(index:number) {
  squad.slotIndex=index
  sessionStorage.squadSlot=String(index)
  squad.unsaved=false
  conflict=false
}
function availableSlot(except=-1) {
  return squad.presets.findIndex((p,i)=>!p && i!==except && !squad.reservedSlots.includes(i))
}
export function connectSquad() {
  if(!squad.presets.length || !catalog.catalogReady || !catalog.current)return
  if(!squad.team.every(id=>catalog.training[id])){squad.unsaved=true;return}
  const members=snapshot().members
  const previous=Number(sessionStorage.squadSlot)
  const matches=(p:Preset|null)=>p ? matchesSquad(p,members) : !members.length
  const index=Number.isInteger(previous) && previous>=0 && !squad.reservedSlots.includes(previous) && previous<squad.presets.length && matches(squad.presets[previous])
    ? previous : squad.presets.findIndex(p=>p && matches(p))
  const unused=availableSlot()
  activate(index>=0 ? index : unused>=0 ? unused : -1)
  squad.unsaved=index<0 && members.length>0
}

// Serialize writes and keep only the latest formation while a request is in flight.
let revision=0
let inFlight:Promise<boolean>|null=null
let conflict=false
let pending:Preset|null=null
let writer:Promise<void>|null=null
function edited(){
  save()
  autosave()
}
function autosave(){
  ++revision
  squad.unsaved=true
  if(!squad.presets.length || !catalog.current || !catalog.catalogReady)return
  if(conflict || !squad.team.every(id=>catalog.training[id]))return
  pending=snapshot()
  if(!writer)writer=Promise.resolve().then(drain)
}
async function drain(){
  try {
    while(pending){
      if(inFlight)await inFlight
      if(conflict){pending=null;break}
      const next=pending
      pending=null
      const index=squad.slotIndex<0 ? availableSlot() : squad.slotIndex
      if(!await writeSlot(index,{...squad.presets[index],...next})){
        pending=null
        break
      }
      if(squad.slotIndex<0)activate(index)
      squad.unsaved=!!pending
    }
  } finally {
    writer=null
    roster()
  }
}
export async function flushSquad(){
  while(writer || inFlight)await (writer ?? inFlight)
  return !squad.unsaved
}
async function canSwitch(){
  return await flushSquad() || confirm(t("放弃未保存的编队更改？","Discard unsaved squad changes?"))
}
export async function selectSlot(index:number) {
  if(index<0 || index>=squad.presets.length || !catalog.current || !await canSwitch())return false
  try {
    restore(squad.presets[index] ?? emptySlot(),false)
    activate(index)
    roster()
    return true
  } catch {
    flash(t("编队与当前数据不兼容", "Incompatible squad"))
    return false
  }
}
export async function renameSlot(index:number,name:string) {
  if(!catalog.current || index<0 || index>=squad.presets.length)return false
  const old=squad.presets[index]
  if((old?.name||"")===name)return true
  return writeSlot(index,{...(old??emptySlot()),name})
}
function resetLineup(index:number) {
  activate(index)
  squad.team=[]
  squad.builds={}
  save()
  roster()
}
export async function deleteSlot(index:number) {
  if(squad.savingSlot || !squad.presets[index])return false
  const active=index===squad.slotIndex
  if(active && !await canSwitch())return false
  const name=squad.presets[index]?.name || defaultSquadName(index)
  if(!confirm(t("删除编队","Delete squad")+" · "+name+"?"))return false
  const before=revision
  if(!await writeSlot(index,null))return false
  if(active && before!==revision)return true
  if(active){
    squad.unsaved=false
    const next=squad.presets.findIndex(p=>p!==null)
    if(next<0 || !await selectSlot(next))resetLineup(next<0 ? availableSlot() : -1)
  }
  return true
}
export async function newSlot() {
  if(!catalog.current || !await canSwitch())return false
  const before=revision
  const index=availableSlot(squad.slotIndex)
  if(index<0 || !await writeSlot(index,emptySlot()))return false
  if(before===revision && !conflict)resetLineup(index)
  return true
}
function writeSlot(index:number, next:Preset|null):Promise<boolean> {
  if(inFlight)return Promise.resolve(false)
  inFlight=commitSlot(index,next).finally(()=>{inFlight=null})
  return inFlight
}
async function commitSlot(index:number, next:Preset|null) {
  if(index<0 || index>=squadLimit){
    flash(t("编队已达上限","Squad limit reached"))
    return false
  }
  squad.savingSlot = true;
  roster();
  try {
    const active=squad.slotIndex
    const baseline=squad.presets[active]
    const saved = await saveSlot({slot:index + 1,
      expected:squad.presets[index] ?? null, squad:next});
    const raw=Array.isArray(saved) ? saved : saved.slots
    const slots=raw && unpackSlots(raw)
    if(slots && active>=0 && index!==active && JSON.stringify(slots[active]??null)!==JSON.stringify(baseline??null)){
      conflict=true
      squad.unsaved=true
    }
    if (!Array.isArray(saved) && saved.error === "slot-conflict" && slots) {
      squad.presets = slots;
      if(writer || index===squad.slotIndex){conflict=true;squad.unsaved=true}
      flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."));
      return false;
    }
    if (!Array.isArray(saved) && saved.error === "slot-corrupt") {
      flash(t("编队文件损坏，已保留原文件", "Invalid squad file. Original preserved."));
      return false;
    }
    if (!Array.isArray(saved) || !slots) throw Error();
    squad.presets = slots;
    return true;
  } catch {
    flash(t("保存失败", "Save failed"));
    return false;
  } finally {
    squad.savingSlot = false;
    roster();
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
    if (obj.version === 2) { restore(obj,false); autosave(); roster(); return; }
    if (obj.version !== 1 || !valid(obj.operators)) throw Error();
    squad.builds = {};
    squad.team = obj.operators;
    edited();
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
    reservedSlots:squad.reservedSlots, presets: squad.presets, slotIndex: squad.slotIndex, savingSlot: squad.savingSlot, unsaved:squad.unsaved,
    canRedo: !!squad.redoTraining, canUndo: !!squad.undoTraining, image,
    builds:squad.builds,
    sortTeam() {
      squad.team=squad.team.map(id=>lookup(id)!).sort((a,b)=>byRarity(a,b)).map(op=>op.id)
      edited()
      roster()
    },
    replaceMember(current,next){
      const i=squad.team.indexOf(current)
      const op=lookup(next)
      if(i<0||!op||!catalog.training[next]||op.category!==lookup(current)?.category)return
      if(squad.team.some((id,j)=>j!==i&&base(lookup(id)!)===base(op)))
        return flash(t("同一干员的不同形态无法同时入队","An alternate form is already assigned"))
      squad.team=squad.team.map((id,j)=>i===j?next:id)
      squad.editing=next
      squad.builds[next]??=defaults(next)
      edited()
      roster()
    },
    move, removeMember, selectSlot, newSlot, deleteSlot, renameSlot, exportTeam, importTeam,
    updateBuild, applyTraining, matchMeta, unlocked,
    edit(id) { squad.editing = id; roster(); },
    async clear() {
      if(!squad.team.length || squad.savingSlot)return
      const index=squad.slotIndex
      const preset=squad.presets[index]
      const name=preset?.name || (index>=0 ? defaultSquadName(index) : t("未保存","Unsaved"))
      if(!confirm(t("移除当前编队所有干员","Remove all operators from")+" · "+name+"?"))return
      if(conflict)return flash(t("其他窗口已更新编队槽，已刷新列表。当前编队已保留", "Slot changed in another tab. List refreshed, current team kept."))
      const before=revision
      if(preset && !await writeSlot(index,{...preset,members:[]}))return
      if(before===revision)resetLineup(index)
    }
  });
}
