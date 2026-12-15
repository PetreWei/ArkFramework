// Run against an isolated preview with an empty squad.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1") throw Error("Local preview only")
  page.setDefaultTimeout(10000)
  let mock={connected:true,suspended:true,ready:false}
  await page.route("**/api/v1/battle",route=>route.fulfill({json:mock}))
  await page.reload()
  await page.locator("header #connectionNotice").waitFor()
  await page.locator("#lang").selectOption("en")
  await page.locator("#stageTab").click()
  const notice=page.locator("header #connectionNotice")
  const blocked=async text=>{
    await notice.filter({hasText:text}).waitFor()
    if(await page.locator("#battle small").count() || await page.locator("#launch").isEnabled())
      throw Error("Connection warning duplicated or launch enabled")
  }
  await blocked(/^Minimized$/)
  for(const width of [1920,1280,1100,1024,960,710,390,320]){
    await page.setViewportSize({width,height:900})
    const inline=await notice.evaluate(el=>Math.abs(el.getBoundingClientRect().top-
      document.querySelector("#status").getBoundingClientRect().top)<2)
    if(!inline) throw Error("Minimized notice wrapped at "+width)
    const overflow=await page.locator("header").evaluate(h=>h.scrollWidth>innerWidth ||
      [...h.querySelectorAll("button,select,.connection")].some(el=>el.getBoundingClientRect().right>innerWidth))
    if(overflow) throw Error("Header overflow at "+width)
  }
  await page.setViewportSize({width:1440,height:900})
  await page.locator("#selectSquad").click()
  await page.keyboard.press("Escape")
  await notice.waitFor()
  mock={connected:false,suspended:false}
  await page.locator("#stageTab").click()
  await blocked("Connecting to plugin")
  mock={connected:true,instance:"fixture",ready:true,training:[]}
  await notice.waitFor({state:"detached"})
  await page.locator('#battle small[title*="Add an operator"]').waitFor()
  return "Header notices and launch guards passed"
}
