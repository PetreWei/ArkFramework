// Run on an isolated preview after web_analysis.browser.js with a nonempty squad.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(6000)
  let attempts = 0
  const path = "**/api/v1/battle"
  const mock = route => {
    if (route.request().method() === "POST") {
      attempts++
      return route.fulfill({json:{error:"unconfirmed"}})
    }
    return route.fulfill({json:{connected:true, ready:true, instance:"fixture", training:[]}})
  }
  await page.route(path, mock)
  try {
    await page.locator("#stageTab").click()
    await page.locator("#launch").click()
    const unlock = page.getByRole("button",{name:"已核对，解除锁定"})
    await unlock.waitFor()
    await page.reload()
    await unlock.waitFor()
    if (await page.locator("#launch").isEnabled()) throw Error("Unlocked on reconnect")
    await unlock.click()
    await page.locator("#launch:enabled").waitFor()
    if (attempts !== 1) throw Error("Command replayed")
    return {attempts, reviewed:true}
  } finally {
    await page.unroute(path,mock)
  }
}
