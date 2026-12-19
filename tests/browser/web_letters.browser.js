// Requires an isolated, empty workspace with the squad provider installed.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1" ||
      await page.locator("#slots .filled,.deleteSlot:enabled").count())throw Error("Empty fixture required")
  await page.click("#selectSquad")
  await page.locator("#cards .card").first().locator(".changeMember").click()
  await page.waitForFunction(()=>document.querySelector(".deleteSlot:enabled"))
  for(const letter of "BCDEFGHIJKLMNOPQRSTUVWXYZ"){
    await page.click("#manageSlot")
    await page.click("#newSlot")
    await page.waitForFunction(l=>document.querySelector("#manageSlot span").textContent===l,letter)
  }
  await page.click("#manageSlot")
  if(!await page.isDisabled("#newSlot"))throw Error("Allowed slot 27")
  page.once("dialog",d=>d.accept())
  await page.locator(".deleteSlot").nth(2).click()
  await page.click("#newSlot")
  await page.waitForFunction(()=>document.querySelector("#manageSlot span").textContent==="C")
  if(!await page.isDisabled("#newSlot"))throw Error("Cap lost on reuse")
  return "A through Z, cap and C reuse passed"
}
