// Isolated web fixture only. Every battle request is intercepted.
async page=>{
  const calls=[]
  let busy=true
  const state={connected:true,instance:"fixture",ready:true,phase:0,presetFormations:true,trialOptions:true,training:[]}
  await page.route("**/api/v1/battle",route=>{
    const req=route.request()
    if(req.method()==="POST"){
      const body=req.postDataJSON()
      calls.push(body)
      const active=body.action==="start"
      Object.assign(state,{ready:!active,owned:active,phase:active?2:0,stage:"tr_01"})
    }else if(calls.length===2&&busy){
      busy=false
      return route.fulfill({json:{error:"busy"}})
    }else if(calls.length===4)state.instance="replacement"
    return route.fulfill({json:state})
  })
  const el=s=>page.locator(s)
  await el("#selectStage").click()
  await el("#search").fill("TR-1")
  await el('[data-stage="tr_01"]').click()
  await el("#closeTerminal").click()
  await el("#trialSettings").click()
  await el("[name=initialCost]").fill("42")
  await el(".trialDialog [type=submit]").click()
  await el("#launch").click()
  await el("#retry").click()
  await page.waitForTimeout(1400)
  if(busy||calls.length!==3||calls[1].action!=="end"||JSON.stringify(calls[0])!==JSON.stringify(calls[2])||calls[2].trialOptions.initialCost!==42)throw Error(JSON.stringify(calls))
  await el("#retry").click()
  await page.waitForTimeout(1400)
  if(calls.length!==4)throw Error("Retry crossed runtime instances")
  return "Retry payload and reconnect guard passed"
}
