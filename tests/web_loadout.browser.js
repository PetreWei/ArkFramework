// Run against the isolated English preview with Bagpipe in the first slot.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(6000)
  const el=s=>page.locator(s)
  await el("#teamTab").click()
  await el("#edit-id").selectOption("char_222_bpipe")
  await page.setViewportSize({width:1280,height:720})
  await el("#training .skillBadge img").waitFor()
  await el("#training .moduleBadge").waitFor()
  await page.screenshot({path:"build/loadout720.png"})
  const bounds=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    return [rect(".lineup").width-rect(".library").width,rect("#edit-module").bottom-rect(".lineup").bottom]
  })
  if(bounds[1]>0)throw Error("Module below fold "+bounds[1])
  if(Math.abs(bounds[0])>1)throw Error("Unequal panels")
  if(!/High-Impact Assault/.test(await el("#edit-skill").innerText()) || !/Piledriver/.test(await el("#edit-module").innerText()))throw Error("Missing equipment names")
  if(await el(".filled .classBadge").count()!==await el(".slot.filled").count())throw Error("Missing class")
  const original=await el("#edit-module").inputValue()
  await el("#edit-module").selectOption("")
  if(await el(".slot.editing .moduleBadge").count())throw Error("Stale module")
  await el("#edit-module").selectOption(original)
  await el(".slot.editing .moduleBadge").waitFor()
  await el(".trainingToggle").click()
  await el("#edit-id").selectOption({index:1})
  await el(".trainingToggle").click()
  if(await el("#edit-id").inputValue()==="char_222_bpipe")throw Error("Header selection")
  await el("#edit-id").selectOption("char_222_bpipe")
  return bounds
}
