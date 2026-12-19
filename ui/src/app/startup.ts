import {squadLimit} from "../operation/squad/capacity"
import {familyParents,mainStories,stageSequence} from "../operation/stage/stageSequence"
import {categories} from "../i18n/i18n"
import {expired, json} from "../api/api"
import {catalog, squad} from "./stores"
import {checked, valid} from "../operation/stage/rules"
import type {WorkspaceInfo} from "../api/apiContract"
import {type DuelRules,type Stage} from "../operation/stage/stageCatalog"
import type {Member,Training} from "../operation/squad/roster"
import type {RecordEntry} from "../live/metrics"

type Slots = (RecordEntry["squad"] | null | false)[]
export function unpackSlots(slots:Slots) {
  squad.reservedSlots=slots.flatMap((slot,i)=>slot===false?[i]:[])
  return slots.map(slot=>slot===false?null:slot)
}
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
  return Array.isArray(value) && value.length === squadLimit && value.every(slot =>
    slot === false || slot === null || (typeof slot?.stage === "string" && typeof slot.label === "string" &&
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
    if(stage.id==="act17d7_01"){
      stage.zone="april_2021"
      stage.area="2021"
    }
    stage.order=operationOrder(stage.category,entry?.order)
    const chapter=stage.category==="MAIN" && stage.id.match(/^(?:hard|sub|tough)_(\d+)-/)
    const main=chapter ? chapters.get(Number(chapter[1])) : tutorials.get(stage.id)
    if(main) {stage.zone=main.zone;stage.area=main.area}
    stage.familyKey=Object.hasOwn(familyParents,stage.id) ? familyParents[stage.id] : stage.id
  }
}

// Preview records are never published to the native resource index.
export function appendPreviews(stages:Stage[], input:unknown) {
  if(!Array.isArray(input) || !stages.length)return
  const known=new Map(stages.map(s=>[s.id,s]))
  const groups=new Map<string,number>()
  for(const row of input) {
    if(!isRecord(row) || typeof row.id!=="string" || !/^[a-zA-Z0-9_#-]+$/.test(row.id) || known.has(row.id) ||
       typeof row.category!=="string" || !Object.hasOwn(categories,row.category) ||
       typeof row.zone!=="string" || typeof row.area!=="string" || typeof row.code!=="string" ||
       typeof row.name!=="string" || typeof row.preview!=="string" || !["level","map","record"].includes(row.preview))continue
    if(row.kind==="internal" || row.id.endsWith("_autochess_enemy_data"))continue
    const asset=row.kind==="asset" || (row.fileOnly && (row.category==="COOP" || row.category==="AUTOCHESS"))
    // Older preview indexes put Operational Intelligence in Side Stories.
    const firstVignette=row.id.startsWith("act4d0_")
    const category=firstVignette ? "VIGNETTE" : row.category
    const parent=typeof row.parent==="string" ? known.get(row.parent) : undefined
    if(row.parent && (!parent || parent.category!==category))continue
    // Historical missions share the rerun chapter.
    const event=row.id.startsWith("act21side_") ? known.get("act21side_01") : undefined
    const family=typeof row.family==="string" ? row.family : row.id
    const key=JSON.stringify([category,row.zone,family])
    if(!groups.has(key))groups.set(key,groups.size)
    const offset=(groups.get(key)!+1)/(input.length+1)
    const position=event?.order ?? operationOrder(category,firstVignette ? -1 : sequenceSize)
    const labels=(x:unknown)=>isRecord(x) && Object.values(x).every(v=>typeof v==="string") ? x as Record<string,string> : undefined
    const entry:Stage={id:row.id,code:row.code,name:row.name,category,
      area:parent?.area??event?.area??row.area,zone:parent?.zone??event?.zone??row.zone,path:"",difficulty:"",
      kind:asset?"asset":row.kind==="layout"?"layout":"operation",
      levelKey:typeof row.levelKey==="string"?row.levelKey:undefined,
      familyKey:parent?.familyKey??key,variant:typeof row.variant==="string"?row.variant:undefined,
      order:parent?.order??position+offset,
      preview:row.preview as Stage["preview"], names:labels(row.names),areas:labels(row.areas),
      operator:typeof row.operator==="string"?row.operator:undefined}
    if(row.preset && Array.isArray(row.presetRoster) && row.presetRoster.every(id=>typeof id==="string")){
      entry.preset=true
      entry.presetRoster=row.presetRoster
    }
    stages.push(entry)
    known.set(entry.id,entry)
  }
}

function presetMember(m:unknown):m is Member {
  if(!isRecord(m) || typeof m.id!=="string" || !m.id || typeof m.module!=="string")return false
  const range=(n:unknown,max:number,min=0)=>typeof n==="number" && Number.isInteger(n) && n>=min && n<=max
  return range(m.elite,2) && range(m.level,100,1) && range(m.potential,6,1) && range(m.trust,200) &&
    range(m.skill,3) && range(m.skillLevel,10) && range(m.moduleLevel,3)
}

export async function restoreEditor(info:WorkspaceInfo) {
  const [metadata, slots, previews, presets] = await Promise.all([
    info.catalog ? optional("catalog") : null,
    info.details ? optional("squads") : null,
    info.previews ? optional("previews") : null,
    info.presets ? optional("presets") : null,
  ])
  const parsed = parseCatalog(metadata, catalog.stages)
  if (parsed) {
    catalog.stages = parsed.stages
    catalog.training = parsed.training
    catalog.catalogReady = true
  }
  orderOperations(catalog.stages)
  appendPreviews(catalog.stages,previews)
  // Older provider snapshots may include cutscenes even when the resource index omits them.
  catalog.stages=catalog.stages.filter(s=>s.kind!=="asset" && !mainStories.has(s.id))
  if(isRecord(presets)){
    for(const [id,rows] of Object.entries(presets)){
      if(Array.isArray(rows) && rows.length && rows.length<=100 && rows.every(presetMember))
        catalog.presetBuilds[id]=rows
    }
  }
  if (slotList(slots)) squad.presets = unpackSlots(slots)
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
