// Isolated preview with empty squads.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(6000)
  const slot = page.locator("#squadSlot")
  const write=()=>page.waitForResponse(r => r.url().endsWith("/squads") && r.request().method() === "POST")
  const choose=async i=>{
    await slot.click()
    await page.locator('#squadChoices [data-slot="'+i+'"]').click()
    await page.waitForFunction(i=>document.querySelector("#squadSlot").value===String(i),i)
  }
  await page.click("#selectSquad")
  await page.click("#manageSlot")
  await page.locator(".renameSlot").first().click()
  await page.locator("#squadName").fill("Alpha")
  await Promise.all([write(),page.locator("#squadName").press("Enter")])
  await Promise.all([write(),page.locator("#newSlot").click()])
  const level = page.locator("#edit-level")
  await page.locator("#query").fill("char_222_bpipe")
  const [added]=await Promise.all([write(),page.locator('[data-id="char_222_bpipe"]').locator(".changeMember").click()])
  await page.keyboard.press("Escape")
  await Promise.all([write(),page.locator("#edit-trust").selectOption("37")])
  const [saved]=await Promise.all([write(),level.selectOption("89")])
  if(!added.ok() || !saved.ok())throw Error("Autosave failed")
  await page.reload()
  if(await slot.getAttribute("value")!=="1")throw Error("Wrong slot on reload")
  await choose(0)
  await level.waitFor({state:"hidden"})
  await choose(1)
  if(await page.locator("#edit-trust").inputValue()!=="37")throw Error("Lost trust")
  if(await level.inputValue()!=="89")throw Error("Training lost")
  const unavailable = route => route.fulfill({status:500})
  await page.route("**/api/v1/squads", unavailable)
  await Promise.all([write(),level.selectOption("88")])
  await slot.locator("[role=status]").waitFor()
  await slot.click()
  await page.evaluate(()=>{
    window.prompts=0
    window.confirm=()=>++window.prompts===2
  })
  await page.locator('#squadChoices [data-slot="0"]').click()
  if(await page.evaluate(()=>window.prompts)!==1 || await level.inputValue()!=="88")throw Error("Cancel discarded edits")
  await page.locator('#squadChoices [data-slot="0"]').click()
  await level.waitFor({state:"hidden"})
  if(await page.evaluate(()=>window.prompts)!==2)throw Error("Missing confirmation")
  await choose(1)
  try {
    await page.reload()
    await page.getByText(/无法读取 workspace.db/).waitFor()
    if (await level.inputValue() !== "89" || await slot.count()) throw Error("Storage failure isolation")
    return {autosave:true, reloaded:true, trainingAvailable:true}
  } finally {
    await page.unroute("**/api/v1/squads", unavailable)
    await page.reload()
  }
}
