// Run only in a fresh isolated test workspace with the English catalog.
async page=>{
  const el=s=>page.locator(s)
  if(new URL(page.url()).hostname!=="127.0.0.1" || await el("#slots .filled").count() ||
     await el(".deleteSlot:enabled").count())throw Error("Requires an empty fixture")
  const errors=[]
  page.on("pageerror",e=>errors.push(e.message))
  const check=(ok,msg)=>{if(!ok)throw Error(msg)}
  await el("#selectSquad").click()
  await el("#cards .card").first().waitFor()
  const filled=el("#slots .filled")
  const slots=el("#slots .slot")
  check(await slots.count()===12,"Initial formation")
  for(let i=0;i<50 && await filled.count()<32;i++){
    await el("#cards .card").nth(i).locator(".changeMember").click()
    const count=await filled.count()
    if(count===12)check(await slots.count()===13,"Extra slot")
    if(count===13)check(await slots.count()===14,"Expandable formation")
  }
  check(await filled.count()===32,"Full extended formation")
  await el("#cards .card").nth(40).locator(".changeMember").click()
  check(await filled.count()===32,"Upper bound")
  await page.waitForFunction(()=>!document.querySelector("#newSlot").disabled)
  const names=()=>filled.evaluateAll(xs=>xs.map(x=>x.title))
  const before=await names()
  await el("#manageSlot").click()
  await el("#newSlot").click()
  await page.waitForFunction(()=>document.querySelector("#manageSlot").value==="1")
  await page.keyboard.press("Escape")
  await el("#squadSlot").click()
  await el('#squadChoices [data-slot="0"]').click()
  await page.waitForFunction(()=>document.querySelectorAll("#slots .filled").length===32)
  check(JSON.stringify(await names())===JSON.stringify(before),"Formation round trip")
  check(!errors.length,errors.join(", "))
  return "12, 13, 32, overflow and squad switching passed"
}
