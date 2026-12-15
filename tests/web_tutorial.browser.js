// Run only on an isolated preview with the companion catalog.
async page=>{
  let payload
  const status={connected:true,instance:"test",ready:true,training:[],tutorialFormations:true}
  await page.route("**/api/v1/battle",route=>{
    if(route.request().method()==="POST")payload=route.request().postDataJSON()
    return route.fulfill({json:status})
  })
  await page.reload()
  await page.locator("#quest").waitFor()
  const data=await page.evaluate(async()=>{
    const response=await fetch("/api/v1/catalog",{headers:{Authorization:"Bearer "+sessionStorage.session}})
    const {filters}=await response.json()
    return Object.entries(filters).filter(([,row])=>row.tutorialRoster).map(([id])=>id)
  })
  if(!data.includes("tr_25")||!data.includes("lt_tr_03")||data.includes("act1halfidle_tr01"))throw Error("Tutorial classification")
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
  return data.length
}
