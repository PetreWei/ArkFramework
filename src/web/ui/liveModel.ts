import type {LiveCard,RuntimeSnapshot} from "./operationTypes"
import type {TimingData} from "./intel"

import {framesPerSecond} from "./combatMath.ts"
type Unit=NonNullable<RuntimeSnapshot["field"]>["units"][number]

// Range membership does not establish target priority, visibility or actual blocking.
export function contact(a:Unit,b:Unit){
  if(a.enemy===b.enemy||a.hp===0||b.hp===0)return
  const [ally,enemy]=a.enemy?[b,a]:[a,b]
  if(ally.x===enemy.x&&ally.y===enemy.y)return "same"
  if(ally.range?.some(([x,y])=>x===enemy.x&&y===enemy.y))return "range"
}

export function chargeLimit(u:Unit,capacity?:number){
  if(!u.stacked||!capacity||capacity<=1||!Number.isInteger(capacity)||u.charges==null||
     !Number.isInteger(u.charges)||u.charges<0||u.charges>capacity)return
  return capacity
}

export function chargeSeconds(u:Unit,build:Pick<NonNullable<RuntimeSnapshot["training"]>[number],"id"|"skill"|"skillLevel">|undefined,timing?:TimingData){
  if(!build||build.id!==u.id||u.enemy||u.active||u.ready||u.sp==null||!Number.isFinite(u.sp)||u.sp<0)return
  const skill=timing?.skills[u.id]?.[build.skill-1]?.[build.skillLevel-1]
  if(!skill||skill[1]!==u.maxSp||skill[2]!=="INCREASE_WITH_TIME"||!Number.isFinite(skill[3])||skill[3]<=0||u.sp>=skill[1])return
  if(u.recoveryStopped||u.canRecover===false||u.spCost!=null&&u.spCost!==skill[1])return
  const rate=u.recoveryRate??skill[3]
  if(Number.isFinite(rate)&&rate>0)return (skill[1]-u.sp)/rate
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

// Standard ground radius squared. A tile can intersect the disk without its
// occupant being close enough. Never treat these candidates as confirmed blocks.
export const groundRadius=Math.sqrt(0.49999037)
export function groundCandidate(ally:Unit,enemy:Unit,capacity:number,motion?:string,demand=1){
  if(ally.enemy||!enemy.enemy||ally.hp===0||enemy.hp===0||motion!=="WALK"||
    !Number.isFinite(capacity)||!(demand>0)||capacity<demand)return false
  const dx=Math.max(0,Math.abs(ally.x-enemy.x)-0.5)
  const dy=Math.max(0,Math.abs(ally.y-enemy.y)-0.5)
  return dx*dx+dy*dy<=groundRadius*groundRadius
}

// Bracket the last observed single SP tick by its two sample frames. A pause
// advances no frames. Discard the bracket after a jump, a gap or a new cast.
export function spTracker(){
  type Sample={id:string;sp:number;cap:number;frame:number;tick?:[number,number]}
  let previous=new Map<number,Sample>(),token:number|undefined
  return (field:RuntimeSnapshot["field"])=>{
    const next=new Map<number,Sample>()
    if(field&&Number.isInteger(field.frame)&&field.frame>0&&field.frame<0xffffffff){
      for(const u of field.units){
        if(!u.instance||u.enemy||u.active||u.ready||u.recoveryStopped||u.canRecover===false||u.sp==null||!Number.isInteger(u.sp)||
          u.sp<0||!u.maxSp||u.sp>=u.maxSp)continue
        const sample:Sample={id:u.id,frame:field.frame,sp:u.sp,cap:u.maxSp}
        const old=token===field.token?previous.get(u.instance):undefined
        if(old&&old.id===u.id&&old.cap===u.maxSp&&field.frame>=old.frame&&field.frame-old.frame<framesPerSecond){
          if(old.sp===u.sp)sample.tick=old.tick
          else if(old.sp+1===u.sp&&old.frame<field.frame)sample.tick=[old.frame+1,field.frame]
        }
        next.set(u.instance,sample)
      }
    }
    previous=next
    token=field?.token
    return next
  }
}

export function chargeWindow(seconds:number,step:number,sample?:{frame:number;tick?:[number,number]}){
  let lo=Math.max(0,seconds-step),hi=seconds
  if(sample?.tick){
    const [first,last]=sample.tick
    const age=(sample.frame-last)/framesPerSecond
    const oldest=(sample.frame-first)/framesPerSecond
    if(age<step&&age>=0){
      lo=Math.max(lo,seconds-oldest)
      hi=seconds-age
    }
  }
  const a=Math.floor(lo*10+1e-8)/10,b=Math.ceil(hi*10-1e-8)/10
  return a===b?String(b):a+"–"+b
}

export function cardLimits(card:LiveCard,hud:NonNullable<RuntimeSnapshot["field"]>["hud"]){
  const cost=card.cost,dp=hud?.dp
  const deficit=cost!=null&&cost>=0&&dp!=null&&dp>=0?Math.max(0,cost-dp):undefined
  const slotsFull=!card.ignoresSlots&&hud?.slots===0
  const cooldown=card.cooldown!=null&&card.cooldown>0?Math.ceil(card.cooldown*10)/10:0
  return {deficit,slotsFull,cooldown}
}

// A melee unit can have several simultaneous candidates. Fit the smallest
// demands first to bound the count, without assigning a real blocking order.
export function blockLimit(capacity:number,demands:number[]){
  let n=0
  for(const cost of demands.filter(x=>x>0).sort((a,b)=>a-b)){
    if(cost>capacity)break
    capacity-=cost
    n++
  }
  return n
}

// Match the configured summon type, not a specific caster instance.
export function summonSources(builds:{id:string;skill:number}[],timing?:TimingData){
  const result=new Map<string,string|undefined>()
  for(const {id,skill} of builds){
    const tokens=timing?.tokens?.[id]
    if(!tokens)continue
    const [shared,skills]=tokens
    for(const token of [...shared,skills[skill-1]]){
      if(!token)continue
      result.set(token,result.has(token)&&result.get(token)!==id?undefined:id)
    }
  }
  return result
}

// Only the current primary attack trigger is observed. An impact may arrive later.
export function attackLinks<T extends Unit>(chosen:T|undefined,units:T[]){
  if(!chosen?.instance||chosen.hp===0)return []
  return units.filter(other=>other.instance&&other.instance!==chosen.instance&&other.hp!==0&&
    (chosen.attackTarget===other.instance||other.attackTarget===chosen.instance))
}

// Instance IDs are scoped to the current trial. Never infer a link from distance.
export function blockPartners<T extends Unit>(chosen:T|undefined,units:T[]):T[]{
  if(!chosen?.instance||chosen.hp===0)return []
  return units.filter(other=>{
    if(!other.instance||other.hp===0||other.enemy===chosen.enemy)return false
    const [enemy,ally]=chosen.enemy?[chosen,other]:[other,chosen]
    return enemy.blocked===true&&enemy.blocker===ally.instance
  })
}
