import {expired, json} from "./api"
import {flash} from "./pages"
import {t} from "./i18n"
import {catalog, squad, session} from "./stores"
import {checked, valid} from "./rules"
import type {WorkspaceInfo} from "./contract"
import type {Stage} from "./stages"
import type {Training} from "./roster"
import type {RecordEntry} from "./metrics"

type Slots = (RecordEntry["squad"] | null)[]
function isRecord(value:unknown):value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function gate(value:unknown) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isInteger)
}

function profile(value:unknown):value is Training {
  return isRecord(value) && Array.isArray(value.levels) && value.levels.length > 0 &&
    value.levels.every(n => Number.isInteger(n) && n > 0) &&
    Array.isArray(value.skills) && value.skills.every(s => gate(s?.gate) && Array.isArray(s.ranks) && s.ranks.every(gate)) &&
    Array.isArray(value.modules) && value.modules.every(m => gate(m?.gate) && typeof m.id === "string" && Number.isInteger(m.max)) &&
    (value.factions == null || Array.isArray(value.factions))
}

// Validate before publishing. Metadata may enrich an index entry, never replace its identity.
export function parseCatalog(raw:unknown, stages:Stage[]) {
  if (!isRecord(raw) || !isRecord(raw.ops) || !isRecord(raw.filters)) return null
  const {ops, filters} = raw
  if (!Object.values(ops).every(profile)) return null
  const enriched:Stage[] = []
  for (const stage of stages) {
    const row = filters[stage.id]
    if (row === undefined) {
      enriched.push(stage)
      continue
    }
    if (!isRecord(row)) return null
    const next = {...stage}
    for (const field of ["category", "zone", "area", "variant"] as const) {
      const value = row[field]
      if (value === undefined) continue
      if (typeof value !== "string") return null
      next[field] = value
    }
    if (row.preset !== undefined) {
      if (typeof row.preset !== "boolean") return null
      next.preset = row.preset
    }
    enriched.push(next)
  }
  // Provider iteration order can differ from the numeric equipment sequence.
  const training = Object.fromEntries(Object.entries(ops as Record<string, Training>).map(([id,op]) =>
    [id, {...op, modules:[...op.modules].sort((a,b)=>a.id.localeCompare(b.id,"en",{numeric:true}))}]))
  return {stages:enriched, training}
}

function slotList(value:unknown):value is Slots {
  return Array.isArray(value) && value.length >= 5 && value.length <= 256 && value.every(slot =>
    slot === null || (typeof slot?.stage === "string" && typeof slot.label === "string" &&
      Array.isArray(slot.members) && slot.members.every((m:unknown) => isRecord(m) && typeof m.id === "string")))
}

async function optional(path:string) {
  try { return await json(path) }
  catch (error) {
    if (expired(error)) throw error
    return null
  }
}

export async function restoreEditor(info:WorkspaceInfo) {
  const [metadata, slots] = await Promise.all([
    info.catalog ? optional("catalog") : null,
    info.details ? optional("squads") : null,
  ])
  const parsed = parseCatalog(metadata, catalog.stages)
  if (parsed) {
    catalog.stages = parsed.stages
    catalog.training = parsed.training
    catalog.catalogReady = true
  }
  if (slotList(slots)) squad.presets = slots
  else if (info.details) squad.storageIssue = true

  try {
    const saved = JSON.parse(sessionStorage.squad || "[]")
    if (valid(saved)) squad.team = saved
    else sessionStorage.removeItem("squad")
  } catch {
    sessionStorage.removeItem("squad")
  }
  if (parsed && sessionStorage.training) {
    try { squad.builds = checked(JSON.parse(sessionStorage.training), squad.team) }
    catch { sessionStorage.removeItem("training") }
  }
}

// An explicit local selection or shared draft always takes precedence over the live snapshot.
export function restoreLiveTeam() {
  const live = session.live
  if (sessionStorage.squad || sessionStorage.stage || !live?.connected || live.suspended ||
      !valid(live.members) || !live.stage || !catalog.stages.some(stage => stage.id === live.stage)) return
  if (live.training && catalog.catalogReady) {
    try {
      squad.builds = checked(live.training, live.members)
    } catch {
      flash(t("原生练度无效", "Invalid training"))
      return
    }
    sessionStorage.training = JSON.stringify(live.training)
  }
  squad.team = live.members
  sessionStorage.stage = live.stage
  sessionStorage.squad = JSON.stringify(squad.team)
}
