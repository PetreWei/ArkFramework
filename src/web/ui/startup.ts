import {stageSequence} from "./stageSequence"
import {categories} from "./i18n"
import {expired, json} from "./api"
import {catalog, squad} from "./stores"
import {checked, valid} from "./rules"
import type {WorkspaceInfo} from "./contract"
import {operationKey,type DuelRules,type Stage} from "./stages"
import type {Training} from "./roster"
import type {RecordEntry} from "./metrics"

type Slots = (RecordEntry["squad"] | null)[]
function isRecord(value:unknown):value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function duelRules(value:unknown):value is DuelRules {
  if(!isRecord(value) || !isRecord(value.pools) || !Array.isArray(value.rounds) || !value.rounds.length)return false
  const pools=value.pools
  return Object.values(pools).every(p=>isRecord(p) && Object.values(p).every(w=>typeof w==="number" && Number.isFinite(w) && w>0)) &&
    value.rounds.every(r=>isRecord(r) && Number.isInteger(r.round) && Number.isInteger(r.score) &&
      [r.Left,r.Right].every(s=>isRecord(s) && typeof s.pool==="string" && Object.prototype.hasOwnProperty.call(pools,s.pool) &&
        typeof s.min==="number" && Number.isInteger(s.min) && s.min>=0 && typeof s.max==="number" && Number.isInteger(s.max) && s.max>=s.min))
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
    if (row.duel===null || duelRules(row.duel)) next.duel=row.duel
    if (row.presetRoster !== undefined) {
      if (!Array.isArray(row.presetRoster) || row.preset!==true ||
          !row.presetRoster.every(id=>typeof id==="string" && id.length>0)) return null
      next.presetRoster = row.presetRoster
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

const sequenceSize=stageSequence.reduce((n,[,ids])=>n+ids.split(" ").length,0)
export function operationOrder(category:string,position=sequenceSize) {
  const groups=Object.keys(categories)
  const index=groups.indexOf(category)
  return (index<0 ? groups.length : index)*(sequenceSize+1)+position
}

// Attach the same CN release order to every locale, including index-only installs.
export function orderOperations(stages:Stage[]) {
  const groups=Object.keys(categories)
  const ranks=new Map<string,{category:string;order:number}>()
  for(const [category,ids] of stageSequence)
    for(const id of ids.split(" ")) ranks.set(id,{category,order:ranks.size})
  const chapters=new Map(stages.filter(s=>/^main_\d+-/.test(s.id) && s.zone)
    .map(s=>[Number(s.id.slice(5,7)),s]))
  const tutorials=new Map<string,Stage>()
  for(const [category,ids] of stageSequence) {
    if(category!=="MAIN")continue
    const chapter=ids.match(/main_(\d+)-/)
    const main=chapter && chapters.get(Number(chapter[1]))
    if(main)for(const id of ids.split(" "))if(id.startsWith("tr_"))tutorials.set(id,main)
  }
  for(const stage of stages) {
    const entry=ranks.get(stage.id)
    const fallback=stage.category==="SUB" ? "MAIN" : stage.category
    stage.category=entry?.category ?? (groups.includes(fallback) ? fallback : fallback==="GUIDE" ? fallback : "SIDE")
    stage.order=operationOrder(stage.category,entry?.order)
    const chapter=stage.category==="MAIN" && stage.id.match(/^(?:hard|sub|tough)_(\d+)-/)
    const main=chapter ? chapters.get(Number(chapter[1])) : tutorials.get(stage.id)
    if(main) {stage.zone=main.zone;stage.area=main.area}
    stage.familyKey=stage.category==="DUEL" ? stage.id : operationKey(stage)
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
  orderOperations(catalog.stages)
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
