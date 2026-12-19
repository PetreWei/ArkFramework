// Run against an empty isolated English workspace with preset and preview packs.
async page=>{
  const el=s=>page.locator(s)
  if(new URL(page.url()).hostname!=="127.0.0.1" || await el("#slots .filled").count())throw Error("Empty fixture required")
  const audit=await page.evaluate(async()=>{
    const read=async path=>(await fetch("/api/v1/"+path,{headers:{Authorization:"Bearer "+sessionStorage.session}})).json()
    const [builds,{filters},previews]=await Promise.all(["presets","catalog","previews"].map(read))
    const rows=[...Object.entries(filters),...previews.map(p=>[p.id,p])]
      .filter(([,row])=>row.presetRoster?.length)
    const missing=rows.filter(([id,row])=>JSON.stringify(row.presetRoster)!==JSON.stringify(builds[id]?.map(m=>m.id))).map(([id])=>id)
    return {count:rows.length,missing}
  })
  console.log(audit)
  const pick=async id=>{
    await page.keyboard.press("Control+k")
    await page.fill("#search",id)
    await page.click('[data-stage="'+id+'"]')
    await page.waitForFunction(id=>document.querySelector("#quest")?.value===id,id)
  }
  await page.click("#selectSquad")
  await page.fill("#query","char_123_fang")
  await Promise.all([page.waitForResponse(r=>r.url().endsWith("/squads") && r.request().method()==="POST"),el('[data-id="char_123_fang"]').locator(".changeMember").click()])
  await page.keyboard.press("Escape")
  const custom=await el("#edit-level").inputValue()
  const writes=[]
  page.on("request",r=>{if(r.method()==="POST" && /\/(squads|battle)$/.test(r.url()))writes.push(r.url())})
  await pick("main_01-02")
  const members=el("#slots .member")
  if(await members.count()!==8 || await el("#inspect-level").innerText()!=="10" || await el(".stat").count()!==8)throw Error("Missing fixed training")
  if(await el("#training select:not(#inspect-id),#slots [draggable=true],#selectSquad,#sortTeam,#squadSlot").count())throw Error("Editable preset")
  await members.nth(2).dblclick()
  if(await el("#inspect-id").inputValue()!=="2" || await members.count()!==8)throw Error("Double click changed formation")
  await el("#inspect-id").selectOption("4")
  await members.nth(4).and(el(".editing")).waitFor()
  await pick("tr_21")
  await members.nth(1).click()
  if(!await el("#inspect-skill").innerText().then(s=>s.startsWith("S2")) || await el("#inspect-moduleLevel").innerText()!=="1")throw Error("Module or skill")
  const aligned=await page.evaluate(()=>{
    const row=s=>document.querySelector(s).getBoundingClientRect()
    return row("#slots").right<=row("#training").left && row(".stat").x>=row("#training").left
  })
  if(!aligned)throw Error("Displaced training and attributes must stay together beside the formation")
  await page.screenshot({path:"build/preset.png"})
  for(const id of ["main_01-11","main_14-09","ch_1","mem_bpipe_1","tr_01"]){
    await pick(id)
    await members.last().click()
    if(await el("#inspect-id").inputValue()!==String(await members.count()-1))throw Error(id)
    if(id==="main_01-11" && await members.count()!==13)throw Error("Lost cards")
  }
  await pick("main_01-07")
  if(await el("#edit-level").inputValue()!==custom || await el("#edit-id").inputValue()!=="char_123_fang" || writes.length)throw Error("Custom formation changed")
  if(audit.missing.length)throw Error("Preset mismatch")
  return "Read-only preset checks passed"
}
