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
    await select("categories",category)
    await select("quest",id)
    await map(id)
  }
  if(await page.inputValue("#quest")!=="hard_17-04" && !(await page.locator("#quest option:checked").innerText()).includes("H17-4"))throw Error("Default changed")
  await check("STORY","mem_bpipe_1")
  await page.click("#tab-squad")
  await page.waitForSelector("#panel-squad .member")
  if(await page.locator("#quest option").count()!==316)throw Error("Missing memories")
  await select("lang","en")
  await page.waitForFunction(()=>document.querySelector("#quest option:checked")?.textContent.includes("Bagpipe"))
  await check("DESIGN","act42d0_sp05")
  if(await page.locator("#quest option").count()!==17)throw Error("Missing challenges")
  await check("HOLO","level_recalrune_02-04")
  await select("categories","ROGUELIKE")
  await select("area","rogue_4")
  await select("quest","ro4_n_1_1")
  await map("ro4_n_1_1")
  const modes=await page.locator("#difficulty option").allTextContents()
  if(modes[0]!=="Normal" || !modes.includes("R1"))throw Error("Missing replacement "+modes)
  await select("difficulty","map_level_rogue4_1-1_r1")
  await map("map_level_rogue4_1-1_r1")
  await select("categories","MAIN")
  await select("area","main_9")
  await select("quest","main_09-01")
  await select("difficulty","easy_09-01")
  await map("easy_09-01")
  if(await page.locator("#tab-timeline").count())throw Error("Map-only timeline")
  await select("difficulty","main_09-01")
  await page.waitForSelector("#launch")
  await page.keyboard.press("Control+k")
  await page.fill("#search","SW-EV-1")
  await page.press("#search","Enter")
  await page.getByText("Level file unavailable locally",{exact:false}).waitFor()
  if(await page.locator("#launch").count())throw Error("Record-only launch")
  return modes
}
