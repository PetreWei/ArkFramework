// Only browser editing state is persisted. Never include tokens or live commands.
let draftTag, pendingDraft, draftWriter, draftIssue = "";
const draftModes = ["stage", "team", "live", "history", "system"];
function applyDraft(data) {
  if (data?.version !== 1 || !Array.isArray(data.starred) || !Array.isArray(data.recent) ||
      !Array.isArray(data.team)) throw Error("Invalid draft");
  const catalog = new Set(stages.map(s => s.id));
  const available = data.team.filter(lookup);
  if (!valid(available)) throw Error("Invalid squad");
  let restored = {};
  if (data.training && available.length === data.team.length) {
    if (!presets.length && available.length) throw Error("Training unavailable");
    restored = checked(data.training, available);
  }
  team = available;
  builds = restored;
  if (available.length !== data.team.length)
    flash(t("部分干员不可用，请检查编队和练度", "Some operators are unavailable. Check squad and training."));
  starred.clear();
  for (const id of data.starred) if (catalog.has(id)) starred.add(id);
  recentStages = [...new Set(data.recent.filter(id => catalog.has(id)))].slice(0, 24);
  if (catalog.has(data.stage)) sessionStorage.stage = data.stage;
  else sessionStorage.removeItem("stage");
  sessionStorage.squad = JSON.stringify(team);
  sessionStorage.removeItem("training");
  if (data.training && available.length === data.team.length)
    sessionStorage.training = JSON.stringify(team.map(id => builds[id]));
  if (draftModes.includes(data.mode) && (info.details || !["live", "history"].includes(data.mode)))
    mode = data.mode;
  squadPanel = data.panel === true;
}
async function readDraft() {
  try {
    const response = await api("draft");
    const data = await response.json();
    if (data !== null) applyDraft(data);
    draftTag = response.headers.get("ETag");
  } catch {
    draftIssue = "read";
  }
}
function saveDraft() {
  if (!draftTag || !ready || !current || draftIssue === "conflict") return;
  // Combine synchronous changes such as restoring a squad and switching its stage.
  pendingDraft = JSON.stringify({
    version:1, stage:current.id, team, mode, panel:squadPanel,
    starred:[...starred], recent:recentStages,
    training:presets.length && team.every(id => training[id])
      ? team.map(id => builds[id] ?? defaults(id)) : null,
  });
  if (!draftWriter) draftWriter = Promise.resolve().then(writeDraft);
}
async function writeDraft() {
  try {
    while (pendingDraft) {
      const body = pendingDraft;
      pendingDraft = null;
      const response = await fetch("/api/v1/draft", {
        method:"POST", headers:{...headers, "Content-Type":"application/json", "If-Match":draftTag},
        body, keepalive:true, signal:AbortSignal.timeout(5000),
      });
      if (response.status === 412) {
        draftIssue = "conflict";
        return;
      }
      if (!response.ok || !response.headers.get("ETag")) throw Error();
      draftTag = response.headers.get("ETag");
      draftIssue = "";
    }
  } catch {
    draftIssue = "write";
  } finally {
    draftWriter = null;
    status();
  }
}
