// Run against an isolated preview with an empty squad.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1") throw Error("Local preview only")
  page.setDefaultTimeout(10000)
  let mock={connected:true,suspended:true,ready:false}
  let reads=0,writes=0,native=0
  await page.route("**/api/v1/battle",route=>{
    if(route.request().method()==="GET")reads++
    else writes++
    return route.fulfill({json:mock})
  })
  const systemWrites=[]
  let lastFailure=null
  let tray=1,missingFiles=[],launcher=1,phase=0,managed=0,launchError=0
  await page.route("**/api/v1/system", async route=>{
    if(route.request().method()!=="GET"){
      if(route.request().postData()==="locale=en")return route.continue()
      if(route.request().postData()==="connect")launcher=2
      systemWrites.push(route.request().postData())
      return route.fulfill({status:204})
    }
    const response=await route.fetch()
    const state=native?"core":["web","closed","starting","core","missing","failed","gameFirst","waiting","restart","loading","failed"][launcher]
    const connection={state,canAuthorize:!native&&!managed&&!phase&&!missingFiles.length&&[1,5,6].includes(launcher),
      canCancel:!native&&!!managed&&[2,3].includes(phase)}
    await route.fulfill({response,json:{...await response.json(),connection,lastFailure,launcher,phase,managed,tray,missingFiles,native,launchError,launchFailed:Number(!!launchError)}})
  })
  await page.goto(new URL("/?view=system",page.url()).href)
  await page.locator("#system").waitFor()
  await page.locator("#systemTab[aria-current=page]").waitFor()
  if(new URL(page.url()).search || new URL(page.url()).hash)throw Error("Diagnostics URL was not cleared")
  await page.locator('link[rel="icon"][data-current="offline"]').evaluate(async link=>{
    if(!link.href.startsWith("data:image/svg+xml;base64,"))throw Error("Missing embedded icon")
    const icon=new Image()
    icon.src=link.href
    await icon.decode()
  })
  if(writes || systemWrites.length)throw Error("Diagnostics navigation issued a command")
  await page.locator("header #connectionNotice").waitFor()
  await page.locator("#lang").selectOption("en")
  await page.locator("#stageTab").click()
  if(await page.locator("#stop").count())throw Error("Quit action outside System")
  const notice=page.locator("header #connectionNotice")
  const blocked=async text=>{
    await notice.filter({hasText:text}).waitFor()
    if(await page.locator("#battle > small").count() || await page.locator("#launch").isEnabled())
      throw Error("Connection warning duplicated or launch enabled: "+await page.locator("#launch").getAttribute("title"))
  }
  await blocked(/^Minimized$/)
  const quick=page.locator("header #quickConnect")
  if(await quick.count())throw Error("Connected game offered a second connection")
  for(const width of [1920,1280,1100,1024,960,710,390,320]){
    await page.setViewportSize({width,height:900})
    const inline=await notice.evaluate(el=>Math.abs(el.getBoundingClientRect().top-
      document.querySelector("#status").getBoundingClientRect().top)<2)
    if(!inline) throw Error("Minimized notice wrapped at "+width)
    const overflow=await page.getByRole("banner").evaluate(h=>h.scrollWidth>innerWidth ||
      [...h.querySelectorAll("button,select,.connection")].some(el=>el.getBoundingClientRect().right>innerWidth))
    if(overflow) throw Error("Header overflow at "+width)
  }
  await page.setViewportSize({width:1440,height:900})
  await page.locator("#selectSquad").click()
  await page.keyboard.press("Escape")
  await notice.waitFor()
  mock={connected:false,suspended:false}
  await page.locator("#stageTab").click()
  await blocked("Game closed")
  await quick.filter({hasText:"Authorize connection"}).waitFor()
  if(!/Windows administrator approval.*Connect on next launch/.test(await quick.getAttribute("title")))throw Error("Missing authorization or timing")
  if(systemWrites.length)throw Error("Header requested elevation without a click")
  await quick.click()
  await blocked("Connecting")
  if(await quick.count() || systemWrites.join(",")!=="connect")throw Error("Invalid header connection request")
  systemWrites.length=0
  launcher=6
  await blocked("Game running · Offline")
  await quick.filter({hasText:"Authorize connection"}).waitFor()
  if(!(await quick.getAttribute("title")).includes("Connect on restart"))throw Error("Missing restart guidance")
  await notice.click()
  await page.locator("#gameFirstHint").filter({hasText:"Restart the game after approval"}).waitFor()
  const guide=page.locator("#connectionGuide")
  await guide.getByRole("heading",{name:"Connect on restart"}).waitFor()
  await guide.getByText(/Windows administrator approval/).waitFor()
  await quick.filter({hasText:"Authorize connection"}).waitFor()
  await guide.getByText(/If Windows asks for permission/).waitFor()
  await guide.getByText(/Restart the game from the official launcher/).waitFor()
  if(await page.getByRole("button",{name:"Authorize connection",exact:true}).count()!==1)throw Error("Expected one System header authorization action")
  if(systemWrites.length || writes)throw Error("Setup guide issued a command")
  launcher=4
  missingFiles=["ArkBootstrap.dll"]
  await guide.getByText(/Restore the missing runtime files/).waitFor()
  await page.locator(".launch-error code").filter({hasText:"ArkBootstrap.dll"}).waitFor()
  if(await guide.locator("ol").count()||await quick.count())
    throw Error("Setup shown without runtime files")
  launcher=1
  missingFiles=[]
  tray=0
  await guide.locator("ol").waitFor()
  if(await guide.locator("li").count()!==3)throw Error("Unexpected game-closed instructions")
  if(!await quick.isEnabled())
    throw Error("Connection disabled without a tray icon")
  tray=1
  launcher=6
  await page.locator("#gameFirstHint").waitFor()
  await quick.click()
  await page.locator("#system .title").filter({hasText:"Connecting"}).waitFor()
  if(await quick.isVisible())throw Error("Pending request can be repeated")
  launcher=6
  await page.locator("#gameFirstHint").waitFor()
  if(systemWrites.join(",")!=="connect")throw Error("Unexpected connection request: "+systemWrites.join(","))
  if(writes)throw Error("Connection request sent a game command")
  systemWrites.length=0
  const failLogs=route=>route.fulfill({status:503})
  await page.route("**/api/v1/logs",failLogs)
  await page.locator(".syslog .launch-error").waitFor()
  if(!await page.locator("#gameFirstHint").isVisible())throw Error("Log failure cleared connection status")
  await page.unroute("**/api/v1/logs",failLogs)
  await page.locator(".syslog .launch-error").waitFor({state:"detached"})
  const logSample=[
    "Unstructured message",
    "[2026-12-17 01:02:03.004][PID 42][1] Body contains ][3] text",
    "[2026-12-17 01:02:03.005][PID 123][ERROR][Session] Failed",
    "  detail line",
    "[2026-12-17 01:02:03.006][PID 42][3] Other failure"
  ]
  await page.route("**/api/v1/logs",route=>route.fulfill({body:logSample.join("\r\n")}))
  const logs=page.locator(".syslog")
  await logs.getByText("Unstructured message").waitFor()
  await logs.locator("select").selectOption("3")
  if(await logs.locator(".entry").count()!==2)throw Error("Incorrect log severity")
  launchError=3221225477
  await page.locator(".sysgrid .launch-error[role=alert]").filter({hasText:"access violation"}).waitFor()
  await page.locator(".launch-error code").filter({hasText:"0xC0000005"}).waitFor()
  const reportDownload=page.waitForEvent("download")
  await page.locator("#diagnosticReport").click()
  const summary=fs.readFileSync(await (await reportDownload).path(),"utf8")
  if(!summary.includes("3221225477 (0xC0000005)") || !summary.includes("Connection = gameFirst") ||
      !summary.includes("Plugin 1 =") || summary.includes("detail line") || summary.includes("local_battle.dll"))
    throw Error("Connection diagnostic summary mismatch")
  lastFailure={code:launchError,observedAtMs:Date.UTC(2026,11,17,9,30)}
  launchError=0
  const prior=page.locator(".sysgrid .launch-error.previous[role=status]")
  await prior.filter({hasText:"Previous connection error"}).waitFor()
  if(await prior.locator("time").getAttribute("datetime")!=="2026-12-17T09:30:00.000Z")
    throw Error("Missing observation time")
  await page.locator("#gameFirstHint").waitFor()
  const historyDownload=page.waitForEvent("download")
  await page.locator("#diagnosticReport").click()
  const history=fs.readFileSync(await (await historyDownload).path(),"utf8")
  if(!history.includes("Error observed (UTC) = 2026-12-17T09:30:00.000Z") ||
     !history.includes("Connection = gameFirst"))throw Error("Previous error replaced current status")
  const before=reads
  await page.locator("#checkConnection").click()
  await page.waitForFunction(()=>!document.querySelector("#checkConnection")?.disabled)
  if(reads<=before || writes)throw Error("Manual check must read status only")
  native=123
  await page.locator("#pluginHint").waitFor()
  await prior.waitFor({state:"detached"})
  lastFailure=null
  await logs.locator("#logPid").click()
  await logs.locator(".entry").filter({hasText:"detail line"}).waitFor()
  if(await logs.locator(".entry").count()!==1)throw Error("PID filter")
  const exported=page.waitForEvent("download")
  await logs.getByRole("button",{name:/Export/}).click()
  const file=await (await exported).path()
  if(fs.readFileSync(file,"utf8")!=="\ufeff"+logSample.slice(2,4).join("\r\n"))throw Error("Unexpected log export")
  await guide.waitFor({state:"detached"})
  native=0
  await page.locator("#system dd").filter({hasText:"Game running · Offline"}).waitFor()
  launcher=8;phase=3;managed=1
  await notice.filter({hasText:"Waiting for next launch"}).waitFor()
  await guide.waitFor({state:"detached"})
  launcher=7;phase=2;managed=1
  await notice.filter({hasText:"Waiting for game"}).waitFor()
  await page.locator("#sessionOwner dd").filter({hasText:"Workbench"}).waitFor()
  await page.locator("#waitHint").filter({hasText:"Stop waiting for game"}).waitFor()
  if(await quick.count())throw Error("Authorization still visible during managed wait")
  await page.locator("#cancelWait").click()
  await page.locator("#system .title").filter({hasText:"Stop requested"}).waitFor()
  if(systemWrites.join(",")!=="cancel-wait")throw Error("Unexpected system action")
  managed=0
  await page.locator("#sessionOwner dd").filter({hasText:"External session"}).waitFor()
  await page.locator("#waitHint").filter({hasText:"cannot stop external sessions"}).waitFor()
  if(await page.locator("#cancelWait").count())throw Error("Cannot cancel external sessions")
  const dialog=page.waitForEvent("dialog")
  const click=page.locator("#system #stop").click()
  const prompt=await dialog
  const message=prompt.message()
  await prompt.dismiss()
  await click
  if(!message.includes("external sessions"))throw Error("Missing exit scope")
  phase=0;launcher=6
  await page.locator("#sessionOwner").waitFor({state:"detached"})
  await page.locator("#stageTab").click()
  mock={connected:true,instance:"fixture",ready:true,training:[]}
  await notice.waitFor({state:"detached"})
  await page.locator('#battle > small[title*="Add an operator"]').waitFor()
  mock={connected:false}
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await blocked("Game running · Offline")
  mock={connected:true,instance:"second",ready:true,training:[]}
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await notice.waitFor({state:"detached",timeout:1800})
  await page.locator("button#status").click()
  await page.locator("#system dd").filter({hasText:"Ready"}).waitFor()
  if(writes)throw Error("Recovery must never replay a command")
  return "Header diagnostics, session recovery and launch guards passed"
}
