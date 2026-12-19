async page=>{
// Run with playwright-cli run-code --filename=tests/browser/web_analysis.browser.js
// on a fresh, isolated Chinese workbench tab. Both data endpoints are mocked.
if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Expected local preview")
const squad={stage:"main_00-01",label:"0-1",members:[{id:"char_222_bpipe",elite:2,level:90,potential:6,skill:1,skillLevel:10,module:"uniequip_002_bpipe",moduleLevel:3}]}
const battle=(n,ended=false)=>({battle:1,available:true,code:"0-1",stage:squad.stage,elapsed:20,ended,squad,time:1700000000000+n,partial:n===500,hud:{life:19,dp:40,remaining:8,slots:4,enemyTotal:11,loggerKills:0,...(ended ? {estimatedKills:2,estimatedLeaks:1} : {countedKills:2,countedLeaks:1})},recent:120,operatorSeries:{char_222_bpipe:[[2,n]]},timeline:[[0,10,20,0,0],[2,12,19,2,1]],series:[[2,n],[3,250]],rows:[{id:"char_222_bpipe",actual:n,types:[n,0,0,0]},{id:"char_124_kroos",actual:250,types:[250,0,0,0]}]})
let n=750,end=false,items=[battle(750,true),battle(500,true)]
const get=(name)=>page.getByRole("button",{name,exact:true})
await page.route("**/api/v1/battle",route=>route.fulfill({json:{connected:true,instance:"test",ready:end,owned:!end,phase:end?0:2,damage:battle(n,end)}}))
await page.route("**/api/v1/history",route=>route.fulfill({json:items}))
await get("实时").click()
const live=page.locator("#analysis")
await live.getByText("3 / 11",{exact:true}).waitFor({timeout:7000})
for (const label of ["有效击杀","有效漏怪"])
  await live.getByText(label,{exact:true}).waitFor({timeout:3000})
if(await live.getByText(/估算/).count())throw Error("Unexpected estimate")
await live.getByText("75.00%",{exact:true}).waitFor({timeout:7000})
const opened=page.waitForEvent("popup",{timeout:5000})
await get("独立统计窗口").click()
const monitor=await opened
try {
  await monitor.locator("#analysis").waitFor({timeout:7000})
  if(await monitor.locator("nav,#stop,#endBattle").count())throw Error("Monitor controls visible")
} finally {await monitor.close()}
await live.getByLabel("伤害来源").selectOption("char_222_bpipe")
await live.locator(".eventLog").waitFor()
await live.locator(".eventLog button").last().click()
for (const format of ["PNG","CSV","JSON"]) {
  const download=page.waitForEvent("download",{timeout:5000})
  await get("导出 "+format).click()
  const file=await download
  if(!file.suggestedFilename().endsWith("."+format.toLowerCase())||await file.failure())throw Error(format)
}
await get("伤害").click()
const first=live.locator("tbody tr").first()
if(!(await first.innerText()).includes("克洛丝")) throw Error("sort")
n=2250
await live.getByText("90.00%",{exact:true}).waitFor({timeout:4000})
if(!(await first.innerText()).includes("克洛丝")) throw Error("sort lost")
end=true
await page.getByRole("heading",{name:/上次战斗/}).waitFor({timeout:4000})
const final=await live.locator(".metrics").innerText()
await get("记录").click()
const compare=page.getByLabel("对比场次")
await compare.selectOption("1700000000500",{timeout:4000})
await page.locator("#compare.paired").waitFor({timeout:3000})
await page.getByRole("img",{name:"同轴 DPS 对比"}).waitFor({timeout:3000})
const panels=page.locator("#compare section")
await panels.first().getByText("3 / 11",{exact:true}).waitFor({timeout:3000})
await panels.first().getByText("击杀 · 估算",{exact:true}).waitFor({timeout:3000})
if(await panels.last().getByText("击杀 · 估算",{exact:true}).count())throw Error("Partial data estimated")
await panels.last().getByText("剩余敌人",{exact:true}).waitFor({timeout:3000})
items.unshift(battle(1000,true))
await get("刷新").click()
await page.locator("#compare section > select").first().getByText(/1,250/).waitFor({state:"attached",timeout:3000})
const ids=await page.locator("#compare section > select").evaluateAll(els=>els.map(el=>el.value))
if(ids.join()!=="1700000000750,1700000000500")throw Error(ids.join())
await page.click("#stageTab")
await get("记录").click()
await page.locator("#compare.paired").waitFor({timeout:3000})
if(await compare.inputValue()!==ids[1])throw Error("selection lost")
await page.locator(".retry").first().click()
await page.locator("#slots .filled").first().waitFor({timeout:3000})
const level=await page.locator("#edit-level").inputValue()
const module=await page.locator("#edit-module").inputValue()
if(level!=="90" || module!=="uniequip_002_bpipe")throw Error("restore failed")
return {final,ids,level,module}
}
