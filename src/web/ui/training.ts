import {workspace as ws} from "./main"
import {limits, checked, defaults, promote} from "./rules"
import {valid, roster} from "./squads"
import {load} from "./stage"
import {saveDraft} from "./draft"
import {battleBar} from "./battle"
import type {Member} from "./roster"

export function snapshot() {
  if (!ws.current) throw Error("Missing stage");
  return { stage: ws.current.id, label: ws.current.code, members: ws.team.map((id) => ws.builds[id] ?? defaults(id)) };
}
export function restore(squad:{members:Member[],stage:string}|null) {
  if (!squad) throw Error("Empty squad");
  const ids = squad.members.map((m) => m.id),
    stage = ws.stages.find((s) => s.id === squad.stage);
  if (!stage || !valid(ids)) throw Error();
  ws.builds = checked(squad.members, ids);
  ws.team = ids;
  ws.editing = ws.team[0];
  ws.chosen = -1;
  save();
  load(stage);
}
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
export function save() {
  ws.undoTraining = null;
  if (ws.presets.length && ws.team.every((id) => ws.training[id]))
    sessionStorage.training = JSON.stringify(ws.team.map((id) => ws.builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(ws.team);
  saveDraft();
  battleBar();
}
