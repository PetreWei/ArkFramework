import type {Stage} from "../operation/stage/stageCatalog"
import type {Operator} from "../operation/squad/roster"

// API and provider versions evolve independently of the desktop release.
export const apiVersion = 1
export const workspaceVersion = 6

export interface WorkspaceInfo {
  version:number
  workspaceVersion:number
  loaded:boolean
  stages:number
  operators:number
  previews?:boolean
  presets?:boolean
  tactics?:boolean
  catalog:boolean
  details:boolean
}

interface Index {
  info:WorkspaceInfo
  stages:Stage[]
  ops:Operator[]
}

function entries(rows:unknown, count:unknown):rows is Operator[] {
  if (!Array.isArray(rows) || rows.length !== count) return false
  const ids = new Set<string>()
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id) ||
        typeof row.code !== "string" || typeof row.name !== "string" ||
        typeof row.category !== "string" || !Number.isInteger(row.rarity)) return false
    ids.add(row.id)
  }
  return true
}

// Commit all three responses together. An invalid index must not trigger draft restoration.
export function parseIndex(status:unknown, stages:unknown, ops:unknown):Index|"incompatible"|"invalid" {
  if (!status || typeof status !== "object") return "invalid"
  const info = status as Partial<WorkspaceInfo>
  if (!Number.isInteger(info.version) || !Number.isInteger(info.workspaceVersion)) return "invalid"
  if (info.version !== apiVersion || info.workspaceVersion !== workspaceVersion) return "incompatible"
  if (typeof info.loaded !== "boolean" || typeof info.catalog !== "boolean" ||
      typeof info.details !== "boolean" || (info.details && !info.catalog) ||
      !entries(stages, info.stages) || !entries(ops, info.operators) ||
      (!info.loaded && (info.catalog || stages.length || ops.length))) return "invalid"
  return {
    info: info as WorkspaceInfo, ops,
    stages: stages.map(({id, name, code, category}) => ({id, name, code, category, path:"", difficulty:""})),
  }
}
