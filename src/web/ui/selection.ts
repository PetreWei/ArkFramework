import {catalog, session} from "./stores"
import {kind} from "./i18n"
import {trainingGrounds} from "./trainingGrounds"
import {stageCache} from "./stageCache"
import {api} from "./api"
import {saveDraft} from "./draft"
import type {Stage} from "./stages"

const details = stageCache(async id => (await api("stages/" + encodeURIComponent(id))).text())

const previewDetails = stageCache(async id => (await api("previews/" + encodeURIComponent(id))).text())

export async function load(e:Stage, initial = false) {
  catalog.current = e;
  catalog.followStage = true;
  catalog.category = e.category==="GUIDE" ? "" : e.category || "";
  catalog.zone = e.zone || "";
  catalog.keywords = "";
  if (catalog.variant && kind(e) !== catalog.variant) catalog.variant = "";
  if (catalog.restriction && e.preset !== (catalog.restriction === "preset")) catalog.restriction = "";
  if (catalog.scope === "star" && !catalog.starred.has(e.id)) catalog.scope = "";
  sessionStorage.stage = e.id;
  if (!initial) saveDraft();
  const v = ++catalog.serial;
  catalog.d = null;
  try {
    const next = e.preview ? (e.preview==="record" ? false : await previewDetails(e.id))
      : e.trainingCamp ? trainingGrounds.find(row=>row.id===e.id)?.intel ?? false : session.info?.catalog ? await details(e.id) : false;
    if (catalog.serial !== v) return;
    catalog.d = next;
  } catch {
    if (catalog.serial !== v) return;
    catalog.d = false;
  }
}
