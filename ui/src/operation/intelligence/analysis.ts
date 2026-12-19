import {catalog, preferences, session, squad as editor} from "../../app/stores"
import {flash} from "../../app/pages"
import * as ArkUI from "../../app/main"
import {t} from "../../i18n/i18n"
import {lookup} from "../stage/rules"
import {image} from "../../components/images"
import {json} from "../../api/api"
import {restore} from "../squad/training"
import {load} from "../stage/selection"
import {restoredPlan} from "../map/tactics"
import {fixedSquad} from "../stage/stageCatalog"
import {connectSquad,flushSquad,roster} from "../squad/squads"

export function analysisPage() {
  const history = preferences.mode === "history";
  const meter = history || session.live?.queued ? undefined : session.live?.damage;
  const count = meter && meter.stage === catalog.current?.id && catalog.d && !catalog.d.conditional && !catalog.d.branchCount
    ? catalog.d.total : undefined;
  ArkUI.analysisPage({
    history, english: preferences.en, code: catalog.current?.code || "", connected: !!session.live?.connected,
    meter, count,
    name: id => lookup(id)?.name || id,
    avatar: (img,id) => image(img,id,false),
    module: (id,mod) => catalog.training[id]?.modules.find(x => x.id === mod)?.code || mod,
    historyStage:preferences.historyStage,
    setHistoryStage:id=>{preferences.historyStage=id},
    stageLabel:id=>catalog.stages.find(s=>s.id===id)?.code ?? id,
    records: (offset=0,stage="") => json((offset ? "history/"+offset : "history")+
      (stage ? "?stage="+encodeURIComponent(stage) : "")),
    async restore(record) {
      try {
        await restoreSetup(record)
      } catch {
        flash(t("无法载入此编队", "Cannot restore squad"));
      }
    },
  });
}

export async function restoreSetup(record:Pick<import("../../live/metrics").RecordEntry,"stage"|"squad"|"plan"|"preset">){
  const stage=catalog.stages.find(s=>s.id===record.stage)
  if(!stage||record.squad.stage!==stage.id)throw Error()
  const fixed=fixedSquad(stage)&&!session.overrides[stage.id]?.customSquad
  if(fixed){
    void load(stage)
  }else{
    if(record.preset||!record.squad.members.length)throw Error()
    if(!await flushSquad()&&!confirm(t("放弃未保存的编队更改？","Discard unsaved squad changes?")))return
    restore(record.squad)
    connectSquad()
    roster()
  }
  restoredPlan.value=record.plan?{stage:stage.id,slot:fixed?"preset":editor.slotIndex,units:record.plan}:undefined
  preferences.mode = "stage";
}
