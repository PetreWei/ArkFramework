// Isolated catalog preview with local portraits. Hold the first page during fast paging.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(6000)
  await page.locator("#stageTab").click()
  await page.reload()
  await page.locator("#grid").waitFor()
  const paths = []
  let resume
  const hold = new Promise(resolve => { resume = resolve })
  const pattern = "**/api/v1/avatars/char_*"
  const delay = async route => {
    paths.push(new URL(route.request().url()).pathname.split("/").pop())
    await hold
    await route.continue()
  }
  await page.route(pattern, delay)
  try {
    await page.locator("#selectSquad").click()
    const cards = page.locator("#cards .card")
    await cards.first().waitFor()
    await page.locator("#next").click()
    const skipped = await cards.evaluateAll(nodes => nodes.map(n => n.dataset.id))
    await page.locator("#next").click()
    const blocked = paths.length
    if (blocked > 2) throw Error("Portrait queue overflow: " + blocked)
    resume()
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll("#cards .card .photo > img")]
      return images.length === 50 && images.every(img => img.complete && img.naturalWidth > 0)
    }, null, {timeout:15000})
    if (paths.some(id => skipped.includes(id))) throw Error("Fetched a discarded page")
    const count = paths.length
    await page.locator("#query").fill("风笛")
    await page.locator("#cards .card[data-id=char_222_bpipe]").waitFor()
    await page.locator("#query").clear()
    await page.locator("#next").click()
    await page.locator("#next").click()
    await page.waitForFunction(() => [...document.querySelectorAll("#cards .card .photo > img")].filter(i => i.naturalWidth).length === 50)
    if (paths.slice(count).some(id => paths.slice(0,count).includes(id) && !paths.slice(0,blocked).includes(id)))
      throw Error("Unnecessary portrait reload")
    return {blocked, throughPageThree:count, skipped:skipped.length}
  } finally {
    resume()
    await page.unroute(pattern, delay)
  }
}
