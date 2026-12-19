import {shallowRef,watch} from "vue"
import {json} from "../../api/api"
import {preferences,session} from "../../app/stores"

export type Effect={trait?:"replace"|"append";talent?:number;range?:string;elite:number;level:number;potential:number;name?:string;text:string}
type Skill={recovery?:string|number;charges?:number;name:string;text:string;sp:number;initial:number;duration:number;mode:string}
export type Profile={text:string;traits:Effect[];talents:Effect[][];skills:Skill[][];modules:Record<string,Effect[][][]>}
export type Device={name:string;text:string;skills:Skill[]}
export type Handbook={text:string;parts:{title:boolean;text:string}[]}
const cache=new Map<string,Promise<Record<string,unknown>>>()
function bucket(path:string){
  let task=cache.get(path)
  if(!task){
    task=json(path).catch(()=>{cache.delete(path);return {}})
    cache.set(path,task!)
    if(cache.size>12)cache.delete(cache.keys().next().value!)
  }
  return task!
}
export function useInspection<T>(key:()=>string|undefined){
  const entry=shallowRef<T>()
  watch([key,()=>preferences.locale,()=>session.info?.tactics],async ([id,locale,enabled],_,cleanup)=>{
    entry.value=undefined
    if(!enabled||!id)return
    let stale=false
    cleanup(()=>{stale=true})
    const index=Array.from(id).reduce((n,c)=>n+c.codePointAt(0)!,0)%128
    const doc=await bucket("tactics/inspect-"+locale+"-"+index)
    if(!stale)entry.value=doc[id] as T|undefined
  },{immediate:true})
  return entry
}
