import {workspace as ws} from "./main"
import * as ArkUI from "./main"
import {kind, t, categories} from "./i18n"
import {load} from "./selection"
import {saveDraft} from "./draft"
import {roster} from "./squads"
import {neighbours} from "./rules"
import type {Stage} from "./stages"

export function stagePath(s:Stage) {
  const name = categories[s.category] ? t(...categories[s.category]) : s.category;
  return s.area ? name + " / " + s.area : name;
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
  function panel(value:boolean) { ws.squadPanel = value; sessionStorage.panel = String(value); }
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
