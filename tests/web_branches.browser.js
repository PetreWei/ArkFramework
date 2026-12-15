// Isolated preview with a full CN catalog, label packs, and branch cache.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(8000)
  const el=s=>page.locator(s)
  await el("#stageTab").click()
  await el("#quest").waitFor()
  await el("#lang").selectOption("en")
  await page.waitForFunction(()=>document.documentElement.lang==="en")
  await el("#selectSquad").click()
  await page.setViewportSize({width:1280,height:720})
  if(await el("#branches").count() || await el(".opFilters").count())throw Error("Unexpected branch control")
  const results={}
  for(const button of await el("#role button").all()){
    await button.click()
    const role=await button.getAttribute("aria-label")
    await el("#branches button").first().waitFor()
    await page.waitForFunction(()=>[...document.querySelectorAll("#branches img")].every(img=>img.hidden || img.naturalWidth))
    const choices=el("#branches button")
    results[role]=[await choices.count(),await el("#branches img.ready").count()]
    if(await el("#branches [aria-pressed=true]").count())throw Error("Branch leaked across classes")
    if(role==="Sniper"){
      const icon=el("#branches .rifleFallback")
      const button=choices.filter({has:page.locator(".rifleFallback")})
      const native=await button.locator("img").evaluate(img=>img.naturalWidth>0)
      if(await icon.isVisible()===native || !await button.getAttribute("aria-label"))throw Error("Rifle icon fallback")
      await button.click()
      await el('[data-id="char_4240_roland"]').waitFor()
      await button.click()
    }
    if(role==="Vanguard"){
      await el("#stars button").last().click()
      const charger=el('#branches button[aria-label="Charger"]')
      await charger.click()
      await el('[data-id="char_222_bpipe"]').waitFor()
      if(await el("#cards .card").evaluateAll(cards=>cards.some(card=>!card.title.includes("Charger") || card.dataset.rarity!=="6")))throw Error("Combined filters")
      await page.waitForFunction(()=>[...document.querySelectorAll("#cards .photo>img")].every(i=>i.naturalWidth))
      await page.screenshot({path:"build/branch-filter.png"})
      await charger.click()
      if(await el("#branches [aria-pressed=true]").count())throw Error("Toggle failed")
      await el("#stars button").last().click()
    }
    await choices.first().click()
    if(!await el("#cards .card").count())throw Error("Empty branch "+role)
  }
  await el("#role button").last().click()
  if(await el("#branches").count())throw Error("Row still present")
  return results
}
