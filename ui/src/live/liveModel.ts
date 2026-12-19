import type {LiveCard,RuntimeSnapshot,TrackPoint} from "../app/operationTypes"
import type {TimingData} from "../operation/intelligence/intel"

import {framesPerSecond} from "../operation/intelligence/combatMath.ts"
type Unit=NonNullable<RuntimeSnapshot["field"]>["units"][number]

// PRTS shared state IDs. Keep unknown or stage-specific values visible as raw IDs.
const characterStates=["DEFAULT","IDLE","ATTACK","COMBAT","SKILL","STUN","DEAD","BORN","DISAPPEAR","FROZEN","REBORN","DYING","DIALOG","DOZE"]
const enemyStates=["DEFAULT","MOVE","ATTACK","COMBAT","STUN","DEAD","BORN","REACH_EXIT","REBORN","UNBALANCE","FALLDOWN","DISAPPEAR","BLINK","FROZEN","LEVITATE","DIALOG","PALSY"]
export function stateCode(enemy:boolean,id:number){
  return Number.isInteger(id)?(enemy?enemyStates:characterStates)[id]:undefined
}

// Measure consecutive observations in simulation time, never infer an expiry time.
export function effectTracker(){
  let previous=new Map<string,number>()
  let token:number|undefined,last=-1
  return (field:RuntimeSnapshot["field"])=>{
    const since=new Map<string,number>()
    const result=new Map<number,Map<string,number>>()
    const now=field?.battleTime??(field?.frame??0)/framesPerSecond
    if(token!==field?.token||now<last||now-last>1)previous.clear()
    for(const u of field?.units??[]){
      if(u.instance==null||!u.effects?.length)continue
      const elapsed=new Map<string,number>()
      for(const effect of u.effects){
        const key=u.instance+":"+u.id+":"+effect
        const start=previous.get(key)??now
        since.set(key,start)
        elapsed.set(effect,now-start)
      }
      result.set(u.instance,elapsed)
    }
    previous=since
    token=field?.token
    last=now
    return result
  }
}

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

// Never join a missing frame or a teleport into a measured path.
export function footTrack(points:TrackPoint[]|undefined,width:number,height:number){
  if(!points?.length)return
  const run:TrackPoint[]=[]
  let length=0
  for(const p of points){
    const [frame,x,y]=p
    if(!Number.isSafeInteger(frame)||!(x>=-0.5&&x<width-0.5&&y>=-0.5&&y<height-0.5)){
      run.length=0
      length=0
      continue
    }
    const prev=run.at(-1)
    if(prev){
      const distance=Math.hypot(x-prev[1],y-prev[2])
      if(frame!==prev[0]+1||distance>1){
        run.length=0
        length=0
      }else length+=distance
    }
    run.push(p)
  }
  if(run.length<2)return
  return {points:run.map(([,x,y])=>[(x+0.5)*50,(height-0.5-y)*50].join(",")).join(" "),
    speed:length*framesPerSecond/(run.length-1)}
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

// A DP delta can include passive recovery or a skill. Never label it a refund.
type Deployment = {cost?:number; change?:number}
function emptyDeployments(){
  return {onField:new Map<number,Deployment>(),returned:new Map<number,Deployment>()}
}

export function deploymentTracker(){
  let previous:RuntimeSnapshot["field"]
  let ledger=emptyDeployments()
  return (field:RuntimeSnapshot["field"])=>{
    const before=previous
    previous=field
    if(!field||!before||field.token!==before.token||field.frame<before.frame){
      ledger=emptyDeployments()
      return ledger
    }
    if(field.frame===before.frame){previous=before;return ledger}
    if(!before.unitsComplete||!field.unitsComplete||!field.cardsComplete||!before.cardsComplete||
       field.frame-before.frame>framesPerSecond){
      ledger=emptyDeployments()
      return ledger
    }
    const allies=(sample:NonNullable<typeof field>)=>sample.units.filter((u):u is Unit & {instance:number}=>!u.enemy&&u.instance!=null)
    const old=allies(before),now=allies(field)
    const arrived=now.filter(u=>!old.some(a=>a.instance===u.instance))
    const left=old.filter(u=>!now.some(a=>a.instance===u.instance))
    if(!arrived.length&&!left.length)return ledger
    const from=before.hud?.dp,to=field.hud?.dp
    const change=arrived.length+left.length===1&&from!=null&&to!=null&&from>=0&&to>=0?to-from:undefined
    // Several summons can share a single card. Keep each deployment separate.
    const onField=new Map(ledger.onField),returned=new Map(ledger.returned)
    for(const u of left){
      const last=onField.get(u.instance)
      onField.delete(u.instance)
      if(u.cardUid==null||u.token)continue
      const card=field.cards?.find(c=>c.uid===u.cardUid&&c.id===u.id&&c.inHand)
      if(card&&!now.some(v=>v.cardUid===u.cardUid))
        returned.set(u.cardUid,{cost:last?.cost??u.unitCost,change})
    }
    for(const u of arrived){
      if(u.cardUid==null)continue
      returned.delete(u.cardUid)
      const card=before.cards?.find(c=>c.uid===u.cardUid&&c.id===u.id&&c.inHand)
      if(card)onField.set(u.instance,{cost:card.cost,change})
    }
    ledger={onField,returned}
    return ledger
  }
}

export function summonOwner<T extends Unit>(unit:T|undefined,units:T[]){
  if(!unit?.token||unit.hostCardUid==null)return
  const matches=units.filter(a=>!a.enemy&&a.token===false&&a.cardUid===unit.hostCardUid)
  return matches.length===1?matches[0]:undefined
}

const handClasses=["WARRIOR","SNIPER","TANK","MEDIC","SUPPORT","CASTER","SPECIAL","TOKEN","TRAP","PIONEER"]
export function orderedHand(cards:LiveCard[],classes:Map<string,string>){
  function order(id:string){
    const role=classes.get(id)??(id.startsWith("token_")?"TOKEN":"TRAP")
    const i=handClasses.indexOf(role)
    return i<0?handClasses.length:i
  }
  return cards.filter(c=>c.inHand&&c.visible&&c.status!=="hidden").sort((a,b)=>{
    const diff=(a.baseCost??a.rawCost??a.cost??Infinity)-(b.baseCost??b.rawCost??b.cost??Infinity)
    const role=order(a.id)-order(b.id)
    if(diff||role)return diff||role
    const x=a.id.replaceAll("_","!"),y=b.id.replaceAll("_","!")
    return x<y?-1:x>y?1:0
  })
}

export function retreatEstimate(u:Unit,paid:number|undefined,base:number|undefined,branch?:string,mod?:string){
  if(!u.withdrawable||u.token!==false||u.refundAllowed==null)return
  if(!u.refundAllowed)return 0
  if(paid==null||!Number.isInteger(paid)||paid<0)return
  if(mod==="CHG-X")return paid
  if(mod==="EXE-X")return Math.floor(paid*4/5)
  if(base==null||!Number.isInteger(base)||base<0||!branch)return
  return Math.min(base,branch==="charger"?paid:Math.floor(paid/2))
}
