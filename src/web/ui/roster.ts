import {baseCosts,moduleCosts} from "./deploymentCosts"
import {releaseOrder} from "./releaseOrder"
import type {SquadInfo} from "./metrics"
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
  id:string; elite:number; level:number; potential:number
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
  slotIndex:number
  savingSlot:boolean
  unsaved:boolean
  canRedo:boolean
  canUndo:boolean
  image:(img:HTMLImageElement,id:string,large:boolean)=>void
  sortTeam:()=>void
  builds:Record<string,Member>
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
export {t} from "./i18n"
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

// Phase costs and the potential ranks that each reduce deployment cost by one.
export function deploymentCost(id:string, member?:Member) {
  const data=baseCosts[id]
  if(!data)return Infinity
  const [phases,discounts]=data
  const base=phases[member?.elite ?? phases.length-1] ?? Infinity
  const reduction=discounts.filter(rank=>rank<=(member?.potential ?? 6)).length
  const adjustment=member ? moduleCosts[member.module]?.[member.moduleLevel-1] : 0
  return base-reduction+(adjustment ?? 0)
}
