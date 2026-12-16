import {apiBase,headers,json} from "./api"
import {catalog,squad} from "./stores"
import {fixedSquad} from "./stages"
import {planFor,planKey,type Placement} from "./tactics"
import type {RecordEntry} from "./metrics"
import {snapshot} from "./training"

const safeId=/^[0-9]{1,20}-[0-9]{1,20}-[0-9]{1,20}$/

export function captureRun(){
  const stage=catalog.current!
  const preset=fixedSquad(stage)
  const members=preset?catalog.presetBuilds[stage.id]??[]:snapshot().members
  const draft=planFor(planKey(stage.id,preset?"preset":squad.slotIndex))
  const ids=preset?stage.presetRoster??members.map(m=>m.id):squad.team
  const units=Object.fromEntries(Object.entries(draft).filter(([id])=>ids.includes(id)))
  return JSON.stringify({version:1,stage:stage.id,preset,members,units,height:catalog.d?catalog.d.cells.length:undefined})
}

// Only the local web host sees these placements and trust values.
export async function storeRun(id:string,body:string){
  if(!safeId.test(id))throw Error()
  const response=await fetch(apiBase+"runs/"+id,{method:"POST",headers:{...headers,
    "If-Match":'"0"',"Content-Type":"application/json"},body,signal:AbortSignal.timeout(5000)})
  if(!response.ok)throw Error()
}

export async function enrichRun(record:RecordEntry):Promise<RecordEntry>{
  const fallback=record.preset?{...record,squad:{...record.squad,members:catalog.presetBuilds[record.stage]??[]}}:record
  if(!record.requestId||!safeId.test(record.requestId))return fallback
  try{
    const data=await json("runs/"+record.requestId)
    if(data?.version!==1||data.stage!==record.stage||!!data.preset!==!!record.preset||!Array.isArray(data.members))return fallback
    const members=record.preset?data.members:record.squad.members.map((m,i)=>{
      const saved=data.members[i]
      if(saved?.id!==m.id||saved.trust!=null&&(!Number.isInteger(saved.trust)||saved.trust<0||saved.trust>200))throw Error()
      return {...m,trust:saved.trust}
    })
    if(!data.units||Array.isArray(data.units)||typeof data.units!=="object")return fallback
    const entries=Object.entries(data.units) as [string,Placement][]
    if(entries.length>12||entries.some(([id,p])=>!/^char_[a-zA-Z0-9_]+$/.test(id)||
      ![p.x,p.y,p.turn].every(n=>Number.isInteger(n)&&n>=0&&n<=255)||p.turn>3))return fallback
    return {...record,squad:{...record.squad,members},plan:data.units,height:data.height}
  }catch{return fallback}
}
