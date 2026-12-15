// After web_analysis.browser.js in an isolated Chinese preview.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(5000)
  const writes = []
  const capture = req => {
    if (req.method() === "POST" && req.url().endsWith("/draft")) writes.push(req.postDataJSON())
  }
  page.on("request", capture)
  await page.locator("#teamTab").click()
  await page.locator("#edit-level").waitFor()
  const popup = page.waitForEvent("popup")
  await page.evaluate(() => window.open("/", "_blank") && true)
  const stale = await popup
  stale.setDefaultTimeout(5000)
  stale.on("request", capture)
  try {
    await stale.locator("#edit-level").waitFor()
    await page.locator("#stageTab").click()
    await page.locator("#toggleResults").waitFor()
    await page.keyboard.press("Control+k")
    await page.locator("#search").fill("0-1")
    const star = tab => tab.getByRole("button",{name:/^收藏 0-1 /}).first()
    await star(page).waitFor()
    if (await stale.locator("#edit-level").inputValue() !== "90") throw Error("training")
    await stale.reload()
    await stale.locator("#edit-level").waitFor()
    if (await stale.locator("#edit-module").inputValue() !== "uniequip_002_bpipe") throw Error("module")
    await stale.locator("#stageTab").click()
    await stale.locator("#toggleResults").waitFor()
    await stale.keyboard.press("Control+k")
    await stale.locator("#search").fill("0-1")
    if (writes.length) throw Error("Navigation wrote the shared draft")
    const toggle = async (tab, status) => {
      const saved = tab.waitForResponse(r => r.url().endsWith("/draft") && r.status() === status)
      await star(tab).click()
      await saved
    }
    await toggle(page, 204)
    await toggle(stale, 412)
    await stale.locator(".draft-warning").waitFor()
    if (writes.length !== 2 || writes.some(body => "mode" in body || "panel" in body))
      throw Error("Unexpected draft payload")
    return {navigationWrites:0, edits:writes.length, warning:await stale.locator(".draft-warning").innerText()}
  } finally {
    page.off("request",capture)
    await stale.close()
  }
}
