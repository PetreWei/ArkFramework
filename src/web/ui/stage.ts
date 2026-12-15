import {catalog, preferences, session} from "./stores"
import * as ArkUI from "./main"
import {kind, t, categories} from "./i18n"
import {load} from "./selection"
import {saveDraft} from "./draft"
import {roster} from "./squads"
import {localizedIntel} from "./localize"
import {byOperation, neighbours} from "./rules"
import type {Stage} from "./stages"

export function stagePath(s:Stage) {
  const name = categories[s.category] ? t(...categories[s.category]) : s.category;
  return s.area ? name + " / " + s.area : name;
}
let stageCatalog: {source:Stage[]; english:boolean; catalog:Stage[]; byId:Map<string,Stage>; originals:Map<string,Stage>} | undefined;
export function stage() {
  if (!catalog.current) return ArkUI.stage(null);
  if (stageCatalog?.source !== catalog.stages || stageCatalog.english !== preferences.en) {
    const entries = catalog.stages.map(s => {
      const trial=s.id.match(/^act(\d+)bossrush_/)
      const entry=trial ? {...s,area:(s.area || t(...categories.BOSS_RUSH))+" #"+trial[1]} : s
      return {...entry,path:stagePath(entry),difficulty:kind(s)}
    }).sort(byOperation);
    stageCatalog = { source: catalog.stages, english: preferences.en, catalog: entries,
      byId: new Map(entries.map(s => [s.id, s])), originals: new Map(catalog.stages.map(s => [s.id,s])) };
  }
  roster();
  function panel(value:boolean) { preferences.squadPanel = value; sessionStorage.panel = String(value); }
  ArkUI.stage({
    selection: catalog.serial, english: preferences.en, catalog: stageCatalog.catalog, current: stageCatalog.byId.get(catalog.current.id)!,
    categories: Object.fromEntries(Object.entries(categories).map(([k,v]) => [k,t(...v)])),
    adjacent: neighbours(catalog.stages, catalog.current).map(s => s && stageCatalog!.byId.get(s.id)),
    filters: {category: catalog.category,zone: catalog.zone,variant: catalog.variant,restriction: catalog.restriction,scope: catalog.scope,keywords: catalog.keywords,followStage: catalog.followStage},
    change(f) { ({category: catalog.category,zone: catalog.zone,variant: catalog.variant,restriction: catalog.restriction,scope: catalog.scope,keywords: catalog.keywords,followStage: catalog.followStage} = f); },
    starred: catalog.starred, recent: catalog.recentStages, squad: preferences.squadPanel, details: localizedIntel(catalog.d), panel,
    history: session.info?.details ? () => {
      preferences.historyStage=catalog.current?.id ?? ""
      preferences.mode="history"
    } : undefined,
    mark(id) {
      if (catalog.starred.has(id)) catalog.starred.delete(id);
      else catalog.starred.add(id);
      saveDraft();
    },
    select(id) {
      catalog.recentStages = [id, ...catalog.recentStages.filter(x => x !== id)].slice(0, 24);
      const original=stageCatalog?.originals.get(id);
      if (original) load(original);
    },
  });
}
