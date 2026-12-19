import type {WorkspaceInfo} from "../api/apiContract"
import type {Member, Training, Operator} from "../operation/squad/roster"
import type {Stage} from "../operation/stage/stageCatalog"
import type {Intel} from "../operation/intelligence/intel"
import type {Meter, RecordEntry} from "../live/metrics"

export interface LiveCard {
  id:string
  uid?:number
  inHand?:boolean
  visible?:boolean
  ready?:boolean
  available?:boolean
  cost?:number
  rawCost?:number
  baseCost?:number
  cooldown?:number
  ignoresSlots?:boolean
  status?:"hidden"|"ready"|"cost"|"cooldown"|"slots"|"blocked"|"unknown"
}

export type TrackPoint=[frame:number,x:number,y:number]
interface ObservedCell {x:number;y:number;frame:number;hole:boolean}

export interface RuntimeSnapshot {
  tick?:number
  runId?:string
  actionResult?:{id:string;outcome:"accepted"|"verified"|"blocked"|"failed"|"timeout"|"unknown"|"stale"|"unsupported";frame:number}
  field?:{
    token:number;frame:number;speed:number;playable?:boolean;paused?:boolean;wallMs?:number;battleTime?:number
    events?:{sequence:number;kind:"state"|"skill"|"block"|"effect"|"appear"|"disappear"|"shift";origin?:ObservedCell;cell?:ObservedCell;lastState?:number;trail?:TrackPoint[];effect?:string;frame:number;instance:number;id:string;enemy:boolean;from:number;to:number}[]
    unitsComplete?:boolean
    hud?:{life:number;dp:number;slots:number;remaining:number;kills:number;leaks:number;total:number}
    cardsComplete?:boolean
    cards?:LiveCard[]
    tiles?:{x:number;y:number;terrain?:string;observed?:boolean;mobility?:number;obstacle?:boolean;hole?:boolean;occupied?:boolean;deployable?:boolean}[]
    units:{id:string;instance?:number;cardUid?:number;facing?:number;x:number;y:number;hp:number;enemy:boolean;blocked?:boolean;blocker?:number;blockUsed?:number;blockDemand?:number;
      stateId?:number;stateSince?:number;xy?:[number,number];trail?:TrackPoint[];
      currentHp?:number;maximumHp?:number;displayedShield?:number;effects?:string[];
      unitCost?:number;withdrawable?:boolean;refundAllowed?:boolean;token?:boolean;hostCardUid?:number;
      attackTarget?:number;attacking?:boolean;attackInterval?:number;castCheck?:boolean;stacked?:boolean;charges?:number;
      spCost?:number;canRecover?:boolean;recoveryStopped?:boolean;recoveryRate?:number;speed?:number;sp?:number;maxSp?:number;active?:boolean;ready?:boolean;remaining?:number;range?:[number,number][]}[]}
  id?:string
  customSquad?:boolean
  enemyRules?:boolean
  trialOptions?:boolean
  trialModifiers?:boolean
  trialTrust?:boolean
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
