import {workspace as ws, flash} from "./main"
import {api, apiBase, headers, expired} from "./api"
import {t} from "./i18n"
import {valid, lookup} from "./rules"
import {defaults, checked} from "./rules"
import type {Member, Training} from "./roster"

// Only browser editing state is persisted. Never include tokens or live commands.
export let draftTag:string|null=null, pendingDraft:string|null=null, draftWriter:Promise<void>|null=null;
export function restoreNavigation(mode?:string, panel?:boolean) {
  const page = sessionStorage.page ?? mode;
  if (["stage","team","system"].includes(page) || (ws.info?.details && ["live","history"].includes(page)))
    ws.mode = page;
  ws.squadPanel = sessionStorage.panel === undefined ? panel === true : sessionStorage.panel === "true";
}
export function applyDraft(data:{version:number; team:string[]; starred:string[]; recent:string[]; training?:Member[]; stage:string; mode?:string; panel?:boolean}) {
  if (data?.version !== 1 || !Array.isArray(data.starred) || !Array.isArray(data.recent) ||
      !Array.isArray(data.team)) throw Error("Invalid draft");
  const catalog = new Set(ws.stages.map(s => s.id));
  const available = data.team.filter(lookup);
  if (!valid(available)) throw Error("Invalid squad");
  let restored:Record<string,Member> = {};
  if (data.training && available.length === data.team.length) {
    if (!ws.catalogReady && available.length) throw Error("Training unavailable");
    restored = checked(data.training, available);
  }
  ws.team = available;
  ws.builds = restored;
  if (available.length !== data.team.length)
    flash(t("部分干员不可用，请检查编队和练度", "Some operators are unavailable. Check squad and training."));
  ws.starred.clear();
  for (const id of data.starred) if (catalog.has(id)) ws.starred.add(id);
  ws.recentStages = [...new Set(data.recent.filter(id => catalog.has(id)))].slice(0, 24);
  if (catalog.has(data.stage)) sessionStorage.stage = data.stage;
  else sessionStorage.removeItem("stage");
  sessionStorage.squad = JSON.stringify(ws.team);
  sessionStorage.removeItem("training");
  if (data.training && available.length === data.team.length)
    sessionStorage.training = JSON.stringify(ws.team.map(id => ws.builds[id]));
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
    ws.draftIssue = "read";
  }
}
export function saveDraft() {
  if (!draftTag || !ws.ready || !ws.current || ws.draftIssue === "conflict") return;
  // Combine synchronous changes such as restoring a squad and switching its stage.
  pendingDraft = JSON.stringify({
    version:1, stage:ws.current.id, team: ws.team,
    starred:[...ws.starred], recent:ws.recentStages,
    training:ws.catalogReady && ws.team.every(id => ws.training[id])
      ? ws.team.map(id => ws.builds[id] ?? defaults(id)) : null,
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
        ws.draftIssue = "conflict";
        return;
      }
      if (!response.ok || !response.headers.get("ETag")) throw Error();
      draftTag = response.headers.get("ETag");
      ws.draftIssue = "";
    }
  } catch {
    ws.draftIssue = "write";
  } finally {
    draftWriter = null;
  }
}
