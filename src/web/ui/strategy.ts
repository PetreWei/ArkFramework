import {maxSquadMembers} from "./capacity"
import type {Placement} from "./tactics"
import type {Intel,RangeTable,TacticalData} from "./intel"
import type {Member} from "./roster"
import {operatorStats} from "./operatorStats"

export type Units=Record<string,Placement>
export function parseUnits(raw:unknown):Units{
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>maxSquadMembers)throw Error()
  const units:Units={}
  for(const [id,p] of Object.entries(raw) as [string,Placement][]){
    if(!/^char_[a-zA-Z0-9_]{1,90}$/.test(id)||![p.x,p.y,p.turn].every(n=>Number.isInteger(n)&&n>=0&&n<=255)||p.turn>3)throw Error()
    if(p.at!==undefined&&(!Number.isFinite(p.at)||p.at<0||p.at>86400))throw Error()
    units[id]={x:p.x,y:p.y,turn:p.turn,at:p.at}
  }
  return units
}
export function canPlace(data:Intel,info:TacticalData|undefined,ranges:RangeTable|undefined,units:Units,id:string,x:number,y:number){
  const field=data.cells[y]?.[x],unit=ranges?.units[id]
  if(!field||!unit||info?.excluded.includes(id)||field.terrain==="NONE")return false
  if(field.terrain!=="ALL"&&field.terrain!==unit.position&&unit.position!=="ALL")return false
  if(info?.blocked.some(([a,b])=>a===x&&b===data.cells.length-1-y))return false
  return !Object.entries(units).some(([k,p])=>k!==id&&x===p.x&&y===p.y)
}
// Scheduled times are battle-relative. Never infer them from fragment clocks.
export function schedule(units:Units,builds:Record<string,Member>,stats:Record<string,number>){
  const {initialCost,maxCost,costIncreaseTime:interval}=stats
  let balance:number|undefined=Number.isFinite(initialCost)&&interval>0&&maxCost>0?initialCost:undefined
  let ticks=0
  let previous=0
  let viable=true
  return Object.entries(units).sort((a,b)=>(a[1].at??Infinity)-(b[1].at??Infinity)).map(([id,p])=>{
    const cost=builds[id]?operatorStats(builds[id])?.[5]:undefined
    const earliest=viable&&balance!==undefined&&cost!==undefined&&cost<=maxCost
      ?Math.max(previous,(ticks+Math.max(0,cost-balance))*interval):undefined
    if(p.at===undefined||cost===undefined||balance===undefined)balance=undefined
    else{
      const now=Math.floor(p.at/interval)
      balance=Math.min(maxCost,balance+now-ticks)-cost
      previous=p.at
      if(balance<0)viable=false
      ticks=now
    }
    return {id,p,cost,balance,earliest}
  })
}
