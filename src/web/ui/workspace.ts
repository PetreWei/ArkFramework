import type {Member, Training, Operator} from "./roster"
import type {Stage} from "./stages"
import type {Intel} from "./intel"
import type {Meter, RecordEntry} from "./metrics"

export interface RuntimeSnapshot {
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
export function initialWorkspace() {
  return {
    en: sessionStorage.lang==="en", mode:"stage", stages:[] as Stage[], ops:[] as Operator[],
    team:[] as string[], current:undefined as Stage|undefined, d:null as Intel|null|false,
    info:undefined as {details:boolean; workspaceVersion:number}|undefined, ready:false, connection:"loading", serial:0,
    category:"", squadPanel:false, zone:"", variant:"", restriction:"", scope:"", keywords:"",
    starred:new Set<string>(), recentStages:[] as string[], followStage:true, chosen:-1,
    training:{} as Record<string,Training>, presets:[] as (RecordEntry["squad"]|null)[],
    builds:{} as Record<string,Member>, slotIndex:0, editing:"", undoTraining:null as Member[]|null,
    live:null as RuntimeSnapshot|null, sending:false, reading:false, requestGeneration:0,
    savingSlot:false, draftIssue:"", uncertain:false
  }
}
