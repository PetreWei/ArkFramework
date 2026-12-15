import type {WorkspaceInfo} from "./contract"
import type {Member, Training, Operator} from "./roster"
import type {Stage} from "./stages"
import type {Intel} from "./intel"
import type {Meter, RecordEntry} from "./metrics"

export interface RuntimeSnapshot {
  presetFormations?: boolean
  trainingGrounds?: string[]
  connected: boolean
  suspended?: boolean
  owned?: boolean
  queued?: boolean
  ready?: boolean
  instance?: string
  scene?: string
  stage?: string
  phase?: 0|1|2|3|4
  training?: Member[]
  members?: string[]
  damage?: Meter
  notice?: string
  error?: string
}
export function catalogState() {
  return {
    presetBuilds:{} as Record<string,Member[]>,
    catalogReady:false, stages:[] as Stage[], ops:[] as Operator[], training:{} as Record<string,Training>,
    current:undefined as Stage|undefined, d:null as Intel|null|false, serial:0,
    category:"", zone:"", variant:"", restriction:"", scope:"", keywords:"",
    starred:new Set<string>(), recentStages:[] as string[], followStage:true,
  }
}

export function squadState() {
  return {
    team:[] as string[], editing:"", builds:{} as Record<string,Member>,
    presets:[] as (RecordEntry["squad"]|null)[], slotIndex:0, unsaved:false, savingSlot:false, storageIssue:false,
    undoTraining:null as Member[]|null, redoTraining:null as Member[]|null, draftIssue:"",
  }
}

export function sessionState() {
  return {
    info:undefined as WorkspaceInfo|undefined,
    ready:false, connection:"loading", live:null as RuntimeSnapshot|null,
    sending:false, reading:false, requestGeneration:0, uncertain:sessionStorage.unconfirmed === "1",
  }
}

export function preferencesState() {
  return {
    locale:"zh-CN",historyStage:"",en: sessionStorage.lang==="en", mode:"stage", squadPanel:false}
}
