// Run with an empty isolated CN squad. Simulate a catalog before the dedicated module arrived.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(6000)
  const el=s=>page.locator(s)
  const id="char_4152_morphs"
  const route="**/api/v1/catalog"
  await page.route(route,async request=>{
    const response=await request.fetch()
    const json=await response.json()
    json.ops[id].modules=[]
    await request.fulfill({response,json})
  })
  await page.reload()
  await el("#teamTab").click()
  async function add(key){
    await el("#query").fill(key)
    await el('[data-id="'+key+'"]').click()
  }
  await add(id)
  const field=el("#edit-module")
  const label=el("#edit-module option:checked")
  const labels={}
  for(const lang of ["zh-CN","zh-TW","ko","ja","en"]){
    await el("#lang").selectOption(lang)
    await page.waitForFunction(code=>document.documentElement.lang===code,lang)
    await page.waitForFunction(()=>document.querySelector(".originalBadge")?.naturalWidth>0)
    if(!await field.isDisabled() || await field.inputValue()!=="" || await el("#edit-moduleLevel").count())throw Error("Placeholder became equipment")
    labels[lang]=await label.textContent()
  }
  if(labels.en!=="Original · Morpheus's Badge" || labels["zh-CN"]!=="ORIGINAL · 莫菲丝证章")throw Error(JSON.stringify(labels))
  await el("#training").screenshot({path:"build/badge.png"})
  await add("char_009_12fce")
  if(await field.count() || await el(".originalBadge").count())throw Error("Unexpected low-rarity module")
  await page.unroute(route)
  await page.reload()
  await el("#teamTab").click()
  await el("#edit-id").selectOption(id)
  await field.selectOption("uniequip_002_morphs")
  if(await el(".originalBadge").count() || !await el("#edit-moduleLevel").count())throw Error("Dedicated module unavailable")
  return labels
}
