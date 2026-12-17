// Isolated web fixture only. Every battle request is intercepted.
async page=>{
  await page.evaluate(()=>localStorage.setItem("live.keys.v1",JSON.stringify(["K","N","1","2","3","4","5","6","R","X"])))
  const calls=[]
  let busy=true, controlLost=false, checks=0
  const state={connected:true,instance:"fixture",tick:100,ready:true,phase:0,presetFormations:true,trialOptions:true,training:[]}
  await page.route("**/api/v1/battle",route=>{
    const req=route.request()
    if(req.method()==="POST"){
      const body=req.postDataJSON()
      if(body.action==="control"){
        if(body.runId!=="retry-run")throw Error("Control did not bind to retry run")
        if(!checks++){
          const reply={...state,id:"pause",actionResult:{id:"pause",outcome:"accepted"}}
          state.actionResult={id:"pause",outcome:"verified"}
          state.field={...state.field,speed:0}
          return route.fulfill({json:reply})
        }
        controlLost=true
        return route.fulfill({json:{error:"unconfirmed"}})
      }
      calls.push(body)
      const active=body.action==="start"
      Object.assign(state,{runId:active?(calls.length===1?"fixture-run":"retry-run"):"",field:active?{token:5,speed:1,frame:42,units:[]}:undefined,ready:!active,owned:active,phase:active?2:0,stage:"tr_01"})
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
  await el("#retry:enabled").waitFor()
  const inputs=el("#liveKeys input")
  if(await inputs.first().inputValue()!=="K"||await inputs.nth(8).inputValue()!=="Shift+R"||await inputs.nth(9).inputValue()!=="End")throw Error("Shortcut migration")
  const prompts=[]
  page.on("dialog",async d=>{
    prompts.push(d.message())
    if(d.message()==="Retry this battle?")await d.accept()
    else await d.dismiss()
  })
  for(const key of ["x","r","Shift+End","End","Shift+r"])await page.keyboard.press(key)
  if(prompts.join()!=="End this battle?,Retry this battle?")throw Error(JSON.stringify(prompts))
  await page.waitForTimeout(1400)
  if(busy||calls.length!==3||calls[1].action!=="end"||calls[1].runId!=="fixture-run"||JSON.stringify(calls[0])!==JSON.stringify(calls[2])||calls[2].trialOptions.initialCost!==42)throw Error(JSON.stringify(calls))
  await el("#retry:enabled").waitFor()
  const poll=()=>page.waitForResponse(r=>r.url().endsWith("/api/v1/battle")&&r.request().method()==="GET")
  for(const [tick,frame] of [[99,50],[101,41]]){
    Object.assign(state,{tick,field:{...state.field,frame}})
    await poll()
    await poll()
    if(await el(".liveField output").textContent()!=="Frame 42")throw Error("Stale snapshot replaced the current frame")
  }
  state.field.frame=43
  state.runId="another-tab"
  await page.waitForFunction(()=>!document.querySelector("#retry:enabled"))
  state.runId="retry-run"
  await el("#retry:enabled").waitFor()
  const fang={id:"char_123_fang",uid:2,cost:8,visible:true,inHand:true,status:"ready",cooldown:0}
  const ghost={id:"token_ghost",uid:17,cost:10,visible:false,inHand:false,status:"hidden"}
  Object.assign(state.field,{cardsComplete:true,hud:{dp:10,slots:8},cards:[fang,ghost]})
  const card=el(".liveCard")
  await el(".liveCard[data-status=ready]").waitFor()
  if(await card.count()!==1 || await card.locator("b").textContent()!=="8")throw Error("Unexpected hand")
  Object.assign(fang,{inHand:false,visible:false,status:"hidden"})
  state.field.units=[{id:fang.id,instance:1,cardUid:2,enemy:false,x:1,y:1,hp:1,facing:1}]
  await card.waitFor({state:"detached"})
  await el(".liveField .direction").filter({hasText:"→"}).waitFor()
  Object.assign(fang,{visible:true,inHand:true,status:"cooldown",cost:12,cooldown:59.57})
  state.field.units=[]
  await el(".liveCard[data-status=cooldown]").waitFor()
  if(await card.locator("b").textContent()!=="12" || await card.locator(".portrait span").textContent()!=="60s")throw Error("Redeployment info")
  state.field.playable=false
  await el(".liveField output").filter({hasText:"Starting"}).waitFor()
  await page.keyboard.press("K")
  if(checks || !await el(".liveField button").first().isDisabled())throw Error("Pre-roll control")
  state.field.playable=true
  state.field.battleTime=1.43
  await el(".liveField output").filter({hasText:"1.43s"}).waitFor()
  await el(".liveField button").first().click()
  await el(".liveField button[aria-pressed=true]:enabled").first().waitFor()
  if(checks!==1)throw Error("Repeated a pending action")
  await el(".liveField button").first().click()
  await el(".draft-warning button").waitFor()
  if(!controlLost || !await page.evaluate(()=>sessionStorage.unconfirmed==="1"))throw Error("Lost control was not locked")
  await el(".draft-warning button").click()
  await el("#retry").click()
  await page.waitForTimeout(1400)
  if(calls.length!==4)throw Error("Retry crossed runtime instances")
  return "Retry payload and reconnect guard passed"
}
