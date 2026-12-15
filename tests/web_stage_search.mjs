import assert from "node:assert/strict"
import { searchStages } from "../src/web/ui/stages.ts"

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
const view = {catalog, starred:new Set(["dm"]), recent:["two","dm","normal"], english:false}
const find = (keywords,filters={}) => searchStages(view,{keywords,...filters}).map(s=>s.id)
assert.deepEqual(find("0-1"),["normal","hard","ten"])
assert.deepEqual(find("插曲/生于黑夜／dm-1 埋藏"),["dm"])
assert.deepEqual(find("DM-1",{category:"MAIN"}),[])
assert.deepEqual(find("",{zone:"a",variant:"突袭"}),["hard"])
assert.deepEqual(find("",{restriction:"preset"}),["two"])
assert.deepEqual(find("",{scope:"star"}),["dm"])
assert.deepEqual(find("",{scope:"recent"}),view.recent)
assert.deepEqual(find("",{category:"MAIN"}),["normal","hard","two","ten"])
assert.equal(catalog[0].id,"hard")
