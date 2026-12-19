// Isolated English fixture only. Intercept every battle and history request.
async page=>{
  const el=s=>page.locator(s)
  const check=(ok,why)=>{if(!ok)throw Error(why)}
  const ready={connected:true,instance:"fixture",scene:"home",phase:0,ready:true,owned:false,training:[]}
  const requestId="101-102-103"
  let runs=[],starts=0
  await page.route("**/api/v1/battle",async route=>{
    if(route.request().method()==="GET")return route.fulfill({json:ready})
    const payload=route.request().postDataJSON()
    starts++
    check(payload.action==="start"&&!payload.plan&&!payload.training[0].trust,"Unexpected payload")
    const run={stage:payload.stage,code:"1-7",battle:12,requestId,time:1700000000000,elapsed:10,
      healingSeries:[[4,125]],operatorHealingSeries:{char_120_hibisc:[[4,125]]},series:[[1,500]],timeline:[[2,17,10,0,0]],operatorSeries:{[payload.members[0]]:[[3,500]]},squad:{stage:payload.stage,label:"1-7",members:payload.training},
      rows:[{id:payload.members[0],actual:500,types:[300,200,0,0],healing:0},
        {id:"char_120_hibisc",actual:0,types:[0,0,0,0],healing:125}]}
    runs=[run,{...run,time:run.time-1,requestId:undefined,rows:[{...run.rows[0],actual:300,healing:undefined}],
      squad:{...run.squad,members:[{...payload.training[0],skill:1}]}}]
    await route.fulfill({json:{...ready,id:requestId,queued:true}})
  })
  await page.route("**/api/v1/history",r=>r.fulfill({json:runs}))
  await el("#selectStage").click()
  await el("#search").fill("main_01-07")
  await el('[data-stage="main_01-07"]').click()
  await el("#closeTerminal").click()
  await el("#selectSquad").click()
  await el("#query").fill("Bagpipe")
  await el('[data-id="char_222_bpipe"] .changeMember').click()
  await el("#query").fill("Hibiscus")
  await el('[data-id="char_120_hibisc"] .changeMember').click()
  await el("#closeOperators").click()
  await el("#slots .filled").first().click()
  await el("#plan").click()
  await el('[data-label="D3"]').click()
  await el(".placed").waitFor()
  await el("#plans").click()
  await el(".step input").fill("2")
  await el(".step input").press("Tab")
  await el("#plans").click()
  const stored=page.waitForResponse(r=>r.url().endsWith("/runs/"+requestId)&&r.request().method()==="POST",{timeout:8000})
  await el("#launch").click()
  check((await stored).status()===204,"Local snapshot missing")
  await el("#stageTab").click()
  await el("#plan").click()
  await el(".legend button").filter({hasText:"Clear"}).click()
  check(await el(".placed").count()===0,"Draft still present")
  await el("#quest").selectOption("main_01-06")
  await el("#historyTab").click()
  await el("#compare section > select").last().selectOption("1699999999999")
  await el(".runDiff tbody").waitFor()
  check((await el(".runDiff tbody").innerText()).includes("Skill"),"No training diff")
  await el(".observations summary").click()
  check((await el(".observations tbody").innerText()).includes("2s\t17\t3s"),"Plan comparison")
  check((await el("#compare section").first().innerText()).includes("D3"),"No placement")
  check((await el("#compare section .metrics").first().innerText()).includes("125"),"Healing")
  const medic=el("#compare section").first().locator("tbody tr").filter({hasText:"Hibiscus"})
  check((await medic.innerText()).includes("125"),"Missing healing-only medic")
  check((await medic.innerText()).includes("12.5")&&(await medic.innerText()).includes("100.00%"),"Medic HPS and share")
  await el(".hpsSwitch").first().click()
  await el(".chartbar select").first().selectOption("char_120_hibisc")
  await el('[aria-label="HPS · 125"]').first().waitFor()
  await el(".retry").first().click()
  await el(".placed").waitFor()
  check(await el("#quest").inputValue()==="main_01-07" && starts===1,"Restore must not launch")
  runs=[{...runs[0],stage:"tr_01",code:"TR-1",preset:true,requestId:undefined,squad:{stage:"tr_01",label:"TR-1",members:[]}}]
  await el("#historyTab").click()
  await el(".retry").first().click()
  await el("#slots button.member").first().waitFor()
  check(await el("#quest").inputValue()==="tr_01" && starts===1,"Preset restore")
  return "Run snapshot, healing, build comparison, custom and preset restore passed"
}
