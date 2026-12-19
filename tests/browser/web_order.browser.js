// Isolated preview with CN game metadata.
async page=>{
  await page.locator("#stageTab").click()
  const cats={selectOption:key=>page.click('[data-category="'+key+'"]')}
  await page.click("#selectStage")
  const options=id=>page.locator(id==="#categories"?"[data-category]":id==="#area"?"[data-zone]":"[data-stage]")
    .evaluateAll(nodes=>nodes.map(n=>n.dataset.category||n.dataset.zone||n.dataset.stage))
  const expected="MAIN INTERMEZZI SIDE VIGNETTE DAILY CAMPAIGN CLIMB_TOWER ROGUELIKE SANDBOX HOLO CRISIS VECTOR BOSS_RUSH COOP DUEL AUTOCHESS MUSEUM ARCHIVES APRIL OTHER"
  if((await options("#categories")).join(" ")!==expected)throw Error("Category order")
  const active=async id=>page.waitForFunction(value=>document.querySelector("#quest")?.value===value,id)
  await active("hard_17-04")
  if(await page.locator("#quest option:checked").innerText()!=="H17-4 急变预案-4")throw Error("Default label")
  if(await page.locator('#quest option[value="st_17-04"]').count())throw Error("Story-only 17-21")
  const labels=await page.locator("#categories button").allTextContents()
  if(labels.some(label=>!/[（(]\d+[）)]$/.test(label)))throw Error("Missing mode counts")
  if(await page.locator("#areas small,#reset,#restriction,#variant,#scope").count())throw Error("Legacy filters or counts")
  await cats.selectOption("ARCHIVES")
  await active("ch_7")
  const memory=await options("#area")
  if(memory.join()!=="memory_PIONEER,memory_WARRIOR,memory_TANK,memory_SNIPER,memory_CASTER,memory_MEDIC,memory_SUPPORT,memory_SPECIAL,training_camp")throw Error("Archives "+memory)
  await cats.selectOption("APRIL")
  await active("act7fun_06")
  for(const [i,count] of [1,3,4,2,10,6].entries()){
    await page.click('[data-zone="april_'+(2021+i)+'"]')
    if((await options("#quest")).length!==count)throw Error("April stage count "+(2021+i))
  }
  await page.click('[data-zone="april_2021"]')
  await active("act17d7_01")
  await cats.selectOption("OTHER")
  const other=await options("#area")
  if(other.join()!=="MULTI,LOCK,DESIGN,HALFIDLE,FOOTBALL,EXHIBITION,PHOTO")throw Error("Other "+other)
  await cats.selectOption("MAIN")
  await active("hard_17-04")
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
    const zones=await options("#area")
    await page.click('[data-zone="'+zones[0]+'"]')
    const ids=await options("#quest")
    preview[key]=[zones.slice(0,4),ids.slice(0,3),ids.at(-1)]
  }
  const first={MAIN:"main_00-01",SIDE:"a001_01",INTERMEZZI:"act9d0_01",
    CLIMB_TOWER:"lt_tr_01",BOSS_RUSH:"act1bossrush_01",CAMPAIGN:"camp_01"}
  for(const [category,id] of Object.entries(first))
    if(preview[category][1][0]!==id)throw Error("Wrong first operation in "+category)
  await cats.selectOption("SIDE")
  const areas=await options("#area")
  const collections=["act4d0","act6d5","act7d5","act10d5","act13d0","act15d5",
    ...Array.from({length:15},(_,i)=>"act"+(i+7)+"mini")]
  if(areas.some(id=>collections.includes(id)))throw Error("Vignettes still in Side Stories")
  await cats.selectOption("VIGNETTE")
  const vignettes=await options("#area")
  if(vignettes.join()!==collections.join())throw Error("Vignette order "+vignettes)
  await page.click('[data-zone="act4d0"]')
  if(!(await options("#quest")).includes("act4d0_01"))throw Error("Missing Operational Intelligence")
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
    if(!await page.isVisible("#stageCatalog"))throw Error("Terminal closed on language change")
    if((await options("#categories")).join(" ")!==expected || await counts()!==baseline)throw Error("Locale order or counts")
  }
  return "Operation selection passed"
}
