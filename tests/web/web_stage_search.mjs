import assert from "node:assert/strict"
import { searchStages, capability, operationKey, fixedSquad } from "../../ui/src/operation/stage/stageCatalog.ts"

const stage = (id,code,name,more={}) => ({
  id, code, name, category:"MAIN", zone:"a", difficulty:"普通",
  path:"主题曲 / 序章 黑暗时代·上", preset:false, ...more,
})
const catalog = [
  stage("hard","0-1","坍塌",{difficulty:"突袭"}),
  stage("ten","0-10","十"),
  stage("two","0-2","二",{preset:true}),
  stage("dm","DM-1","埋藏",{category:"INTERMEZZI",zone:"dm",path:"插曲 / 生于黑夜"}),
  stage("normal","0-1","坍塌"),
]
const find = (keywords,rows=catalog) => searchStages(rows,keywords).map(s=>s.id)
assert.deepEqual(find("0-1"),["normal","hard","ten"])
assert.deepEqual(find("插曲/生于黑夜／dm-1 埋藏"),["dm"])
assert.deepEqual(find("DM-1",catalog.filter(s=>s.category==="MAIN")),[])
assert.deepEqual(find("",catalog.filter(fixedSquad)),["two"])
assert.deepEqual(find("",catalog.filter(s=>s.category==="MAIN")),["normal","hard","two","ten"])
assert.equal(catalog[0].id,"hard")
const custom=catalog[4]
assert.equal(capability(custom),"custom")
assert.equal(capability(catalog[2]),"unsupported")
const preset={...catalog[2],presetRoster:[]}
const online={presetFormations:true,trainingGrounds:["normal"]}
assert.equal(capability(preset,online),"preset")
assert.equal(capability({...preset,category:"DUEL"},online),"unsupported")
assert.equal(capability({...preset,preview:"record"},online),"unsupported")
assert.equal(capability({...preset,preview:"map"},online),"preview")
assert.equal(capability({...custom,kind:"asset"},online),"preview")
assert.equal(capability({...custom,trainingCamp:true}),"preview")
assert.equal(capability({...custom,trainingCamp:true},online),"preset")
assert.notEqual(operationKey(custom),operationKey({...custom,id:"another"}))
assert.equal(operationKey(custom),operationKey({...custom,id:"variant",name:"translated",familyKey:"normal"}))
