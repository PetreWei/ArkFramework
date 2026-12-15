import {workspace as ws} from "./main"
import {kind} from "./i18n"
import {stageCache} from "./stageCache"
import {api} from "./api"
import {saveDraft} from "./draft"
import type {Stage} from "./stages"

const details = stageCache(async id => (await api("stages/" + encodeURIComponent(id))).text())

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
  try {
    const next = ws.info?.details ? await details(e.id) : false;
    if (ws.serial !== v) return;
    ws.d = next;
  } catch {
    if (ws.serial !== v) return;
    ws.d = false;
  }
}
