async page=>{
 if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Expected local preview")
 page.setDefaultTimeout(5000)
 const requests=[],events=[],tabs=[]
 const listen=res=>{const path=new URL(res.url()).pathname;if(path==="/api/v1/events")events.push({status:res.status(),type:res.headers()["content-type"]?.split(";")[0]});if(path.startsWith("/api/v1/stages/")&&res.frame()===page.mainFrame())requests.push(path.split("/").pop())}
 page.context().on("response",listen)
 try{
 await page.locator("#stageTab").click()
 await page.locator("#quest").waitFor()
 for(const code of ["1-7","0-1","1-7","0-1"]){
   const search=page.locator("#search")
   await page.locator("#toggleResults").waitFor()
   await page.keyboard.press("Control+k")
   await search.fill(code);await search.press("Enter")
   await page.getByRole("heading",{name:/战术地图|关卡地图|Tactical map/}).first().waitFor()
   if(((await page.locator("#quest option:checked").textContent()).split(" ")[0])!==code)throw Error("stage")
 }
 for(let i=0;i<2;i++){
   const pop=page.waitForEvent("popup")
   await page.evaluate(()=>{window.open("/","_blank")})
   const tab=await pop; tabs.push(tab)
   await tab.locator("#status").filter({hasText:"本地在线"}).waitFor({timeout:8000})
   await tab.locator("#quest").waitFor({timeout:8000})
 }
 const statuses=await Promise.all([page,...tabs].map(t=>t.locator("#status").innerText()))
 // The restored draft may start on a third stage. Each tested stage can be cold once.
 if(new Set(requests).size!==requests.length || requests.some(id=>!["hard_17-04","main_01-07","main_00-01"].includes(id)) || statuses.some(text=>text!=="本地在线")) throw Error(JSON.stringify({requests,statuses}))
 if(!events.some(e=>e.type==="application/json") || events.some(e=>e.status!==200))
   throw Error("No heartbeat fallback: "+JSON.stringify(events))
 const resumed=tabs[1].waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/events" &&
   r.headers()["content-type"]?.startsWith("text/event-stream"),{timeout:18000})
 await tabs[0].close()
 await resumed
 return {requests,events,statuses}
 }finally{page.context().off("response",listen);for(const t of tabs)if(!t.isClosed())await t.close()}
}
