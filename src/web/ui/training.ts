import {workspace as ws} from "./main"
import {checked, defaults, valid} from "./rules"
import {load} from "./selection"
import {saveDraft} from "./draft"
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
export function save() {
  ws.undoTraining = null;
  if (ws.catalogReady && ws.team.every((id) => ws.training[id]))
    sessionStorage.training = JSON.stringify(ws.team.map((id) => ws.builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(ws.team);
  saveDraft();
}
