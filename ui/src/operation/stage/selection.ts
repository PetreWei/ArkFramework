import {catalog, session} from "../../app/stores"
import {trainingGrounds} from "./trainingGrounds"
import {stageCache} from "./stageCache"
import {api} from "../../api/api"
import {saveDraft} from "../draft"
import type {Stage} from "./stageCatalog"

const details = stageCache(async id => (await api("stages/" + encodeURIComponent(id))).text())

const previewDetails = stageCache(async id => (await api("previews/" + encodeURIComponent(id))).text())

export async function levelData(e:Stage){
  return e.preview ? (e.preview==="record" ? false : await previewDetails(e.id))
      : e.trainingCamp ? trainingGrounds.find(row=>row.id===e.id)?.intel ?? false : session.info?.catalog ? await details(e.id) : false;
}
export async function load(e:Stage, initial = false) {
  catalog.current = e;
  sessionStorage.stage = e.id;
  if (!initial) saveDraft();
  const v = ++catalog.serial;
  catalog.d = null;
  try {
    const next = await levelData(e)
    if (catalog.serial !== v) return;
    catalog.d = next;
  } catch {
    if (catalog.serial !== v) return;
    catalog.d = false;
  }
}
