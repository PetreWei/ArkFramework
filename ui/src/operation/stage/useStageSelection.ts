import {catalog, preferences, session} from "../../app/stores"
import * as ArkUI from "../../app/main"
import {kind, t, categories, roles} from "../../i18n/i18n"
import {load} from "./selection"
import {saveDraft} from "../draft"
import {roster} from "../squad/squads"
import {localizedIntel} from "../../i18n/localize"
import {contractSite} from "./contingencyContract"
import {byOperation, neighbours} from "./rules"
import type {Stage} from "./stageCatalog"

// Project the navigation tree without changing provider IDs or battle metadata.
const oneOffs=new Set(["MULTI","LOCK","DESIGN","HALFIDLE","FOOTBALL","EXHIBITION","PHOTO"])
function terminalModes(){
  const modes:Record<string,string>={}
  for(const [key,label] of Object.entries(categories)){
    if(key==="STORY")modes.ARCHIVES=t("档案","Archives")
    else if(oneOffs.has(key))modes.OTHER=t("其他","Other")
    else if(key!=="TRAINING")modes[key]=t(...label)
  }
  return modes
}
function terminalEntry(s:Stage,classes:Map<string,string>):Stage{
  // Obstacle Drift pieces are reusable course sections, separate from the event operations.
  if(s.category==="COOP"){
    const part=s.id.match(/^map_act2multi_act2multi_raft_(hard_|tr_)?(start|mid|end)-(.+)$/)
    if(part){
      const course=part[1]==="hard_"?"IG-S-4":part[1]==="tr_"?"IG-TR-2":"IG-OR"
      const section=part[2]==="start"?t("起始段","Start"):part[2]==="mid"?t("中间段","Middle"):t("终点段","Finish")
      const code=course+" "+section+" "+part[3].toUpperCase()
      return {...s,zone:"ig2_segments",area:t("障碍漂航分段预览","Obstacle Drift previews"),code,name:""}
    }
  }
  if(s.category==="CRISIS"){
    const site=contractSite(s.code,s.zone||"",preferences.locale)
    if(site)return {...s,...site}
  }
  if(s.category==="STORY"){
    const role=classes.get(s.operator??"") || classes.get(s.presetRoster?.[0]??"") || ""
    const suffix=roles[role]?t(...roles[role]):t("其他","Other")
    return {...s,category:"ARCHIVES",zone:"memory_"+role,area:t(...categories.STORY)+"-"+suffix}
  }
  if(s.category==="TRAINING")return {...s,category:"ARCHIVES",zone:"training_camp",area:t(...categories.TRAINING)}
  if(oneOffs.has(s.category))return {...s,category:"OTHER",zone:s.category,area:t(...categories[s.category])}
  const trial=s.id.match(/^act(\d+)bossrush_/)
  if(trial)return {...s,area:(s.area || t(...categories.BOSS_RUSH))+" #"+trial[1]}
  return s
}
function stagePath(s:Stage,modes:Record<string,string>) {
  const name = modes[s.category] || s.category;
  return s.area ? name + " / " + s.area : name;
}
let stageCatalog: {source:Stage[]; english:boolean; catalog:Stage[]; byId:Map<string,Stage>; originals:Map<string,Stage>} | undefined;
export function stage() {
  if (!catalog.current) return ArkUI.stage(null);
  const modes=terminalModes()
  if (stageCatalog?.source !== catalog.stages || stageCatalog.english !== preferences.en) {
    const classes=new Map(catalog.ops.map(o=>[o.id,o.category]))
    const entries = catalog.stages.map(s => {
      const entry=terminalEntry(s,classes)
      return {...entry,path:stagePath(entry,modes),difficulty:kind(s)}
    }).sort(byOperation);
    stageCatalog = { source: catalog.stages, english: preferences.en, catalog: entries,
      byId: new Map(entries.map(s => [s.id, s])), originals: new Map(catalog.stages.map(s => [s.id,s])) };
  }
  roster();
  function panel(value:boolean) { preferences.squadPanel = value; sessionStorage.panel = String(value); }
  ArkUI.stage({
    selection: catalog.serial, english: preferences.en, catalog: stageCatalog.catalog, current: stageCatalog.byId.get(catalog.current.id)!,
    categories:modes,
    adjacent: neighbours(catalog.stages, catalog.current).map(s => s && stageCatalog!.byId.get(s.id)),
    starred: catalog.starred, squad: preferences.squadPanel, details: localizedIntel(catalog.d), panel,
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
