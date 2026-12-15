import {workspace as ws} from "./main"
import * as ArkUI from "./main"
import {kind, t, categories} from "./i18n"
import {json} from "./api"
import {saveDraft} from "./draft"
import {render, stagePath} from "./workbench"
import {roster} from "./squads"
import {neighbours} from "./rules"
import type {Stage} from "./stages"

export async function load(e:Stage, initial = false) {
  ws.current = e;
  ws.followStage = true;
  ws.category = e.category || "";
  ws.zone = e.zone || "";
  ws.keywords = "";
  if (ws.variant && kind(e) !== ws.variant) ws.variant = "";
  if (ws.restriction && e.preset !== (ws.restriction === "preset")) ws.restriction = "";
  if (ws.scope === "star" && !ws.starred.has(e.id)) ws.scope = "";
  sessionStorage.stage = e.id;
  if (!initial) saveDraft();
  const v = ++ws.serial;
  ws.d = null;
  render();
  try {
    const next = ws.info?.details ? await json("stages/" + encodeURIComponent(e.id)) : false;
    if (ws.serial !== v) return;
    ws.d = next;
  } catch {
    if (ws.serial !== v) return;
    ws.d = false;
  }
  if (ws.mode === "stage") render();
}
let stageCatalog: {source:Stage[]; english:boolean; catalog:Stage[]; byId:Map<string,Stage>; originals:Map<string,Stage>} | undefined;
export function stage() {
  if (!ws.current) return ArkUI.stage(null);
  if (stageCatalog?.source !== ws.stages || stageCatalog.english !== ws.en) {
    const catalog = ws.stages.map(s => ({...s, path: stagePath(s), difficulty: kind(s)}));
    stageCatalog = { source: ws.stages, english: ws.en, catalog,
      byId: new Map(catalog.map(s => [s.id, s])), originals: new Map(ws.stages.map(s => [s.id,s])) };
  }
  roster();
  function panel(value:boolean) { ws.squadPanel = value; saveDraft(); }
  ArkUI.stage({
    selection: ws.serial, english: ws.en, catalog: stageCatalog.catalog, current: stageCatalog.byId.get(ws.current.id)!,
    categories: Object.fromEntries(Object.entries(categories).map(([k,v]) => [k,t(...v)])),
    adjacent: neighbours(ws.stages, ws.current).map(s => s && stageCatalog!.byId.get(s.id)),
    filters: {category: ws.category,zone: ws.zone,variant: ws.variant,restriction: ws.restriction,scope: ws.scope,keywords: ws.keywords,followStage: ws.followStage},
    change(f) { ({category: ws.category,zone: ws.zone,variant: ws.variant,restriction: ws.restriction,scope: ws.scope,keywords: ws.keywords,followStage: ws.followStage} = f); },
    starred: ws.starred, recent: ws.recentStages, squad: ws.squadPanel, details: ws.d, panel,
    mark(id) {
      if (ws.starred.has(id)) ws.starred.delete(id);
      else ws.starred.add(id);
      saveDraft();
    },
    select(id) {
      ws.recentStages = [id, ...ws.recentStages.filter(x => x !== id)].slice(0, 24);
      const original=stageCatalog?.originals.get(id);
      if (original) load(original);
    },
  });
}
