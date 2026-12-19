import {catalog, preferences, session, squad} from "../app/stores"
import {flash} from "../app/pages"
import {api, apiBase, headers, expired} from "../api/api"
import {t} from "../i18n/i18n"
import {valid, lookup} from "./stage/rules"
import {defaults, checked} from "./stage/rules"
import type {Member, Training} from "./squad/roster"

// Only browser editing state is persisted. Never include tokens or live commands.
export let draftTag:string|null=null, pendingDraft:string|null=null, draftWriter:Promise<void>|null=null;
export function restoreNavigation(mode?:string, panel?:boolean) {
  const page = sessionStorage.page ?? mode;
  if (["stage","team","system"].includes(page) || (session.info?.details && ["live","history"].includes(page)))
    preferences.mode = page==="team" ? "stage" : page;
  preferences.squadPanel = sessionStorage.panel === undefined ? panel === true : sessionStorage.panel === "true";
}
export function applyDraft(data:{version:number; team:string[]; starred:string[]; recent:string[]; training?:Member[]; stage:string; mode?:string; panel?:boolean}) {
  if (data?.version !== 1 || !Array.isArray(data.starred) || !Array.isArray(data.recent) ||
      !Array.isArray(data.team)) throw Error("Invalid draft");
  const stageIds = new Set(catalog.stages.map(s => s.id));
  const available = data.team.filter(lookup);
  if (!valid(available)) throw Error("Invalid squad");
  let restored:Record<string,Member> = {};
  if (data.training && available.length === data.team.length) {
    if (!catalog.catalogReady && available.length) throw Error("Training unavailable");
    restored = checked(data.training, available);
  }
  squad.team = available;
  squad.builds = restored;
  if (available.length !== data.team.length)
    flash(t("部分干员不可用，请检查编队和练度", "Some operators are unavailable. Check squad and training."));
  catalog.starred.clear();
  for (const id of data.starred) if (stageIds.has(id)) catalog.starred.add(id);
  catalog.recentStages = [...new Set(data.recent.filter(id => stageIds.has(id)))].slice(0, 24);
  if (stageIds.has(data.stage)) sessionStorage.stage = data.stage;
  else sessionStorage.removeItem("stage");
  sessionStorage.squad = JSON.stringify(squad.team);
  sessionStorage.removeItem("training");
  if (data.training && available.length === data.team.length)
    sessionStorage.training = JSON.stringify(squad.team.map(id => squad.builds[id]));
  restoreNavigation(data.mode, data.panel);
}
export async function readDraft() {
  restoreNavigation();
  try {
    const response = await api("draft");
    const data = await response.json();
    if (data !== null) applyDraft(data);
    draftTag = response.headers.get("ETag");
  } catch (error) {
    if (expired(error)) throw error;
    squad.draftIssue = "read";
  }
}
export function saveDraft() {
  if (!draftTag || !session.ready || !catalog.current || squad.draftIssue === "conflict") return;
  // Combine synchronous changes such as restoring a squad and switching its stage.
  pendingDraft = JSON.stringify({
    version:1, stage:catalog.current.id, team: squad.team,
    starred:[...catalog.starred], recent:catalog.recentStages,
    training:catalog.catalogReady && squad.team.every(id => catalog.training[id])
      ? squad.team.map(id => squad.builds[id] ?? defaults(id)) : null,
  });
  if (!draftWriter) draftWriter = Promise.resolve().then(writeDraft);
}
export async function writeDraft() {
  try {
    while (pendingDraft) {
      const body = pendingDraft;
      pendingDraft = null;
      const response = await fetch(apiBase + "draft", {
        method:"POST", headers:{...headers, "Content-Type":"application/json", "If-Match":draftTag!},
        body, keepalive:true, signal:AbortSignal.timeout(5000),
      });
      if (response.status === 412) {
        squad.draftIssue = "conflict";
        return;
      }
      if (!response.ok || !response.headers.get("ETag")) throw Error();
      draftTag = response.headers.get("ETag");
      squad.draftIssue = "";
    }
  } catch {
    squad.draftIssue = "write";
  } finally {
    draftWriter = null;
  }
}
