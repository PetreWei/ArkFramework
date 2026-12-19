import assert from "node:assert/strict"
import {randomUUID} from "node:crypto"
import {symlinkSync,unlinkSync} from "node:fs"
import {join} from "node:path"
import {chromium} from "playwright"
import {isolated,client} from "../web/fixture.mjs"

await isolated(async(root,launch)=>{
  const data=join(root,"data")
  symlinkSync(process.argv[4],data,"junction")
  let browser
  try{
    const host=await client(launch("single-"+randomUUID()))
    browser=await chromium.launch({executablePath:process.env.ARK_CHROMIUM || undefined})
    const page=await browser.newPage()
    page.setDefaultTimeout(8000)
    const check=async name=>{
      const icon=page.locator(`link[rel="icon"][data-current="${name}"]`)
      await icon.evaluate(async el=>{
        if(el.href!==el.dataset[el.dataset.current])throw Error("Wrong badge asset")
        const image=new Image()
        image.src=el.href
        await image.decode()
      })
    }
    await page.goto(host.url.href)
    await check("offline")
    // Simulate hidden visibility without freezing the browser's network stack.
    await page.evaluate(()=>{
      Object.defineProperty(document,"hidden",{value:true,configurable:true})
      document.dispatchEvent(new Event("visibilitychange"))
    })
    const status=launch("status-fixture")
    assert.equal(await status.line(),"ready")
    for(const [step,name] of Object.entries({wait:"waiting",load:"busy",error:"error",restart:"attention",connect:"connected"})){
      status.stdin.write(step+"\n")
      assert.equal(await status.line(),"ok")
      await check(name)
    }
    const extra=await host.request("events")
    try{
      assert.deepEqual(await host.call("events?fallback=1&badge=1"),{changed:false,badge:"connected"})
    }finally{await extra.body.cancel()}
    status.stdin.end()
    await status.ok()
    await check("offline")
  }finally{
    await browser?.close()
    unlinkSync(data)
  }
})
