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
  const first=el("#cards .card").first(),slot=el("#slots .slot").first()
  check(await el(".lineup #clear").count()===1 && !await el("#operators #clear,#cards .skillBadge").count(),"Panel actions")
  for(const panel of [".lineup","#operators"]){
    await el(panel+" sup").hover()
    const help=el(panel+" .helpText")
    await help.waitFor()
    check((await help.innerText()).includes("Double-click"),"Missing double-click hint")
  }
  check((await el("#selectSquad").innerText()).includes("Select"),"Select label changed")
  await el("#role button").nth(1).click()
  await el("#branches button").first().locator("img.ready").waitFor()
  await el("#role button").first().locator("img.ready").waitFor()
  const aligned=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect()
    return ["left","width","height"].every(key=>box("#role button")[key]===box("#branches button")[key]) &&
      box("#role img").width===box("#branches img").width
  })
  check(aligned,"Branch filter alignment")
  await el("#role button").nth(1).click()
  await first.dblclick()
  check(await el("#slots .filled").count()===1,"Double-click did not add an operator")
  await first.dblclick()
  check(await el("#slots .filled").count()===1,"Duplicate operator")
  await slot.click()
  check(await el("#slots .filled").count()===1,"Single click removed an operator")
  await slot.dblclick()
  check(!await el("#slots .filled").count(),"Double-click did not remove the operator")
  await first.dragTo(slot)
  await el("#slots .filled").waitFor()
  check(await el("#slots .filled").count()===1,"Drag failed")
  await slot.hover()
  await slot.locator(".changeMember").click()
  check(!await el("#slots .filled").count(),"Squad minus failed")
  await first.locator(".changeMember").click()
  await slot.dragTo(el("#cards"))
  await el("#slots .filled").waitFor({state:"hidden"})
  await first.locator(".changeMember").click()
  check(await first.locator(".changeMember").innerText()==="−","Missing minus")
  await first.locator(".changeMember").click()
  check(!await el("#slots .filled").count(),"Minus failed")
  for(let i=0;i<12;i++)await el("#cards .card").nth(i).locator(".changeMember").click()
  await page.waitForFunction(()=>document.querySelectorAll("#slots .filled").length===12 && !document.querySelector("#newSlot").disabled)
  const before=await slot.getAttribute("title")
  const second=el("#slots .slot").nth(1)
  await slot.dragTo(second)
  check(await second.getAttribute("title")===before,"Squad drag reorder")
  check(!await el("#cards .skillBadge").count(),"Operator library showed skill icons")
  const checkHeaders=()=>page.evaluate(()=>{
    const headers=[...document.querySelectorAll(".operationBar:not(.intelPanel .operationBar)")].filter(bar=>bar.clientWidth)
    const expanded=document.querySelector(".operation").dataset.drawer
    if(headers.length!==(expanded?4:2))throw Error("Missing panel header")
    for(const bar of headers){
      if(bar.scrollWidth>bar.clientWidth+1)throw Error("Overflowing header "+bar.innerText)
      const title=bar.querySelector("h2")
      const style=getComputedStyle(title)
      const box=title.getBoundingClientRect(),panel=bar.getBoundingClientRect()
      const offset=(box.left+box.right-panel.left-panel.right)/2
      if(style.fontSize!=="16px" || style.fontWeight!=="700" || getComputedStyle(title,"::before").content!=="none" ||
        Math.abs(offset)>1)throw Error(title.innerText+" heading offset "+offset+" at "+innerWidth)
    }
  })
  const layout=async selectors=>{
    for(const width of [375,768,1280,1920]){
      await page.setViewportSize({width,height:768})
      await checkHeaders()
      if(selectors.includes("#operators")){
        await el("#cards").evaluate(async grid=>{
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
          await frame()
          await frame()
          for(const top of [0,205,grid.scrollHeight]){
            grid.scrollTop=top
            await frame()
            const bounds=grid.getBoundingClientRect()
            for(const card of grid.querySelectorAll(".card")){
              const rect=card.getBoundingClientRect()
              if(rect.bottom<=bounds.top+1 || rect.top>=bounds.bottom-1)continue
              if(rect.top<bounds.top-1 || rect.bottom>bounds.bottom+1 || card.scrollHeight>card.clientHeight+1)
                throw Error("Partial card at "+innerWidth+" "+card.innerText)
            }
          }
          grid.scrollTop=0
        })
      }
    }
    await page.setViewportSize({width:1366,height:768})
    const [a,b,c,d,intel]=await page.evaluate(list=>list.map(s=>{
      const {x,y,right,bottom}=document.querySelector(s).getBoundingClientRect()
      return {x,y,right,bottom}
    }),selectors.concat(".intelPanel"))
    check(a.y===b.y && a.right<b.x && c.y>=page.viewportSize().height && c.bottom<intel.y &&
      c.x===a.x && c.right===a.right && d.x===b.x && d.right===b.right && c.y===d.y &&
      a.bottom===b.bottom && c.bottom===d.bottom && a.bottom-a.y>page.viewportSize().height*.8 &&
      Math.abs((a.bottom-a.y)-(c.bottom-c.y))<1, JSON.stringify({a,b,c,d,intel}))
  }
  await layout([".lineup","#operators","#stageCatalog",".stage"])
  await el("#query").fill("Bagpipe")
  check((await el("#query").getAttribute("placeholder")).includes("1 operator"),"Missing search count")
  await el("#closeOperators").click()
  await el("#edit-id").waitFor()
  for(const [width,height] of [[1920,1080],[1280,720],[1024,680],[768,640],[375,720]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(120)
    await checkHeaders()
    const metrics=await page.evaluate(()=>{
      const [a,b]=[...document.querySelectorAll(".lineup .operationBar,.stage .operationBar")].map(x=>x.getBoundingClientRect())
      return [a.y===b.y && a.right<b.x,document.querySelector(".intelPanel").getBoundingClientRect().top,
        document.documentElement.scrollWidth,[...document.querySelectorAll(".operationBar:not(.intelPanel .operationBar)")].map(x=>x.scrollWidth-x.clientWidth)]
    })
    check(metrics[0] && Math.abs(metrics[1]-height)<2 && metrics[2]===width && Math.max(...metrics[3])<2,JSON.stringify({width,metrics}))
  }
  await page.setViewportSize({width:1366,height:768})
  await el("#plus").click()
  await el("#sortTeam").click()
  await el("#selectSquad").click()
  check(await el("#query").inputValue()==="Bagpipe","Operator filter lost")
  check(await el("#fit").innerText()==="125%","Map zoom lost")
  await el("#manageSlot").click()
  await el("#newSlot").click()
  await page.waitForFunction(()=>document.querySelector("#manageSlot").value==="1")
  check((await el("#manageSlot").innerText()).trim()==="B","Second squad")
  await page.keyboard.press("Escape")
  await el("#selectStage").click()
  await el("#search").fill("1-7")
  await el("#search").press("Enter")
  await page.waitForFunction(()=>document.querySelector("#quest")?.value==="main_01-07")
  await layout(["#stageCatalog",".stage",".lineup","#operators"])
  await el("#selectSquad").click()
  await layout([".lineup","#operators","#stageCatalog",".stage"])
  await page.keyboard.press("Control+k")
  check(await el('[data-zone="main_1"][aria-current=true]').count()===1,"Stage filter lost")
  await page.keyboard.press("Escape")
  await el("#squadSlot").click()
  await el('#squadChoices [data-slot="0"]').click()
  await page.waitForFunction(()=>document.querySelectorAll("#slots .filled").length===12)
  check(await el("#quest").inputValue()==="main_01-07","Squad switch changed stage")
  await el("#quest").selectOption("main_01-06")
  await el(".tile").first().waitFor()
  for(const id of ["timeline","details","records","enemies"]){
    await el("#tab-"+id).click()
    await el("#panel-"+id).waitFor()
  }
  await page.keyboard.press("Control+k")
  await el("#search").fill("TR-1")
  await el("#search").press("Enter")
  await el("#panel-squad").waitFor()
  check(!await el("#selectSquad").count(),"Editable preset")
  check(!errors.length,errors.join(","))
  return "Operation layout, inline selectors, full squad, quick switching, intelligence and preset checks passed"
}
