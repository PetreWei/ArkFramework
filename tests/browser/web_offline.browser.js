// Run against a fresh public preview with a generated zh_CN catalog.
async page => {
  if (new URL(page.url()).hostname !== "127.0.0.1") throw Error("Expected local preview")
  page.setDefaultTimeout(4000)
  const el = selector => page.locator(selector)
  await el("#selectSquad").click()
  await el("#query").fill("风笛")
  const card = el('[data-id="char_222_bpipe"].card')
  if (await card.locator(".changeMember").innerText() === "+") await card.locator(".changeMember").click()
  if (await el("#launch, #squadSlot, #liveTab, #historyTab").count()) throw Error("Native controls")
  await page.keyboard.press("Escape")
  const build = {elite:"2", level:"90", skill:"2", skillLevel:"10", module:"uniequip_002_bpipe", moduleLevel:"3"}
  for (const [key, value] of Object.entries(build)) await el("#edit-" + key).selectOption(value)
  await page.reload()
  await el("#edit-module").waitFor()
  for (const [key, value] of Object.entries(build)) {
    if (await el("#edit-" + key).inputValue() !== value) throw Error("Lost setting: " + key)
  }
  return build
}
