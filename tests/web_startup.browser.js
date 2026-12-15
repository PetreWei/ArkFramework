// Isolated zh_CN preview. Inject HTTP failures without touching persisted data.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(6000)
  const checks = []
  for (const [path, status] of [["catalog", 500], ["catalog", 401], ["draft", 403]]) {
    const pattern = "**/api/v1/" + path
    const fail = route => route.fulfill({status})
    await page.route(pattern, fail)
    try {
      await page.reload()
      if (status === 500) {
        await page.getByText(/无法加载练度资料/).waitFor()
        await page.locator("#stageTab").click()
        await page.locator("#grid").waitFor()
      } else {
        await page.locator("#status").filter({hasText:"会话已过期"}).waitFor()
        if (await page.locator(".draft-warning").count()) throw Error("Misleading storage warning")
      }
      checks.push([path,status])
    } finally {
      await page.unroute(pattern, fail)
      await page.reload()
      await page.locator("#status").filter({hasText:"本地在线"}).waitFor()
    }
  }
  return checks
}
