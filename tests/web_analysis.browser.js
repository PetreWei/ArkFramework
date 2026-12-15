async page=>{
// Run with playwright-cli run-code --filename=tests/web_analysis.browser.js
// on a fresh, isolated Chinese workbench tab. Both data endpoints are mocked.
if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Expected local preview")
const squad={stage:"main_00-01",label:"0-1",members:[{id:"char_222_bpipe",elite:2,level:90,potential:6,skill:1,skillLevel:10,module:"uniequip_002_bpipe",moduleLevel:3}]}
const battle=(n,ended=false)=>({battle:1,available:true,code:"0-1",stage:squad.stage,elapsed:20,ended,squad,time:1700000000000+n,partial:n===500,hud:{life:19,dp:40,remaining:8,slots:4,enemyTotal:11,loggerKills:0,estimatedKills:2,estimatedLeaks:1},recent:120,series:[[2,n],[3,250]],rows:[{id:"char_222_bpipe",actual:n,types:[n,0,0,0]},{id:"char_124_kroos",actual:250,types:[250,0,0,0]}]})
let n=750,end=false,items=[battle(750,true),battle(500,true)]
const get=(name)=>page.getByRole("button",{name,exact:true})
await page.route("**/api/v1/battle",route=>route.fulfill({json:{connected:true,instance:"test",ready:end,owned:!end,phase:end?0:2,damage:battle(n,end)}}))
await page.route("**/api/v1/history",route=>route.fulfill({json:items}))
await get("实时战斗").click()
const live=page.locator("#analysis")
await live.getByText("3 / 11",{exact:true}).waitFor({timeout:7000})
await live.getByText("75.00%",{exact:true}).waitFor({timeout:7000})
await get("伤害").click()
const first=live.locator("tbody tr").first()
if(!(await first.innerText()).includes("克洛丝")) throw Error("sort")
n=2250
await live.getByText("90.00%",{exact:true}).waitFor({timeout:4000})
if(!(await first.innerText()).includes("克洛丝")) throw Error("sort lost")
end=true
await page.getByRole("heading",{name:/上次战斗/}).waitFor({timeout:4000})
const final=await live.locator(".metrics").innerText()
await get("战斗记录").click()
const compare=page.getByLabel("对比场次")
await compare.selectOption("1700000000500",{timeout:4000})
await page.locator("#compare.paired").waitFor({timeout:3000})
const panels=page.locator("#compare section")
await panels.first().getByText("3 / 11",{exact:true}).waitFor({timeout:3000})
if(await panels.last().getByText("击杀 · 估算",{exact:true}).count())throw Error("Partial data estimated")
await panels.last().getByText("剩余敌人",{exact:true}).waitFor({timeout:3000})
items.unshift(battle(1000,true))
await get("刷新").click()
await page.locator("#compare select").first().getByText(/1,250/).waitFor({state:"attached",timeout:3000})
const ids=await page.locator("#compare select").evaluateAll(els=>els.map(el=>el.value))
if(ids.join()!=="1700000000750,1700000000500")throw Error(ids.join())
await get("编队").click()
await get("战斗记录").click()
await page.locator("#compare.paired").waitFor({timeout:3000})
if(await compare.inputValue()!==ids[1])throw Error("selection lost")
await get("载入编队").first().click()
await page.getByRole("button",{name:"1 风笛",exact:true}).waitFor({timeout:3000})
const level=await page.locator("#edit-level").inputValue()
const module=await page.locator("#edit-module").inputValue()
if(level!=="90" || module!=="uniequip_002_bpipe")throw Error("restore failed")
return {final,ids,level,module}
}
