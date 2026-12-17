import type {WorkspaceInfo} from "./contract"
import type {Member, Training, Operator} from "./roster"
import type {Stage} from "./stages"
import type {Intel} from "./intel"
import type {Meter, RecordEntry} from "./metrics"

export interface RuntimeSnapshot {
  tick?:number
  runId?:string
  field?:{token:number;frame:number;speed:number;units:{id:string;x:number;y:number;hp:number;enemy:boolean;speed?:number;sp?:number;maxSp?:number;active?:boolean;ready?:boolean;remaining?:number;range?:[number,number][]}[]}
  id?:string
  customSquad?:boolean
  enemyRules?:boolean
  trialOptions?:boolean
  trialModifiers?:boolean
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
    starred:new Set<string>(), recentStages:[] as string[],
  }
}

export function squadState() {
  return {
    team:[] as string[], editing:"", builds:{} as Record<string,Member>,
    reservedSlots:[] as number[], presets:[] as (RecordEntry["squad"]|null)[], slotIndex:0, unsaved:false, savingSlot:false, storageIssue:false,
    undoTraining:null as Member[]|null, redoTraining:null as Member[]|null, draftIssue:"",
  }
}

export function sessionState() {
  return {
    info:undefined as WorkspaceInfo|undefined,
    ready:false, connection:"loading", live:null as RuntimeSnapshot|null,
    overrides:{} as Record<string,Record<string,number>>,
    sending:false, reading:false, requestGeneration:0, uncertain:sessionStorage.unconfirmed === "1",
  }
}

export function preferencesState() {
  return {
    locale:"zh-CN",historyStage:"",en: sessionStorage.lang==="en", mode:"stage", squadPanel:false}
}
