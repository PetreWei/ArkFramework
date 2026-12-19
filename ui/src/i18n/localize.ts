import {stronghold} from "../operation/stage/stronghold"
import {catalog,preferences} from "../app/stores"
import {filters} from "../operation/squad/roster"
import {operationOrder} from "../app/startup"
import {languages,roles,t,categories} from "./i18n"
import {changeSystem,json} from "../api/api"
import {flash} from "../app/pages"
import {trainingGrounds} from "../operation/stage/trainingGrounds"
import type {Intel} from "../operation/intelligence/intel"

type Labels = Partial<Record<"branchIds"|"icons"|"skills"|"codes"|"ops"|"areas"|"stages"|"modules"|"filters"|"enemies",Record<string,string>>>
const packs=new Map<string,Labels>()
let source:Pick<typeof catalog,"ops"|"training"|"stages">|undefined
let selected:Labels={}, en:Labels={}
let generation=0
const safe=(value:string|undefined)=>value && !/\p{Script=Han}/u.test(value) ? value : ""
async function pack(code:string):Promise<Labels> {
  if(packs.has(code))return packs.get(code)!
  try {
    const labels=await json("labels/"+code)
    if(labels && typeof labels==="object" && Object.values(labels).every(group=>
      group && typeof group==="object" && Object.values(group).every(v=>typeof v==="string"))) {
      packs.set(code,labels)
      return labels
    }
  } catch { /* Offline catalogs can be installed without language packs. */ }
  return {}
}
function label(group:keyof Labels,id:string,original:string,fallback=id) {
  if(preferences.locale==="zh-CN")return original || selected[group]?.[id] || fallback
  const local=selected[group]?.[id]
  if(preferences.locale==="zh-TW")return local || original || fallback
  return (preferences.locale==="en"?safe(local):local) || safe(en[group]?.[id]) || safe(original) || safe(fallback) || "—"
}
export async function localize(code:string,persist=false) {
  if(!Object.hasOwn(languages,code))code="zh-CN"
  const ticket=++generation
  source??={ops:catalog.ops,training:catalog.training,stages:catalog.stages}
  const [local,english]=await Promise.all([pack(code),code==="ja"||code==="ko"?pack("en"):{}])
  if(ticket!==generation)return
  selected=local
  en=code==="en"?local:english
  preferences.locale=code
  preferences.en=code==="en"
  filters.branch=filters.factions=filters.query=""
  filters.page=0
  const id=catalog.current?.id
  const operators=new Map(source.ops.map(o=>[o.id,label("ops",o.id,o.name,o.code||o.id)]))
  function translated(names:Record<string,string>|undefined, fallback:string) {
    if(code==="zh-CN")return fallback
    const name=names?.[code]
    return (code==="en"?safe(name):name) || safe(names?.en) || fallback
  }
  catalog.stages=source.stages.map(s=>{
    const owner=s.operator && operators.get(s.operator)
    const area=s.zone?label("areas",s.zone,s.area||""):s.area
    const mission=s.zone && (s.category==="CLIMB_TOWER" || s.category==="ROGUELIKE" || s.category==="SANDBOX")
      ? selected.areas?.[s.zone] || en.areas?.[s.zone] : undefined
    const sandbox=s.category==="SANDBOX"
    const layoutName=sandbox && (selected.stages?.[s.id] || en.stages?.[s.id])
    const layoutCode=sandbox && (selected.codes?.[s.id] || en.codes?.[s.id])
    const localizedArea=mission || translated(s.areas,area||"")
    if(s.category==="AUTOCHESS")return stronghold(s,code,id=>selected.enemies?.[id] || en.enemies?.[id])
    return {...s,code:owner || layoutCode || label("codes",s.id,s.code,s.id),
      name:layoutName || (s.preview && !s.name ? "" : translated(s.names,label("stages",s.id,s.name,s.code===s.id?"":s.id))),
      area:s.category==="STORY"?t(...categories.STORY):localizedArea}
  })
  if(source.stages.length) {
    const ids=new Set(source.stages.map(s=>s.id))
    for(const [order,lesson] of trainingGrounds.entries()) {
      if(ids.has(lesson.id))continue
      catalog.stages.push({id:lesson.id,code:lesson.code,name:lesson.names[code]||lesson.names.en||lesson.code,
        category:"TRAINING",zone:"training_camp",area:t("训练场","Training Grounds"),
        order:operationOrder("TRAINING",order),path:"",difficulty:"",trainingCamp:true})
    }
  }
  if(id)catalog.current=catalog.stages.find(s=>s.id===id)
  catalog.ops=source.ops.map(o=>{
    const name=label("ops",o.id,o.name,o.code||o.id)
    // PRTS distinguishes alternate Amiya forms by their class in the CN name.
    const sortName=o.code==="R001" && o.id!=="char_002_amiya" && roles[o.category]
      ? o.name+"("+roles[o.category][0]+")" : o.name
    if(o.rarity<4)return {...o,name,sortName}
    const badgeId=o.id.replace(/^char_\d+_/,"uniequip_001_")
    const badgeName=local.modules?.[badgeId] || name+t("证章","'s Badge")
    return {...o,name,sortName,badgeName}
  })
  catalog.training=Object.fromEntries(Object.entries(source.training).map(([id,op])=>[id,{
    ...op,skills:op.skills.map((skill,i)=>({...skill,name:label("skills",id+"/"+(i+1),"","S"+(i+1)),icon:local.icons?.[id+"/"+(i+1)]})),
    branchId:local.branchIds?.[id],
    branch:op.branch?label("filters",op.branch,op.branch,local.branchIds?.[id]):"",
    factions:op.factions?.map(key=>label("filters",key,key)),
    modules:op.modules.map(m=>({...m,name:label("modules",m.id,m.name,m.code)}))
  }]))
  if(persist) {
    try {await changeSystem("locale="+code)}
    catch {flash(t("语言设置保存失败","Language preference not saved"))}
  }
}
export function localizedIntel(data:Intel|null|false) {
  return data && {...data,enemies:data.enemies.map(e=>({...e,name:label("enemies",e.id,e.name)}))}
}
