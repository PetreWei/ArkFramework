// Isolated Chinese preview with a legacy Bagpipe squad in slot 1 and empty slot 2.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(6000)
  await page.locator("#teamTab").click()
  const slot = page.locator("#squadSlot")
  if (!(await page.locator("#squadChoices [data-slot]").first().innerText()).includes("风笛")) throw Error("Legacy import")
  await slot.click()
  await page.locator('[data-slot="1"]').click()
  if (await page.locator("#recall").isEnabled()) throw Error("Requires empty test slot")
  const saved = page.waitForResponse(r => r.url().endsWith("/squads") && r.request().method() === "POST")
  await page.locator("#storeTeam").click()
  if (!(await saved).ok()) throw Error("Save failed")
  await page.reload()
  await slot.click()
  await page.locator('[data-slot="1"]').click()
  await page.locator("#recall").click()
  const level = page.locator("#edit-level")
  if (await level.inputValue() !== "90") throw Error("Reload lost level")
  const unavailable = route => route.fulfill({status:500})
  await page.route("**/api/v1/squads", unavailable)
  try {
    await page.reload()
    await page.getByText(/无法读取 workspace.db/).waitFor()
    if (await level.inputValue() !== "90" || await slot.count()) throw Error("Storage failure isolation")
    return {migrated:true, reloaded:true, trainingAvailable:true}
  } finally {
    await page.unroute("**/api/v1/squads", unavailable)
    await page.reload()
  }
}
