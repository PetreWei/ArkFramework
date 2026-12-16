// Run in a fresh isolated English fixture.
async page=>{
  const el=s=>page.locator(s)
  const check=(ok,why)=>{if(!ok)throw Error(why)}
  const pressed=async id=>await el("#"+id).getAttribute("aria-pressed")==="true"
  const active=id=>page.waitForFunction(id=>document.querySelector("#quest")?.value===id,id)
  const mode=key=>el('[data-category="'+key+'"]').click()
  const language=async(code,drawer)=>{
    await el("#lang").selectOption(code)
    await page.waitForFunction(code=>document.documentElement.lang===code,code)
    check(await el(".operation").getAttribute("data-drawer")===drawer,"Drawer changed in "+code)
  }
  await el("#selectStage").click()
  check(await el("#browseTitle").evaluate(title=>title.firstChild.textContent.trim())==="Terminal","Terminal title")
  for(const [id,short,full] of [
    ["SIDE","S.S.","Side Stories"],["CLIMB_TOWER","S.S.S.","Stationary Security Service"],
    ["BOSS_RUSH","T.N.","Trials for Navigator"],["ROGUELIKE","I.S.","Integrated Strategies"],
    ["SANDBOX","R.A.","Reclamation Algorithm"],["CRISIS","C.C.","Contingency Contract"]
  ]){
    const button=el('[data-category="'+id+'"]')
    check((await button.innerText()).startsWith(short) && await button.getAttribute("title")===full,id)
  }
  const filters=el("[data-difficulty]")
  const ids=()=>el("#matches [data-stage]").evaluateAll(nodes=>nodes.map(n=>n.dataset.stage))
  for(let episode=0;episode<=17;episode++){
    await el("#areas button").nth(episode).click()
    const variant=episode<10?"challenge":episode<15?"adverse":"hazard"
    const expected=["normal",variant,...(episode>=5?["extreme"]:[])]
    const actual=await filters.evaluateAll(nodes=>nodes.map(n=>n.dataset.difficulty))
    check(actual.join()===expected.join(),"Episode "+episode+" filters "+actual)
    const all=await ids()
    const alt=el('[data-difficulty="'+variant+'"]')
    await alt.click()
    const matches=await ids()
    check(matches.length && matches.every(id=>episode<10?id.endsWith("#f#"):episode<15?id.startsWith("tough_"):id.endsWith("#s")),"Variant "+episode)
    if(episode===14 || episode===15){
      await language("zh-CN","stage")
      check(await alt.innerText()===(episode===14?"磨难":"险地"),"Localized Adverse")
      await language("en","stage")
      check(await alt.getAttribute("aria-pressed")==="true","Filter lost on translation")
    }
    await el('[data-difficulty="normal"]').click()
    const normal=await ids()
    check(normal.length && normal.every(id=>!id.includes("#") && !/^(hard|easy|tough)_/.test(id)),"Normal "+episode)
    await el('[data-difficulty="normal"]').click()
    check((await ids()).join()===all.join(),"Clear "+episode)
    if(episode>=5){
      await el('[data-difficulty="extreme"]').click()
      const hard=await ids()
      check(hard.length && hard.every(id=>id.startsWith("hard_")),"Extreme "+episode)
    }
  }
  await mode("CLIMB_TOWER")
  await el('[data-zone="tower_n_05"]').click()
  check((await filters.allTextContents()).join()==="Standard,Emergency","Supply modes")
  await el('[data-difficulty="emergencySupply"]').click()
  check((await ids()).length===6 && (await ids()).every(id=>id.endsWith("_ex")),"Emergency floors")
  await language("zh-CN","stage")
  check((await filters.allTextContents()).join()==="标准,应急","Localized supply modes")
  await language("zh-TW","stage")
  check((await filters.allTextContents()).join()==="標準,應急","Traditional Chinese supply modes")
  await el('[data-difficulty="normal"]').click()
  check((await ids()).length===6 && (await ids()).every(id=>!id.endsWith("_ex")),"Standard floors")
  await language("en","stage")
  await mode("APRIL")
  check(!await filters.count(),"Unnecessary difficulty filters")
  await active("act7fun_06")
  check((await el('[data-category="APRIL"]').innerText()).startsWith("April Compile"),"April title")
  await el(".tile").first().waitFor()
  check(!await el("#launch").count(),"April preview launch")
  await el('[data-zone="april_2021"]').click()
  await active("act17d7_01")
  await mode("CAMPAIGN")
  await el("#areas button").first().click()
  await el('[data-stage="camp_01"]').click()
  await active("camp_01")
  for(const selector of ['[data-stage="camp_01"]',"#quest option:checked",".mapName"]){
    await page.waitForFunction(s=>document.querySelector(s)?.textContent.trim()==="Chernobog",selector)
  }
  check(!await pressed("custom") && !await pressed("preset") && !await pressed("bookmarked"),"Filter defaults")
  await mode("ARCHIVES")
  await active("ch_7")
  check(/7/.test(await el("#search").getAttribute("placeholder")),"Training count")
  await el("#preset").click()
  check(await pressed("preset") && !await pressed("custom") && (await ids()).length===7,"Preset only")
  await el("#custom").click()
  check(await pressed("custom") && !await pressed("preset") && !(await ids()).length,"Custom excludes training")
  await el("#preset").click()
  check(await pressed("preset") && !await pressed("custom") && (await ids()).length===7,"Switch to preset")
  await el("#preset").click()
  check(!await pressed("custom") && !await pressed("preset") && (await ids()).length===7,"Clear squad filter")
  await el("#search").fill("main_01-07")
  await el("#search").press("Enter")
  await active("main_01-07")
  await el(".mapName").waitFor()
  check(await el('[data-category="MAIN"][aria-current=true]').count()===1,"Search mode sync")
  const marker=el('[data-stage="main_01-07"] + button')
  await marker.click()
  await el("#bookmarked").click()
  check(await el("#matches [data-stage]").count()===1,"Bookmark scope")
  await el("#bookmarked").click()
  await marker.click()
  await language("zh-CN","stage")
  check(await el("#browseTitle").evaluate(title=>title.firstChild.textContent.trim())==="终端","Localized title")
  await el("#closeTerminal").click()
  await language("en","")
  await el("#selectSquad").click()
  await language("ja","squad")
  await language("en","squad")
  await el("#closeOperators").click()
  await el("#selectStage").click()
  await mode("ARCHIVES")
  await el('[data-zone="memory_PIONEER"]').click()
  await el(".mapName").waitFor()
  await page.screenshot({path:"build/terminal-preview.png"})
  return "Terminal filters, bookmarks, map title and drawer state passed"
}
