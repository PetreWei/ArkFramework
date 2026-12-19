import {roles} from "../../i18n/i18n"
import {releaseOrder} from "./releaseOrder"
import type {SquadInfo} from "../../live/metrics"
import { computed, reactive, shallowRef } from "vue"

type Gate = [number,number]
export interface Operator { id:string; name:string; category:string; code:string; rarity:number; sortName?:string; badgeName?:string }
export interface Training {
  levels:number[]
  skills:{name?:string;icon?:string;gate:Gate; ranks:Gate[]}[]
  modules:{id:string; name:string; code:string; gate:Gate; max:number}[]
  branch?:string
  branchId?:string
  position?:string
  factions?:string[]
}
export interface Member {
  id:string; elite:number; level:number; potential:number; trust?:number
  skill:number; skillLevel:number; module:string; moduleLevel:number
}
interface Roster {
  english:boolean
  title:string
  team:string[]
  ops:Operator[]
  training:Record<string,Training>
  member:Member|null
  limits:{cap:number;max:number}|null
  classes:Record<string,string>
  presets:(SquadInfo & {stage:string; label:string; members:Member[]}|null)[]
  reservedSlots:number[]
  slotIndex:number
  savingSlot:boolean
  unsaved:boolean
  canRedo:boolean
  canUndo:boolean
  image:(img:HTMLImageElement,id:string,large:boolean)=>void
  sortTeam:()=>void
  builds:Record<string,Member>
  replaceMember:(current:string,next:string)=>void
  move:(id:string,index:number)=>void
  removeMember:(index:number)=>void
  newSlot:()=>Promise<boolean>
  deleteSlot:(index:number)=>Promise<boolean>
  renameSlot:(index:number,name:string)=>Promise<boolean>
  exportTeam:()=>void
  importTeam:(file:File)=>void
  updateBuild:(key:keyof Member,value:string)=>void
  applyTraining:(action:string,skill:string,mod:string,potential?:number)=>void
  matchMeta:(op:Training,criteria:typeof filters)=>boolean
  unlocked:(member:Member,gate:Gate)=>boolean
  selectSlot:(index:number)=>Promise<boolean>
  edit:(id:string)=>void
  clear:()=>void
}
export const roster = shallowRef<Roster>(null!)
export function updateRoster(view:Roster) { roster.value = view }
export const filters = reactive({branch:"",position:"",factions:"",query:"",role:"",stars:"",page:0})
export {t} from "../../i18n/i18n"
export const rank = ["","#ccc","#a6df72","#61bbfa","#ceacff","#ffcf73","#ff9756"]
export const rarityColors=computed(()=>new Map(roster.value.ops.map(o=>[o.id,rank[o.rarity]])))
export const categories=computed(()=>new Map(roster.value.ops.map(o=>[o.id,o.category])))
export const nameOf = (id:string) => roster.value.ops.find(o=>o.id===id)?.name || id

export const internalOrder=(a:string,b:string)=>a.localeCompare(b,"en",{numeric:true})

const ranks = new Map(releaseOrder.map((id,i)=>[id,i]))
export function byRelease(a:string,b:string,oldest=false) {
  const left=ranks.get(a), right=ranks.get(b)
  if(left===undefined || right===undefined)
    return left===right ? internalOrder(a,b) : left===undefined ? 1 : -1
  return oldest ? right-left : left-right
}

const classOrder=Object.keys(roles)
const compareName=new Intl.Collator("zh").compare
export function byName(a:Operator,b:Operator,descending=false) {
  return compareName(a.sortName??a.name,b.sortName??b.name)*(descending?-1:1)
    || internalOrder(a.id,b.id)
}

// Reversing rarity leaves the class and CN name tie-breakers ascending.
export function byRarity(a:Operator,b:Operator,ascending=false) {
  return (a.rarity-b.rarity)*(ascending?1:-1)
    || classOrder.indexOf(a.category)-classOrder.indexOf(b.category)
    || byName(a,b)
}
