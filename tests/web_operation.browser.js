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
  for(let i=0;i<12;i++)await el("#cards .card").nth(i).dblclick()
  await page.waitForFunction(()=>document.querySelectorAll("#slots .filled").length===12 && !document.querySelector("#newSlot").disabled)
  const checkHeaders=async()=>{
    const gaps=await page.evaluate(()=>{
      const titles=[...document.querySelectorAll(".operationBar h2")]
      const size=getComputedStyle(titles[0]).fontSize
      if(parseFloat(size)<=16 || titles.some(title=>getComputedStyle(title).fontSize!==size ||
        getComputedStyle(title,"::before").transform!=="none"))throw Error("Asymmetric operation titles")
      const box=s=>document.querySelector(s).getBoundingClientRect()
      return [box("#sortTeam").left-box(".lineup h2").right,box(".stage h2").left-box("#launch").right]
    })
    check(gaps.every(g=>g>=0 && g<=10),"Header action gaps "+gaps)
  }
  const layout=async selectors=>{
    await checkHeaders()
    const [a,b,c,d]=await page.evaluate(list=>list.map(s=>{
      const {x,y,right,bottom}=document.querySelector(s).getBoundingClientRect()
      return {x,y,right,bottom}
    }),selectors.concat(".intelPanel"))
    check(a.y===b.y && a.right<b.x && c.y>=page.viewportSize().height && c.bottom<d.y &&
      c.x===a.x && c.right===b.right, JSON.stringify({a,b,c,d}))
  }
  await layout([".lineup","#operators",".stage"])
  await el("#query").fill("Bagpipe")
  await el("#selectSquad").click()
  await el("#edit-id").waitFor()
  for(const [width,height] of [[1920,1080],[1280,720],[1024,680],[768,640],[375,720]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(120)
    await checkHeaders()
    const metrics=await page.evaluate(()=>{
      const [a,b]=[...document.querySelectorAll(".operationBar")].map(x=>x.getBoundingClientRect())
      return [a.y===b.y && a.right<b.x,document.querySelector(".intelPanel").getBoundingClientRect().top,
        document.documentElement.scrollWidth,[...document.querySelectorAll(".operationBar")].map(x=>x.scrollWidth-x.clientWidth)]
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
  await layout(["#stageCatalog",".stage",".lineup"])
  await el("#selectSquad").click()
  await layout([".lineup","#operators",".stage"])
  await page.keyboard.press("Control+k")
  check(await el("#search").inputValue()==="1-7","Stage filter lost")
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
