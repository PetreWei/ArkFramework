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
  for(const [locale,prefixes] of [
    ["zh-TW",["第十五章","第十六章","第十七章"]],
    ["ja",["第十五章","第十六章","第十七章"]],
    ["ko",["에피소드 15","에피소드 16","에피소드 17"]],
    ["en",["Episode 15","Episode 16","Episode 17"]]
  ]){
    await language(locale,"stage")
    for(const [index,prefix] of prefixes.entries()){
      const title=await el("#areas button").nth(15+index).innerText()
      check(title.startsWith(prefix+" ") && title.split(prefix).length===2,"Chapter heading "+locale+" "+title)
    }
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
  await mode("AUTOCHESS")
  for(const locale of ["zh-CN","zh-TW","ja","ko","en"]){
    await language(locale,"stage")
    for(const [zone,count] of [["act1vautochess",5],["act1autochess",7],["act2autochess",4],["act3autochess",10]]){
      await el('[data-zone="'+zone+'"]').click()
      const names=await el("#quest option").allTextContents()
      check(names.length===count && new Set(names).size===count && names.every(n=>n && !/autochess|undefined|_|NaN/i.test(n)),"Stronghold labels "+zone+" "+names.filter((v,i)=>names.indexOf(v)!==i||v.includes("_")))
    }
  }
  check(await el('[data-zone="act3autochess"]').innerText()==="Stronghold Protocol: Regulation","Regulation title")
  await el("#mapAssets").click()
  for(const [zone,count] of [["act1vautochess",65],["act1autochess",36],["act2autochess",2],["act3autochess",89]]){
    await el('[data-zone="'+zone+'"]').click()
    const names=await el("#quest option").allTextContents()
    check(names.length===count && new Set(names).size===count && names.every(n=>!n.includes("_")),"Asset labels "+zone)
  }
  check((await el('[data-stage="map_act3autochess_act3autochess_h07_01_s"] b').innerText()).includes("Solo · OpFor: Armor"),"Solo boss")
  await el("#mapAssets").click()
  await el('[data-zone="act1vautochess"]').click()
  await el('[data-stage="act1vautochess_m01"]').click()
  await active("act1vautochess_m01")
  check(await el("#quest option:checked").innerText()==="AC-TR-1 Entry Protocol","Stronghold tutorial")
  await mode("COOP")
  await active("act2multi_fortress-hard-01")
  check(await el("#matches [data-stage]").count()===44,"Icebreaker #2 event stages")
  check(await el("#quest option").count()===44,"Icebreaker #2 quick switch")
  for(const [key,count,code] of [["beginner",18,"IG-OR-1"],["advanced",18,"IG-DF-6"],["expert",5,"IG-S-4"],["training",3,"IG-TR-2"]]){
    await el('[data-difficulty="'+key+'"]').click()
    const codes=await el("#matches [data-stage] b").allTextContents()
    check(codes.length===count && codes.includes(code),key+" "+codes.join(","))
  }
  check(!await el('[data-zone="ig2_segments"]').count(),"Asset in operation list")
  await el("#mapAssets").click()
  await el('[data-zone="ig2_segments"]').click()
  const parts=await el("#matches [data-stage] b").allTextContents()
  check(new Set(parts).size===48 && parts.every(name=>!name.includes("_")),"Obstacle Drift fragments")
  await el("#mapAssets").click()
  await mode("CRISIS")
  const sites=new Set()
  const seasons=await el("#areas button").evaluateAll(nodes=>nodes.map(n=>n.dataset.zone))
  check(seasons.filter(id=>id.startsWith("rune_")).length===13,"Classic seasons")
  check(seasons.filter(id=>/^crisis_\d+$/.test(id)).length===5,"Battleplans")
  for(const zone of seasons){
    await el('[data-zone="'+zone+'"]').click()
    const names=await el("#matches [data-stage] b").allTextContents()
    check(names.every(name=>name && !name.includes("_")),"Unlabeled site "+zone)
    if(zone.startsWith("rune_"))check(names.length===8,zone)
    if(/^crisis_\d+$/.test(zone))check(names.length===5,zone)
    if(zone==="rune_2")check(names[0]==="Deserted Factory","Blade permanent site")
    if(zone==="crisis_5")check(names[3]==="Moonfall Alley","Returning Battleplan site")
    for(const id of await el("#matches [data-stage]").evaluateAll(nodes=>nodes.map(n=>n.dataset.stage)))sites.add(id)
  }
  check(sites.size===56,"C.C. coverage "+sites.size)
  await el('[data-zone="rune_1"]').click()
  await el('[data-stage="map_rune_rune_01-03"]').click()
  await active("map_rune_rune_01-03")
  for(const [locale,name] of [["en","Area 59 Ruins"],["zh-CN","切尔诺伯格 59区废墟"]]){
    await language(locale,"stage")
    await page.waitForFunction(name=>document.querySelector(".mapName")?.textContent===name,name)
    check(await el("#quest option:checked").innerText()===name,"C.C. title "+locale)
    check(await el('[data-zone="rune_1"]').getAttribute("aria-current")==="true","Pyrite rotation "+locale)
  }
  await language("en","stage")
  await mode("SIDE")
  const stories=await el("#areas button").allTextContents()
  check(stories.every(name=>name && !/^(act\d|permanent_)/.test(name)),"Side Story IDs in English")
  for(const name of ["Act or Die","Ato","Retracing Our Steps","Unrealized Realities","Stars Don't Sleep"])
    check(stories.includes(name),name)
  await mode("VIGNETTE")
  check(await el("#areas button").last().innerText()==="Bolívar Diagnosed","Latest Vignette")
  const checkNames=async(zone,code)=>{
    await el('[data-zone="'+zone+'"]').click()
    for(const width of [1366,768,375]){
      await page.setViewportSize({width,height:768})
      const names=await el("#matches [data-stage]").evaluateAll((buttons,code)=>buttons
        .filter(b=>b.getAttribute("aria-label").startsWith(code+" ")).map(b=>{
          const name=b.querySelector("b")
          if(!name || name.textContent!==b.title || b.innerText.includes(code) ||
            b.scrollWidth>b.clientWidth+1 || b.scrollHeight>b.clientHeight+1)throw Error(b.innerText)
          return name.textContent
        }),code)
      check(new Set(names).size>1,"Distinct names for "+code)
    }
    await page.setViewportSize({width:1366,height:768})
    const first=el('#matches [data-stage][aria-label^="'+code+' "]').first()
    const title=code+" "+await first.getAttribute("title")
    await first.click()
    await page.waitForFunction(title=>document.querySelector(".mapName")?.textContent===title,title)
  }
  await mode("SANDBOX")
  for(const [zone,title] of [["act1sandbox","Fire Within the Sand"],["sandbox_1","Tales Within the Sand"],["sandbox_2","Relaunch Anchor"]]){
    check(await el('[data-zone="'+zone+'"]').innerText()===title,"R.A. title "+zone)
  }
  await el('[data-zone="act1sandbox"]').click()
  check(await el('[data-stage="sandbox_0_01"] b').innerText()==="Masters of the Forest","Archived zone")
  await el('[data-zone="sandbox_2"]').click()
  check(await el('[data-stage="s2_tr01"] b').innerText()==="Starting Point · 1","Named submap")
  check((await el('[data-stage="s2_tr02"]').getAttribute("aria-label")).startsWith("RA-1 Starting Point · 2 "),"Second layout")
  check(await el('[data-stage="s2_06"] b').innerText()==="Random layout 06","Shared submap")
  await checkNames("sandbox_1","RA-NO")
  await mode("ROGUELIKE")
  const theme=el('[data-zone="rogue_6"]')
  check(await theme.innerText()==="The Black Flow of the Drowning Seekers","I.S. 7 title")
  await language("zh-CN","stage")
  check(await theme.innerText()==="沉沦者的黑流树海","I.S. 7 CN title")
  await language("en","stage")
  await checkNames("rogue_1","ISW-NO")
  await el('[data-zone="rogue_4"]').click()
  check((await filters.allTextContents()).join()==="Normal,Challenge","I.S. filter labels")
  await el('[data-difficulty="challenge"]').click()
  const emergency=await ids()
  check(emergency.length===49 && emergency.includes("ro4_e_1_1"),"I.S. emergency stages")
  await el('[data-difficulty="normal"]').click()
  const regular=await ids()
  check(regular.includes("ro4_n_1_1") && !regular.some(id=>emergency.includes(id)),"I.S. normal stages")
  await mode("BOSS_RUSH")
  await el('[data-zone="act1bossrush"]').click()
  check((await filters.allTextContents()).join()==="Normal,Orientation,Spectacular,Ultimate","T.N. labels")
  await language("zh-CN","stage")
  check((await filters.allTextContents()).join()==="普通,定向,恢弘,最终","T.N. localized labels")
  for(const [key,prefix] of Object.entries({normal:"",orientation:"tm",spectacular:"ex",ultimate:"fin"})){
    await el('[data-difficulty="'+key+'"]').click()
    const stages=await ids()
    check(stages.length===(prefix==="fin"?1:4) && stages.includes("act1bossrush_"+prefix+"04"),"T.N. "+key)
  }
  await language("en","stage")
  await mode("CLIMB_TOWER")
  const missions=el("#areas [data-zone]")
  for(const locale of ["en","ja","ko","zh-TW","zh-CN","en"]){
    await language(locale,"stage")
    const titles=await missions.allTextContents()
    check(titles.length===24 && new Set(titles).size===24 && titles.every(t=>t && !t.includes("tower_")),"S.S.S. titles "+locale+" "+titles)
    if(locale==="en")check(titles[3]==="Iron Carrot Mine" && titles.at(-1)==="Zhoanov Industrial Park","S.S.S. first and latest missions")
  }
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
  for(const selector of ['[data-stage="camp_01"]',"#quest option:checked"]){
    await page.waitForFunction(s=>document.querySelector(s)?.textContent.trim()==="Chernobog",selector)
  }
  await page.waitForFunction(()=>document.querySelector(".mapName")?.textContent==="Ursus Chernobog")
  await el("#search").fill("0-1")
  await el("#search").press("Enter")
  await active("main_00-01")
  await page.waitForFunction(()=>document.querySelector(".mapName")?.textContent==="0-1 Collapse")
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
