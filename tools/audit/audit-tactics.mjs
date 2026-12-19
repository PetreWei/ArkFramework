// Run from the checkout root with node --experimental-strip-types tools/audit/audit-tactics.mjs.
// Read local inputs only. Emit aggregate counts, never squad or history contents.
import {readFileSync,readdirSync,existsSync} from "node:fs"
import {join} from "node:path"
import {excludedSpawns,firstCharge,groundObstacles} from "../../ui/src/operation/intelligence/intel.ts"

const data=process.argv[2]??"../ArknightsGameData/zh_CN/gamedata"
const root="runtime/data/tactics-v1"
const read=file=>JSON.parse(readFileSync(file,"utf8"))
const excel=table=>read(join(data,"excel",table+".json"))
const {units,ranges,timing}=read(process.argv[3]??join(root,"metadata.json"))
const chars={...excel("character_table"),...excel("char_patch_table").patchChars}
const skills=excel("skill_table")
const scripts=new Set()
const report={briefingStages:0,scripts:0,runeStages:0,restrictedStages:0,obstacleStages:0,parameterStages:0,operators:0,ranks:0,charges:0,stages:0,routes:0,empty:0,unknownMode:0,
  movingUnknown:0,mapOffsets:0,waveWaits:0,bossRest:0,unsupportedSteps:0,patrol:0,adjustedSamples:0,historySamples:0,totalMismatches:0,errors:0}
function check(ok,id){
  if(!ok&&++report.errors<=10)console.error("Mismatch",id)
}
for(const [id,op] of Object.entries(chars)){
  if(!id.startsWith("char_"))continue
  report.operators++
  const unit=units[id],table=timing.skills[id]
  const overrides=(op.skills??[]).map(s=>s.overrideTokenKey)
  const shared=Object.keys(op.displayTokenDict??{}).filter(tok=>!overrides.includes(tok)).sort()
  if(shared.length||overrides.some(Boolean))check(JSON.stringify(timing.tokens?.[id])===JSON.stringify([shared,overrides]),id)
  check(unit?.phases.length===op.phases.length&&table?.length===(op.skills?.length??0),id)
  for(const [i,phase] of op.phases.entries())
    check(unit?.phases[i]===phase.rangeId&&(!phase.rangeId||ranges[phase.rangeId]),id)
  for(const [i,{skillId}] of (op.skills??[]).entries()){
    const levels=skills[skillId]?.levels??[]
    check(table?.[i]?.length===levels.length,skillId)
    for(const [j,rank] of levels.entries()){
      report.ranks++
      const sp=rank.spData,charge=table?.[i]?.[j]
      check(unit?.skills[i]?.[j]===rank.rangeId&&(!rank.rangeId||ranges[rank.rangeId]),skillId)
      if(rank.skillType==="PASSIVE"||!sp?.spCost){check(charge===null,skillId);continue}
      report.charges++
      check(JSON.stringify(charge)===JSON.stringify([sp.initSp,sp.spCost,sp.spType,sp.increment,rank.duration,rank.skillType,sp.maxChargeTime])&&
        firstCharge(charge,0,0)?.remaining===Math.max(0,sp.spCost-sp.initSp),skillId)
    }
  }
}
const stages=new Map()
for(const file of readdirSync(root)){
  if(!/^stage-(?!brief-|inspect-|abilities-).*\.json$/.test(file))continue
  const d=read(join(root,file))
  report.stages++
  if(d.briefings?.length)report.briefingStages++
  for(const item of d.briefings??[]){
    check(["before","during","after"].includes(item.phase),file+" story phase")
    if(item.phase==="during")check(!!d.timeline[item.wave+":"+item.fragment],file+" story fragment")
    for(const key of Object.values(item.files)){
      if(scripts.has(key))continue
      scripts.add(key)
      report.scripts++
      if(!/^brief-(zh-CN|zh-TW|en|ja|ko)-[a-f0-9]{24}$/.test(key)){
        check(false,file+" script key")
        continue
      }
      const path=join(root,"stage-"+key+".json")
      const lines=existsSync(path)&&read(path).lines
      check(lines?.length>0&&lines.every(line=>line.parts?.every(p=>typeof p==="string")),file+" script text")
    }
  }
  if(d.runes?.length)report.runeStages++
  if(groundObstacles(d).size)report.obstacleStages++
  const params=Object.keys(d.tileParams??{})
  if(params.length)report.parameterStages++
  for(const key of params){
    const [x,y]=key.split(",").map(Number)
    check(d.walk[d.walk.length-1-y]?.[x]!=null,file+" tile parameters "+key)
  }
  const restrictions=d.runes?.filter(([id])=>id==="global_forbid_location")??[]
  if(restrictions.length)report.restrictedStages++
  for(const [,args] of restrictions){
    for(const [,row,col] of String(args.location).matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*\)/g)){
      check(d.blocked.some(([x,y])=>x===+col&&y===+row),file+" forbidden location "+row+","+col)
    }
  }
  stages.set(d.id,d.stats.moveMultiplier)
  check(Number.isFinite(d.stats.moveMultiplier)&&d.stats.moveMultiplier>=0,file+" movement")
  check(file==="stage-"+d.id+".json"&&d.walk.length&&d.walk.every(row=>row.length===d.walk[0].length),file)
  for(const r of [...d.routes,...d.extraRoutes]){
    if(!r){report.empty++;continue}
    report.routes++
    if(!["FLY","WALK"].includes(r.mode)){
      report.unknownMode++
      if(String(r.start)!==String(r.end)||r.steps.some(([,v])=>Array.isArray(v)&&String(v)!==String(r.start)))
        report.movingUnknown++
    }
    if(r.steps.some(([k])=>k==="PATROL_MOVE"))report.patrol++
    if(r.steps.some(([k])=>k==="MAP_OFFSET_MOVE"))report.mapOffsets++
    if(r.steps.some(([k])=>k==="WAIT_CURRENT_WAVE_TIME"))report.waveWaits++
    if(r.steps.some(([k])=>k==="WAIT_BOSSRUSH_WAVE"))report.bossRest++
    if(r.steps.some(([k])=>!["MAP_OFFSET_MOVE","WAIT_CURRENT_WAVE_TIME","MOVE","APPEAR_AT_POS","DISAPPEAR","ALERT","WAIT_CURRENT_FRAGMENT_TIME",
      "WAIT_FOR_SECONDS","PATROL_MOVE"].includes(k)))report.unsupportedSteps++
  }
}
// Compare scheduler totals only for simple stages without random groups or branches.
const history="runtime/trial-history"
const catalog=excel("stage_table").stages
for(const file of existsSync(history)?readdirSync(history):[]){
  if(!/^\d+\.json$/.test(file))continue
  const {stage,hud}=read(join(history,file))
  const key=catalog[stage]?.levelId?.toLowerCase()
  if(!key||!stages.has(stage)||!Number.isInteger(hud?.schedulerTotal))continue
  const path=join(data,"levels",key+".json")
  if(!existsSync(path))continue
  const level=read(path)
  check(stages.get(stage)===level.options.moveMultiplier,stage+" movement")
  if(Object.keys(level.branches??{}).length)continue
  const spawns=level.waves.flatMap(w=>w.fragments.flatMap(f=>f.actions??[]))
    .filter(a=>a&&a.managedByScheduler!==false&&["SPAWN",0].includes(a.actionType))
  if(spawns.some(a=>a.hiddenGroup||a.randomSpawnGroupKey||a.randomSpawnGroupPackKey))continue
  report.historySamples++
  const {enemies}=read(join(root,"stage-"+stage+".json"))
  const excluded=excludedSpawns(spawns.map(a=>({id:a.key,count:a.count})),enemies)
  if(excluded)report.adjustedSamples++
  if(hud.schedulerTotal!==spawns.reduce((n,a)=>n+a.count,0)-excluded)report.totalMismatches++
}
check(report.stages>0&&report.charges>0,"empty corpus")
console.log(report)
if(report.errors)process.exitCode=1
