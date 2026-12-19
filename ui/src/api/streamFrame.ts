import type {RuntimeSnapshot} from "../app/operationTypes"

// Each update references the last full SSE frame, never the mutable UI store.
export function restoreStreamFrame(base:RuntimeSnapshot|undefined,
  packet:RuntimeSnapshot & {streamDelta?:{tick:number;reuse:string[]}}):RuntimeSnapshot{
  const {streamDelta:delta,...next}=packet
  if(!delta)return next
  const field=next.field
  if(!base?.field || !field || delta.tick!==base.tick || next.instance!==base.instance ||
     next.runId!==base.runId || field.token!==base.field.token || field.frame<base.field.frame)
    throw Error("Stale battle stream baseline")
  for(const key of delta.reuse){
    if(key!=="tiles" && key!=="cards" && key!=="units" && key!=="events")
      throw Error("Unknown battle stream section")
    if(!Array.isArray(base.field[key]) || Object.hasOwn(field,key))throw Error("Invalid battle stream section")
    Object.assign(field,{[key]:base.field[key]})
  }
  return next
}
