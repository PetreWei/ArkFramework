import type {RuntimeSnapshot} from "./operationTypes"
import type {TimingData} from "./intel"

type Unit=NonNullable<RuntimeSnapshot["field"]>["units"][number]

// Range membership does not establish target priority, visibility or actual blocking.
export function contact(a:Unit,b:Unit){
  if(a.enemy===b.enemy||a.hp===0||b.hp===0)return
  const [ally,enemy]=a.enemy?[b,a]:[a,b]
  if(ally.x===enemy.x&&ally.y===enemy.y)return "same"
  if(ally.range?.some(([x,y])=>x===enemy.x&&y===enemy.y))return "range"
}

export function chargeSeconds(u:Unit,build:Pick<NonNullable<RuntimeSnapshot["training"]>[number],"id"|"skill"|"skillLevel">|undefined,timing?:TimingData){
  if(!build||build.id!==u.id||u.enemy||u.active||u.ready||u.sp==null||!Number.isFinite(u.sp)||u.sp<0)return
  const skill=timing?.skills[u.id]?.[build.skill-1]?.[build.skillLevel-1]
  if(!skill||skill[1]!==u.maxSp||skill[2]!=="INCREASE_WITH_TIME"||!Number.isFinite(skill[3])||skill[3]<=0||u.sp>=skill[1])return
  return Math.ceil((skill[1]-u.sp)*10/skill[3])/10
}

// Only retain the last observed tile change for each continuously visible enemy.
export function movementTracker(){
  let token:number|undefined,frame=-1
  let last=new Map<number,{id:string;x:number;y:number;from?:[number,number]}>()
  return (field:RuntimeSnapshot["field"])=>{
    if(!field||token!==field.token||field.frame<frame)last.clear()
    token=field?.token
    frame=field?.frame??-1
    const next:typeof last=new Map()
    for(const u of field?.units??[]){
      if(!u.enemy||!u.instance)continue
      const old=last.get(u.instance)
      const from=old?.id===u.id?(old.x===u.x&&old.y===u.y?old.from:[old.x,old.y] as [number,number]):undefined
      next.set(u.instance,{id:u.id,x:u.x,y:u.y,from})
    }
    last=next
    return next
  }
}
