// Isolated preview with CN game metadata.
async page=>{
  await page.locator("#stageTab").click()
  const cats={selectOption:key=>page.click('[data-category="'+key+'"]')}
  await page.click("#selectStage")
  const options=id=>page.locator(id==="#categories"?"[data-category]":id==="#area"?"[data-zone]":"[data-stage]")
    .evaluateAll(nodes=>nodes.map(n=>n.dataset.category||n.dataset.zone||n.dataset.stage))
  const expected="MAIN INTERMEZZI SIDE DAILY CAMPAIGN CLIMB_TOWER ROGUELIKE SANDBOX HOLO CRISIS VECTOR BOSS_RUSH COOP DUEL AUTOCHESS STORY TRAINING MUSEUM MULTI LOCK DESIGN HALFIDLE FOOTBALL EXHIBITION PHOTO"
  if((await options("#categories")).join(" ")!==expected)throw Error("Category order")
  const active=async id=>page.waitForFunction(value=>document.querySelector("#quest")?.value===value,id)
  await active("hard_17-04")
  if(await page.locator("#quest option:checked").innerText()!=="H17-4 急变预案-4")throw Error("Default label")
  for(const id of ["categories","areas"]){
    const labels=await page.locator("#"+id+" button").allTextContents()
    if(labels.slice(1).some(label=>!/[（(]\d+[）)]$/.test(label)))throw Error("Missing counts")
  }
  await page.click('[data-zone="main_1"]')
  await page.click('[data-stage="main_01-12"]')
  await active("main_01-12")
  await page.selectOption("#quest","main_01-01")
  await active("main_01-01")
  await page.reload()
  await active("main_01-01")
  await page.click("#selectStage")
  const counts=async()=>page.locator("#categories button").evaluateAll(nodes=>nodes.slice(1).map(n=>n.textContent.match(/\(\d+\)$/)?.[0]).join())
  const baseline=await counts()
  const preview={}
  for(const key of ["MAIN","SIDE","INTERMEZZI","CLIMB_TOWER","BOSS_RUSH","CAMPAIGN","VECTOR"]){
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
  await page.click('[data-zone="act1bossrush"]')
  const modes=await page.locator('[data-stage^="act1bossrush_"][data-stage$="04"] small').allTextContents()
  if(new Set(modes).size!==4)throw Error("Missing difficulties "+modes)
  await page.click('[data-stage="act1bossrush_04"]')
  await active("act1bossrush_04")
  for(const locale of ["en","ja","ko","zh-TW","zh-CN"]){
    await page.selectOption("#lang",locale)
    await page.waitForFunction(value=>document.documentElement.lang===value,locale)
    await active("act1bossrush_04")
    await page.click("#selectStage")
    if((await options("#categories")).join(" ")!==expected || await counts()!==baseline)throw Error("Locale order or counts")
    await page.keyboard.press("Escape")
  }
  return "Operation selection passed"
}
