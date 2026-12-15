import {catalog, preferences, session, squad as editor} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {t} from "./i18n"
import {lookup} from "./rules"
import {image} from "./images"
import {json} from "./api"
import {restore} from "./training"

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
    restore(squad) {
      try {
        restore(squad);
        editor.unsaved = true;
        preferences.mode = "stage";
      } catch {
        flash(t("无法载入此编队", "Cannot restore squad"));
      }
    },
  });
}
