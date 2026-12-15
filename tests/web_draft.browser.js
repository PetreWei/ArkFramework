// After web_analysis.browser.js, star 0-1 and return to Squad in the isolated
// preview. Restart the preview on the same data root and run this in a fresh tab.
async page=>{
if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Expected local preview")
page.setDefaultTimeout(4000)
const level=await page.locator("#edit-level").inputValue(),mod=await page.locator("#edit-module").inputValue()
if(level!=="90"||mod!=="uniequip_002_bpipe")throw Error("training")
const next=page.waitForEvent("popup")
await page.evaluate(()=>{window.open("/","_blank")})
const stale=await next
try{
 await stale.locator("#edit-level").waitFor({timeout:5000})
 const saved=page.waitForResponse(r=>r.url().endsWith("/draft")&&r.status()===204)
 await page.locator("#stageTab").click();await saved
 const stage=await page.locator(".pick b").innerText()
 await page.locator("#search").fill("0-1")
 const star=await page.getByRole("button",{name:/^收藏 0-1 /}).first().getAttribute("aria-pressed")
 if(stage!=="0-1"||star!=="true")throw Error("stage or star")
 await stale.locator("#systemTab").click({timeout:4000})
 await stale.locator(".draft-warning").waitFor({timeout:4000})
 return {level,mod,stage,star,warning:await stale.locator(".draft-warning").innerText()}
}finally{await stale.close()}
}
