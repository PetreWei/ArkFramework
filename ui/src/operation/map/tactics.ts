import { reactive, shallowRef, watch } from "vue"
import {viewport,type TacticalData,type RangeTable} from "../intelligence/intel"
import {json} from "../../api/api"
import {preferences,session} from "../../app/stores"

// Keep a bounded set of drafts in this tab. Drafts never enter saved squad data.
export type Placement={x:number;y:number;turn:number;at?:number}
export const planKey=(stage:string,slot:number|"preset")=>JSON.stringify([stage,slot])
export const restoredPlan=shallowRef<{stage:string;slot:number|"preset";units:Record<string,Placement>}>()
const drafts=new Map<string,Record<string,Placement>>()
export function planFor(key:string){
  const plan=drafts.get(key)??reactive<Record<string,Placement>>({})
  drafts.delete(key)
  drafts.set(key,plan)
  if(drafts.size>32)drafts.delete(drafts.keys().next().value!)
  return plan
}

// Keep map state when switching tabs or UI language. Reset on a new stage selection.
let current=-1
const ui=reactive({
  filter:-1, group:"*", selected:0,ordinal:0,clock:-1, labels:true, route:true, locked:"",
  pan:viewport(0,0,1,0,0)
})
watch(()=>ui.selected,()=>{ui.ordinal=0;ui.clock=-1},{flush:"sync"})
watch(()=>[ui.filter,ui.group],()=>{ui.clock=-1},{flush:"sync"})
export type Tactics=typeof ui
export function tactics(selection:number) {
  if(current!==selection) {
    current=selection
    Object.assign(ui,{filter:-1,group:"*",selected:0,ordinal:0,clock:-1,route:true,locked:"",pan:viewport(0,0,1,0,0)})
  }
  return ui
}

export function useTacticalData(id:()=>string,withAbilities=true){
  const info=shallowRef<TacticalData>()
  const ranges=shallowRef<RangeTable>()
  const abilities=shallowRef<Record<string,string>>({})
  const enabled=()=>session.info?.tactics
  watch([id,enabled],async ([key,ready],_,cleanup)=>{
    info.value=undefined
    if(!ready||!key)return
    let stale=false
    cleanup(()=>{stale=true})
    const doc=await json("tactics/"+encodeURIComponent(key)).catch(()=>null)
    if(!stale && doc?.id===key && Array.isArray(doc.walk) && Array.isArray(doc.routes))info.value=doc
  },{immediate:true})
  watch(enabled,async ready=>{
    if(ready)ranges.value=await json("tactics").catch(()=>undefined)
  },{immediate:true})
  watch([()=>preferences.locale,enabled],async ([lang,ready],_,cleanup)=>{
    abilities.value={}
    if(!ready||!withAbilities)return
    let stale=false
    cleanup(()=>{stale=true})
    const text=await json("tactics/abilities-"+lang).catch(()=>null)
    if(!stale&&text)abilities.value=text
  },{immediate:true})
  return {info,ranges,abilities}
}
