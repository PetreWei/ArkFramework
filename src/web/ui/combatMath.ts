// Static estimates follow PRTS "Game data basics" (page 1319).
export const framesPerSecond=30
export function roundEven(value:number){
  const low=Math.floor(value)
  return value-low===0.5 ? low+Math.abs(low%2) : Math.round(value)
}

// Stack independent modifiers after resolving mutually exclusive sources.
export type Modifier={flat?:number;rate?:number;finalFlat?:number;factors?:number[]}
export function stackedAttribute(base:number,mods:Modifier[]){
  let flat=0,rate=0,finalFlat=0
  const factors:number[]=[]
  for(const m of mods){
    flat+=m.flat??0
    rate+=m.rate??0
    finalFlat+=m.finalFlat??0
    if(m.factors)factors.push(...m.factors)
  }
  return attribute(base,{flat,rate,finalFlat,factors})
}
export function attribute(base:number,{flat=0,rate=0,finalFlat=0,factors=[]}:Modifier={}){
  return factors.reduce((value,factor)=>value*(factor<0?1+factor:factor),
    (base+flat)*Math.max(0,1+rate)+finalFlat)
}

export function attackInterval(base:number,speed:number){
  return base*100/Math.min(600,Math.max(20,speed))
}

type Penetration={flat?:number;fraction?:number}
function effective(value:number,{flat=0,fraction=0}:Penetration={}){
  return Math.max(0,(value-flat)*(1-fraction))
}

// Compare independent damage types at identical power before shields, damage
// multipliers, vulnerability or HP caps. Keep precision until presentation.
export function hitComparison(attack:number,defense:number,resistance:number,options:{
  scale?:number;bonus?:number;armorPen?:Penetration;artsPen?:Penetration
}={}){
  const power=attack*(options.scale??1)+(options.bonus??0)
  if(![power,defense,resistance].every(Number.isFinite)||power<0)return
  for(const pen of [options.armorPen,options.artsPen]){
    const {flat=0,fraction=0}=pen??{}
    if(!Number.isFinite(flat)||flat<0||!(fraction>=0&&fraction<=1))return
  }
  const floor=power*0.05
  return {
    physical:Math.max(floor,power-effective(defense,options.armorPen)),
    arts:Math.max(floor,power*(100-effective(resistance,options.artsPen))/100),
    trueDamage:power
  }
}

// Full HP, identical independent hits, no shields, regeneration or phase gates.
export function hitsToDefeat(hp:number,damage:number){
  if(!Number.isFinite(hp)||hp<=0||!Number.isFinite(damage)||damage<=0)return
  const ratio=hp/damage
  const count=Math.max(1,Math.ceil(ratio-Number.EPSILON*ratio))
  return Number.isSafeInteger(count)?count:undefined
}

export function healing(attack:number,scale=1,missing=Infinity){
  if(!Number.isFinite(attack*scale)||attack<0||scale<0||!(missing>=0))return
  const total=attack*scale
  return {total,effective:Math.min(total,missing),excess:Math.max(0,total-missing)}
}

// A constant stream of identical hits against a single non-regenerating barrier.
// The 5% floor is already applied before independent damage multipliers.
export function impact(damage:number,hp:number,{multipliers=[],barrier=0,guards=0}:{
  multipliers?:number[];barrier?:number;guards?:number
}={}){
  if(![damage,hp,barrier,...multipliers].every(n=>Number.isFinite(n)&&n>=0)||
     !Number.isSafeInteger(guards)||guards<0||hp<=0)return
  const perHit=multipliers.reduce((n,m)=>n*m,damage)
  if(!Number.isFinite(perHit))return
  const absorbed=guards?0:Math.min(barrier,perHit)
  const loss=guards?0:Math.min(hp,perHit-absorbed)
  const count=hitsToDefeat(hp+barrier,perHit)
  return {perHit,absorbed,loss,count:count&&Number.isSafeInteger(count+guards)?count+guards:undefined}
}

// Flat terrain, stationary target and no collision. Pull samples start two or three tiles away.
export function shiftReference(force:number,mass:number,redirected=false){
  if(!Number.isInteger(force)||!Number.isInteger(mass)||mass<0)return
  const delta=force-mass
  const index=Math.max(0,Math.min(6,3+delta-(redirected?2:0)))
  const push=[0,0.11825,0.4403,1.6958,2.13705,2.95013,3.52392][index]
  const effect=[0,0.08492,0.37363,1.56247,1.98705,2.77347,3.33058][index]
  const pull=delta>=0?[2,3]:delta===-1?[0.5699,0.924]:delta===-2?[0.032,0.0325]:[0,0]
  return {push,effect,pull}
}
