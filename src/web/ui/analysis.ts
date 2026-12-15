import {workspace as ws, flash} from "./main"
import * as ArkUI from "./main"
import {t} from "./i18n"
import {lookup} from "./squads"
import {image} from "./images"
import {json} from "./api"
import {restore} from "./training"
import {saveDraft} from "./draft"
import {render} from "./workbench"

export function analysisPage() {
  const history = ws.mode === "history";
  const meter = history || ws.live?.queued ? undefined : ws.live?.damage;
  const count = meter && meter.stage === ws.current?.id && ws.d && !ws.d.conditional && !ws.d.branchCount
    ? ws.d.total : undefined;
  ArkUI.analysisPage({
    history, english: ws.en, code: ws.current?.code || "", connected: !!ws.live?.connected,
    meter, count,
    name: id => lookup(id)?.name || id,
    avatar: (img,id) => image(img,id,false),
    module: (id,mod) => ws.training[id]?.modules.find(x => x.id === mod)?.code || mod,
    records: () => json("history"),
    restore(squad) {
      try {
        restore(squad);
        ws.mode = "team";
        saveDraft();
        render();
      } catch {
        flash(t("无法载入此编队", "Cannot restore squad"));
      }
    },
  });
}
