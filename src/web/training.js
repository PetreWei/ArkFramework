function snapshot() {
  return { stage: current.id, label: current.code, members: team.map((id) => builds[id] ?? defaults(id)) };
}
function restore(squad) {
  const ids = squad.members.map((m) => m.id),
    stage = stages.find((s) => s.id === squad.stage);
  if (!stage || !valid(ids)) throw Error();
  builds = checked(squad.members, ids);
  team = ids;
  editing = team[0];
  chosen = -1;
  save();
  load(stage);
}
function updateBuild(key, value) {
  const m = { ...(builds[editing] ?? defaults(editing)) };
  m[key] = key === "module" ? value : Number(value);
  if (key === "elite") m.level = training[editing].levels[m.elite];
  const {cap, max} = limits(m);
  if (!cap) m.skill = 0;
  m.skillLevel = Math.min(m.skillLevel, cap || 1);
  if (!max) m.module = "";
  m.moduleLevel = max ? Math.max(1, Math.min(max, m.moduleLevel)) : 0;
  Object.assign(builds, checked([m], [editing]));
  save();
  roster();
}
function applyTraining(action, skill, mod) {
  const before = team.map(id => ({...(builds[id] ?? defaults(id))}));
  const next = action === "undo" ? undoTraining : before.map(m =>
    action === "all" || m.id === editing ? promote(m, action !== "level", skill, mod) : m);
  Object.assign(builds, checked(next, team));
  save();
  if (action !== "undo") undoTraining = before;
  roster();
}
function save() {
  undoTraining = null;
  if (presets.length && team.every((id) => training[id]))
    sessionStorage.training = JSON.stringify(team.map((id) => builds[id] ?? defaults(id)));
  sessionStorage.squad = JSON.stringify(team);
  saveDraft();
  battleBar();
}
