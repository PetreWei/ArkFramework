// Isolated provider with full catalog, portraits, skills and a saved squad.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(9000)
  const el=s=>page.locator(s)
  await el("#stageTab").click()
  await el("#quest").waitFor()
  await el("#lang").selectOption("en")
  await page.waitForFunction(()=>document.documentElement.lang==="en")
  await page.keyboard.press("Control+k")
  await el("#search").fill("camp_r_11")
  await el("#search").press("Enter")
  await page.waitForFunction(()=>document.querySelector(".pick")?.innerText.includes("Lingering Shangshu Trails"))
  if(await el(".pick b").innerText()!=="Yan"||await el("#area option:checked").innerText()!=="Yan")throw Error("Annihilation label")
  for(const header of [".foldTeam","#showEnemies",".fold.time"]){
    await el(header).click()
    if(await el(header).getAttribute("aria-expanded")!=="false")throw Error("Fold "+header)
    await el(header).click()
  }
  const results=[]
  for(const tab of ["stage","team"]){
    await el("#"+tab+"Tab").click()
    await el(".skillBadge img").first().waitFor()
    await page.waitForFunction(()=>[...document.querySelectorAll(".skillBadge img,.spawnIcon img,#cards .photo>img")].every(i=>i.naturalWidth))
    for(const [width,height] of [[1280,720],[1440,900],[1920,1080]]){
      await page.setViewportSize({width,height})
      const box=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight,...[...document.querySelectorAll("#cards,#events,#enemies .table")].map(e=>[e.clientHeight,e.scrollHeight])])
      if(box[0]>width||box[1]>height+2)throw Error(JSON.stringify({tab,width,height,box}))
      if(tab==="team" && await el("#cards .card").evaluateAll(cards=>cards.some(card=>card.scrollHeight>card.clientHeight+1)))throw Error("Clipped operator name")
      results.push([tab,width,box])
      if(width===1440)await page.screenshot({path:"build/"+tab+"89.png"})
    }
  }
  const skill=el("#slots .slot .skillBadge img").first()
  const original=await skill.getAttribute("src")
  await el("#slots .filled").first().click()
  const before=await el("#edit-skill").inputValue()
  await el("#edit-skill").selectOption(before==="1"?"2":"1")
  await page.waitForFunction(old=>{
    const icon=document.querySelector("#slots .slot .skillBadge img")
    return icon?.naturalWidth>0 && icon.src!==old
  },original)
  await el("#edit-skill").selectOption(before)
  return results
}