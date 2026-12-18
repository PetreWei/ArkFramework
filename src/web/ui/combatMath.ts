// Static estimates follow PRTS "Game data basics" (page 1319).
// Rates are deltas, final factors are multipliers. Resolve stacking groups first.
export function attribute(base:number,{flat=0,rate=0,finalFlat=0,factors=[]}:{
  flat?:number;rate?:number;finalFlat?:number;factors?:number[]
}={}){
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
