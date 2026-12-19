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
  await page.waitForFunction(()=>document.querySelector("#quest option:checked")?.textContent.includes("Lingering Shangshu Trails"))
  if(!(await el("#quest option:checked").textContent()).startsWith("Yan "))throw Error("Annihilation label")
  await el("#tab-enemies").click()
  await el("#tab-enemies").press("ArrowRight")
  await el("#panel-timeline").waitFor()
  await el("#tab-timeline").press("Home")
  await el("#panel-enemies").waitFor()
  const checkSelection=async selector=>{
    const colors=await el(selector).evaluateAll(nodes=>nodes.map(node=>{
      const probe=document.createElement("span")
      probe.style.color="var(--rank)"
      node.append(probe)
      const color=getComputedStyle(probe).color
      probe.remove()
      const css=getComputedStyle(node)
      if(css.borderColor!==color || css.outlineColor!==color || css.outlineStyle==="none")throw Error("Missing rarity highlight")
      const idle=node.cloneNode(true)
      idle.classList.remove("on","editing","over")
      idle.setAttribute("aria-pressed","false")
      idle.style.position="absolute"
      idle.style.pointerEvents="none"
      node.after(idle)
      for(const part of ["", ".operatorName", ".photo", ".facePhoto"]){
        const source=part?node.querySelector(part):node
        if(!source)continue
        const normal=getComputedStyle(part?idle.querySelector(part):idle)
        const selected=getComputedStyle(source)
        if(normal.background!==selected.background || (part===".operatorName" && normal.color!==selected.color))
          throw Error("Selection changed card fill or label "+part)
      }
      idle.remove()
      return color
    }))
    if(!colors.length)throw Error("No selected card in "+selector)
    return colors[0]
  }
  const results=[]
  for(const tab of ["stage","team"]){
    await el(tab==="team"?"#selectSquad":"#stageTab").click()
    await el(".skillBadge img").first().waitFor()
    await page.waitForFunction(()=>[...document.querySelectorAll(".skillBadge img,.spawnIcon img,#cards .photo>img")].every(i=>i.naturalWidth))
    for(const [width,height] of [[1280,720],[1440,900],[1920,1080]]){
      await page.setViewportSize({width,height})
      if(tab==="stage"){
        for(const pane of ["enemies","timeline","details","records"]){
          await el("#tab-"+pane).click()
          const panel=el("#panel-"+pane)
          if(await el(".intelPanel [role=tabpanel]:visible").count()!==1)throw Error("Overlapping panels")
          const space=(await el(".intelPanel").boundingBox()).height-(await el(".paneTabs").boundingBox()).height
          if((await panel.boundingBox()).height<space-3)throw Error("Short panel "+pane)
          if(width===1440)await page.screenshot({path:"build/stage-"+pane+".png"})
        }
      }
      const misplaced=await el(".faces .skillBadge,#slots .skillBadge,#cards .skillBadge").evaluateAll(nodes=>nodes.some(node=>{
        const badge=node.getBoundingClientRect()
        const photo=node.parentElement.getBoundingClientRect()
        return Math.abs(photo.right-badge.right)>5 || Math.abs(photo.bottom-badge.bottom)>5
      }))
      if(misplaced)throw Error("Skill badge outside portrait corner")
      const box=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight,...[...document.querySelectorAll("#cards,#events,#enemies .table")].map(e=>[e.clientHeight,e.scrollHeight])])
      if(box[0]>width||box[1]<=height)throw Error(JSON.stringify({tab,width,height,box}))
      if(tab==="team" && await el("#cards .card").evaluateAll(cards=>cards.some(card=>card.scrollHeight>card.clientHeight+1)))throw Error("Clipped operator name")
      if(await el(".teamTitle,.squadHead,#cards .card label,#cards .assigned,#cards em").count())throw Error("Unexpected title or text")
      const valid=await page.evaluate(tab=>{
        const cards=document.querySelectorAll(tab==="team"?"#slots .filled,#cards .card":"#slots .filled")
        return [...cards].every(card=>{
          const icon=card.querySelector(".classBadge")?.getBoundingClientRect()
          const box=card.getBoundingClientRect()
          return icon && Math.abs(icon.x-box.x)<4 && Math.abs(icon.y-box.y)<4
        })
      },tab)
      if(!valid)throw Error("Class badge alignment "+tab+" "+width)
      if(tab==="team"){
        for(const selector of [".teamBar",".library .head"]){
          const centers=await el(selector).evaluate(node=>[...node.children].filter(child=>!child.hasAttribute("popover")).map(child=>{
            const box=child.getBoundingClientRect()
            return box.top+box.height/2
          }))
          if(Math.max(...centers)-Math.min(...centers)>2)throw Error("Toolbar wrapped "+selector+" "+width)
        }
        const row=await el(".chips button").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top))
        if(row.length!==14 || new Set(row).size!==1 || await el(".quickFilters").evaluate(node=>node.scrollWidth>node.clientWidth))throw Error("Filter row")
        if(await el("#squadChoices [data-slot]").evaluateAll(nodes=>nodes.some(n=>/\d+\s*\/12$/.test(n.textContent))))throw Error("Squad size in preset")
      }
      results.push([tab,width,box])
      if(width===1440)await page.screenshot({path:"build/"+tab+"89.png"})
    }
  }
  await page.keyboard.press("Escape")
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
  await el("#selectSquad").click()
  for(const card of await el('#cards .card').all()){
    if(await el("#slots .filled").count()===12)break
    if(await card.locator(".changeMember").innerText()==="+")await card.locator(".changeMember").click()
  }
  if(await el("#cards .card").evaluateAll(nodes=>nodes.some(node=>{
    const photo=node.querySelector(".photo")
    return !photo.clientHeight || getComputedStyle(photo.querySelector("img")).objectFit!=="contain" || /\bR[1-6]\b/.test(node.innerText) || node.querySelector(".operatorName")?.textContent!==node.getAttribute("aria-label")
  })))throw Error("Expected compact operator cards with names only")
  await checkSelection("#cards .card.on")
  const selected=await checkSelection("#slots .editing")
  await page.keyboard.press("Escape")
  await page.waitForFunction(()=>document.querySelectorAll("#slots .filled").length===12 &&
    [...document.querySelectorAll("#slots .filled>img")].every(img=>img.naturalWidth))
  if(await checkSelection("#slots .editing")!==selected)throw Error("Stage selection color changed")
  for(const width of [390,1280,1440,1920]){
    await page.setViewportSize({width,height:width===1920?1080:width===1440?900:720})
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth ||
      [...document.querySelectorAll("#slots .filled")].some(card=>{
        const face=card.querySelector("img")
        return card.querySelector(".caption") || face.clientHeight<=face.clientWidth ||
          card.scrollWidth>card.clientWidth+1 || card.scrollHeight>card.clientHeight+1
      }))
    if(width===1280)await page.screenshot({path:"build/full720.png"})
    if(width>=1280 && await el("#slots").evaluate(node=>node.lastElementChild.getBoundingClientRect().bottom>node.getBoundingClientRect().bottom+1))throw Error("Last row below panel at "+width)
    if(overflow)throw Error("Full squad overflow at "+width)
  }
  await page.screenshot({path:"build/stage-full.png"})
  return results
}