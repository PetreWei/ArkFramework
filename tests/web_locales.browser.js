// Run on an isolated native-provider preview with all five label packs.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(5000)
  const el=s=>page.locator(s)
  const result={}
  await page.setViewportSize({width:1440,height:900})
  await el("#stageTab").click()
  await page.locator("#selectStage").waitFor()
  await page.keyboard.press("Control+k")
  await el("#search").fill("0-1")
  await el("#search").press("Enter")
  for(const [code,stage,op] of [["zh-TW","坍塌","風笛"],["ja","崩落","バグパイプ"],["ko","붕괴","백파이프"],["en","Collapse","Bagpipe"],["zh-CN","坍塌","风笛"]]){
    await el("#lang").selectOption(code)
    await page.waitForFunction(([code,stage])=>document.documentElement.lang===code&&document.querySelector("#quest option:checked")?.textContent.includes(stage),[code,stage])
    if(code==="en"){
      await page.reload()
      await el("#quest").waitFor()
      if(await el("#lang").inputValue()!==code)throw Error("Language lost on refresh")
    }
    result[code]=await el("#quest option:checked").textContent()
    for(const tab of ["stage","team","history","live","system"]){
      if(await el("#squadDialog").isVisible())await page.keyboard.press("Escape")
      await el(tab==="team"?"#selectSquad":"#"+tab+"Tab").click()
      if(tab==="team"){
        await el("#query").fill(op)
        await el('[data-id="char_222_bpipe"]').waitFor()
        await el("#query").fill("")
      }
      if(code!=="en") continue
      const leaks=await page.evaluate(()=>[...new Set([...document.querySelectorAll("body *:not(#lang option,script,style)")].flatMap(e=>[...Array.from(e.childNodes,n=>n.nodeType===3?n.textContent:""),e.title,e.placeholder,e.getAttribute("aria-label")]).filter(t=>/\p{Script=Han}/u.test(t)))].slice(0,8).map(t=>t.slice(0,50)))
      if(leaks.length)result[tab]=leaks
      if(tab==="team"||tab==="stage"){
        if(tab==="team"){
          await page.waitForFunction(()=>[...document.querySelectorAll("#cards img")].every(img=>img.naturalWidth>0))
        }
        await page.screenshot({path:"build/"+tab+"89.png"})
        for(const width of [390,768,1024,1440]){
          await page.setViewportSize({width,height:900})
          const size=await page.evaluate(()=>document.body.scrollWidth)
          if(size>width)result[tab+width]=size
        }
      }
    }
    await el("#stageTab").click()
  }
  if(Object.keys(result).length!==5)throw Error(JSON.stringify(result))
  return result
}
