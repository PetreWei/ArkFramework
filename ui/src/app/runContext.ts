import {apiBase,headers,json} from "../api/api"
import {catalog,squad,session} from "./stores"
import {fixedSquad} from "../operation/stage/stageCatalog"
import {planFor,planKey,type Placement} from "../operation/map/tactics"
import type {RecordEntry} from "../live/metrics"
import {parseUnits} from "../operation/strategy"
import {snapshot} from "../operation/squad/training"

const safeId=/^[0-9]{1,20}-[0-9]{1,20}-[0-9]{1,20}$/

export function captureRun(){
  const stage=catalog.current!
  const preset=fixedSquad(stage)&&!session.overrides[stage.id]?.customSquad
  const members=preset?catalog.presetBuilds[stage.id]??[]:snapshot().members
  const draft=planFor(planKey(stage.id,preset?"preset":squad.slotIndex))
  const ids=preset?stage.presetRoster??members.map(m=>m.id):squad.team
  const units=Object.fromEntries(Object.entries(draft).filter(([id])=>ids.includes(id)))
  return JSON.stringify({version:1,stage:stage.id,preset,members,units,height:catalog.d?catalog.d.cells.length:undefined})
}

// The host keeps the deployment plan and the original editor settings.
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
      return {...m,trust:m.trust??saved.trust}
    })
    const units=parseUnits(data.units)
    if(!Number.isInteger(data.height)||data.height<1||data.height>256||Object.values(units).some(p=>p.y>=data.height))return fallback
    return {...record,squad:{...record.squad,members},plan:units,height:data.height}
  }catch{return fallback}
}
