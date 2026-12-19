// Run against a fresh CN workspace with the supplemental preview pack installed.
async page=>{
  page.setDefaultTimeout(7000)
  const select=(field,id)=>page.selectOption("#"+field,id)
  const map=async id=>{
    await page.waitForFunction(id=>document.querySelector("#quest")?.value===id &&
      document.querySelector(".tile") && !document.querySelector("#launch") &&
      document.querySelector(".previewLabel"),id)
  }
  const check=async(category,id)=>{
    await page.keyboard.press("Control+k")
    await page.click('[data-category="'+category+'"]')
    await page.fill("#search",id)
    await page.click('[data-stage="'+id+'"]')
    await map(id)
  }
  if(await page.inputValue("#quest")!=="hard_17-04" && !(await page.locator("#quest option:checked").innerText()).includes("H17-4"))throw Error("Default changed")
  await check("ARCHIVES","mem_bpipe_1")
  await page.waitForSelector("#panel-squad .member")
  if(!await page.isVisible('[data-zone="memory_PIONEER"][aria-current=true]'))throw Error("Wrong archive class")
  await select("lang","en")
  await page.waitForFunction(()=>document.querySelector("#quest option:checked")?.textContent.includes("Bagpipe"))
  await check("OTHER","act42d0_sp05")
  if(await page.locator("#quest option").count()!==17)throw Error("Missing challenges")
  await check("HOLO","level_recalrune_02-04")
  await check("ROGUELIKE","ro4_n_1_1")
  await page.keyboard.press("Control+k")
  await page.fill("#search","map_level_rogue4_1-1_r1")
  const modes=await page.locator("#matches [data-stage] small:first-of-type").allTextContents()
  if(!modes.includes("R1"))throw Error("Missing replacement "+modes)
  await page.click('[data-stage="map_level_rogue4_1-1_r1"]')
  await map("map_level_rogue4_1-1_r1")
  await check("MAIN","easy_09-01")
  if(await page.locator("#timeline").count())throw Error("Map-only timeline")
  await page.keyboard.press("Control+k")
  await page.fill("#search","main_09-01")
  await page.click('[data-stage="main_09-01"]')
  await page.waitForSelector("#launch")
  await page.keyboard.press("Control+k")
  await page.fill("#search","SW-EV-1")
  await page.press("#search","Enter")
  await page.getByText("Level file unavailable locally",{exact:false}).first().waitFor()
  if(await page.locator("#launch").count())throw Error("Record-only launch")
  return modes
}
