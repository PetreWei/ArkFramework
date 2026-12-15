// Run only on an isolated preview with the companion catalog.
async page=>{
  let payload
  const status={connected:true,instance:"test",ready:true,training:[],presetFormations:true}
  await page.route("**/api/v1/battle",route=>{
    if(route.request().method()==="POST")payload=route.request().postDataJSON()
    return route.fulfill({json:status})
  })
  await page.reload()
  await page.locator("#quest").waitFor()
  const data=await page.evaluate(async()=>{
    const response=await fetch("/api/v1/catalog",{headers:{Authorization:"Bearer "+sessionStorage.session}})
    const {filters}=await response.json()
    return Object.entries(filters).filter(([,row])=>row.presetRoster).map(([id])=>id)
  })
  if(!data.includes("tr_25")||!data.includes("lt_tr_03")||data.includes("act1halfidle_tr01"))throw Error("Tutorial classification")
  for(const key of ["main_01-02","main_08-15","main_15-01","act11d0_s01#f#","act1enemyduel_01a"])
    if(!data.includes(key))throw Error("Missing preset "+key)
  if(data.includes("act11d0_s01"))throw Error("Normal TW-S-1 should be editable")
  await page.selectOption("#area","main_0")
  await page.selectOption("#quest","tr_01")
  await page.waitForSelector("#launch:enabled")
  await page.click("#tab-squad")
  if(await page.locator("#panel-squad .member").count()!==3)throw Error("TR-1 roster")
  await page.click("#launch")
  await page.waitForSelector("#liveTab[aria-current=page]")
  await page.click("#stageTab")
  await page.waitForSelector("#launch:enabled")
  if(payload?.stage!=="tr_01"||payload.members.length||payload.training.length)throw Error("Wrong formation")
  await page.selectOption("#quest","main_00-01")
  await page.waitForSelector("#panel-squad .add")
  await page.waitForSelector("#launch:disabled")
  await page.selectOption("#area","main_8")
  await page.selectOption("#quest","main_08-15")
  await page.waitForSelector("#panel-squad .scripted")
  await page.waitForSelector("#launch:enabled")
  await page.selectOption("#area","main_1")
  await page.selectOption("#quest","main_01-02")
  await page.waitForSelector("#launch:enabled")
  if(await page.locator("#panel-squad .member").count()!==8)throw Error("1-2 roster")
  await page.selectOption("#categories","DUEL")
  await page.waitForFunction(()=>document.querySelector("#quest")?.value.includes("enemyduel_"))
  await page.waitForSelector("#launch:disabled")
  await page.waitForSelector("#panel-squad .scripted")
  await page.selectOption("#lang","en")
  await page.getByText("Local battles cannot start Showdown Channel",{exact:false}).waitFor()
  const variants = {
    act1enemyduel:[33,55], act2enemyduel:[38,53], act3enemyduel:[52,54]
  }
  await page.click("#tab-timeline")
  for(const [area,counts] of Object.entries(variants)){
    await page.selectOption("#area",area)
    const ids=await page.locator("#quest option").evaluateAll(options=>options.map(o=>o.value))
    if(ids.length!==(area==="act1enemyduel"?4:2))throw Error("Merged maps "+area+" "+ids)
    for(const id of ids){
      await page.selectOption("#quest",id)
      await page.waitForSelector("#launch:disabled")
      if(id.includes("_02")){
        await page.locator("#panel-timeline").getByText("Multiplayer only").waitFor()
        continue
      }
      await page.waitForFunction(n=>document.querySelectorAll(".rounds button").length===10 &&
        document.querySelectorAll(".side:first-child .candidate").length===n,counts[id.endsWith("a")?0:1])
      for(let round=1;round<=10;round++){
        await page.locator(".rounds button").nth(round-1).click()
        if(await page.locator(".side:has(.candidate)").count()!==2)throw Error("Empty pool "+id+" "+round)
      }
      if(id==="act3enemyduel_01a"){
        await page.locator(".rounds button").nth(5).click()
        const sizes=await page.locator(".sides .side").evaluateAll(rows=>rows.map(r=>r.querySelectorAll(".candidate").length))
        if(sizes.join()!=="9,47")throw Error("Round 6 pools "+sizes)
      }
    }
  }
  return data.length
}
