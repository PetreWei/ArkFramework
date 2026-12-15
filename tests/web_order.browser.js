// Isolated preview with CN game metadata.
async page=>{
  await page.locator("#stageTab").click()
  const cats=page.locator("#categories")
  const options=id=>page.locator(id+" option").evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean))
  const expected="MAIN INTERMEZZI SIDE DAILY CAMPAIGN CLIMB_TOWER ROGUELIKE CRISIS STORY BOSS_RUSH SANDBOX OTHER"
  if((await options("#categories")).join(" ")!==expected)throw Error("Category order")
  const preview={}
  for(const key of ["MAIN","SIDE","INTERMEZZI","CLIMB_TOWER","BOSS_RUSH","CAMPAIGN","OTHER"]){
    await cats.selectOption(key)
    const ids=await options("#quest")
    const zones=await options("#area")
    preview[key]=[zones.slice(0,4),ids.slice(0,3),ids.at(-1)]
  }
  const first={MAIN:"main_00-01",SIDE:"a001_01",INTERMEZZI:"act9d0_01",
    CLIMB_TOWER:"lt_tr_01",BOSS_RUSH:"act1bossrush_01",CAMPAIGN:"camp_01"}
  for(const [category,id] of Object.entries(first))
    if(preview[category][1][0]!==id)throw Error("Wrong first operation in "+category)
  await cats.selectOption("SIDE")
  const areas=await options("#area")
  if(!areas[0].includes("Grani")||!areas[1].includes("Heart_Of_Surging_Flame"))throw Error("Rerun order")
  await cats.selectOption("CLIMB_TOWER")
  const towers=(await options("#area")).filter(id=>id.startsWith("tower_n_"))
  if(towers.some((id,i)=>Number(id.slice(8))!==i+1))throw Error("Tower order")
  await cats.selectOption("BOSS_RUSH")
  await page.locator("#quest").selectOption("act1bossrush_04")
  await page.waitForFunction(()=>document.querySelector("#difficulty")?.options.length===4)
  if(new Set(await page.locator("#difficulty option").allTextContents()).size!==4)throw Error("Duplicate difficulties")
  return preview
}
