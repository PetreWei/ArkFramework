// Fresh isolated workspace with the CN catalog.
async page=>{
  await page.click("#selectStage")
  await page.fill("#search","CH-7")
  await page.press("#search","Enter")
  await page.waitForFunction(()=>document.querySelector("#quest")?.value==="ch_7")
  const expected=["敌方索敌","我方索敌","攻击速度","异常状态","推力与拉力","敌方元素损伤","我方元素损伤"]
  const labels=await page.locator("#quest option").allTextContents()
  if(labels.length!==7||expected.some((name,i)=>labels[i]!=="CH-"+(i+1)+" "+name))throw Error(labels.join())
  const tiles=[]
  for(let i=1;i<=7;i++){
    await page.selectOption("#quest","ch_"+i)
    await page.waitForFunction(id=>document.querySelector("#quest")?.value===id &&
      document.querySelector("#launch:disabled") && document.querySelector(".tile"),"ch_"+i)
    tiles.push(await page.locator(".tile").count())
  }
  await page.reload()
  await page.waitForFunction(()=>document.querySelector("#quest")?.value==="ch_7")
  for(const locale of ["en","ja","ko","zh-TW","zh-CN"]){
    await page.selectOption("#lang",locale)
    await page.waitForFunction(l=>document.documentElement.lang===l,locale)
    if(await page.locator("#quest option").count()!==7)throw Error(locale)
  }
  let command
  const status={connected:true,instance:"fixture",ready:true,trainingGrounds:expected.map((_,i)=>"ch_"+(i+1))}
  await page.route("**/api/v1/battle",route=>{
    if(route.request().method()==="POST")command=route.request().postDataJSON()
    return route.fulfill({json:status})
  })
  await page.reload()
  await page.waitForFunction(()=>document.querySelector("#quest")?.value==="ch_7" &&
    document.querySelector("#launch:enabled"))
  const sent=page.waitForRequest(req=>req.method()==="POST" && req.url().endsWith("/api/v1/battle"))
  await page.click("#launch")
  await sent
  if(command?.stage!=="ch_7"||command.action!=="start"||command.members.length||command.training.length)
    throw Error("Expected an isolated training request")
  return tiles
}
