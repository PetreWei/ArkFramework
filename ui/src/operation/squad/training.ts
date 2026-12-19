import {catalog, squad} from "../../app/stores"
import {checked, defaults, valid} from "../stage/rules"
import {load} from "../stage/selection"
import {saveDraft} from "../draft"
import type {Member} from "./roster"

export function snapshot() {
  if (!catalog.current) throw Error("Missing stage");
  return { stage: catalog.current.id, label: catalog.current.code, members: squad.team.map((id) => squad.builds[id] ?? defaults(id)) };
}
export function restore(saved:{members:Member[],stage:string}|null, restoreStage=true) {
  if (!saved) throw Error("Empty squad");
  const ids = saved.members.map((m) => m.id),
    stage = catalog.stages.find((s) => s.id === saved.stage);
  if ((restoreStage && !stage) || !valid(ids)) throw Error();
  squad.builds = checked(saved.members, ids);
  squad.team = ids;
  squad.editing = squad.team[0] || "";
  save();
  if(restoreStage && stage)load(stage);
}
export function save() {
  squad.undoTraining = null;
  squad.redoTraining = null;
  if (catalog.catalogReady && squad.team.every((id) => catalog.training[id]))
    sessionStorage.training = JSON.stringify(squad.team.map((id) => squad.builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(squad.team);
  saveDraft();
}
