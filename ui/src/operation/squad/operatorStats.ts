import {attackInterval,roundEven} from "../intelligence/combatMath"
import {moduleData,operatorData} from "./operatorData"
import type {Member} from "./roster"

export function operatorStats(member:Member){
  const data=operatorData[member.id]
  const phase=data?.[0][member.elite]
  if(!phase)return null
  const [limit,start,end]=phase
  const fraction=(member.level-1)/Math.max(1,limit-1)
  const stats=start.slice()
  end.forEach((max,i)=>{stats[i]=roundEven(start[i]+(max-start[i])*fraction)})
  const trust=Math.floor(Math.min(member.trust??200,100)/2)*2
  data[2].forEach((bonus,i)=>{stats[i]+=roundEven(bonus*trust/100)})
  for(const [rank,index,value] of data[1]){
    if(member.potential>=rank)stats[index]+=value
  }
  if(member.module){
    const bonuses=moduleData[member.module]?.[member.moduleLevel-1]
    if(!bonuses)return null
    for(const [index,value] of bonuses)stats[index]+=value
  }
  const [hp,atk,def,res,redeploy,cost,block,interval,speed]=stats
  return [hp,atk,def,res,redeploy,cost,block,roundEven(attackInterval(interval,speed)*100)/100]
}
