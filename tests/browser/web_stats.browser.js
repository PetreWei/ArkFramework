// Isolated preview with a full CN catalog and an empty squad.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(6000)
  const el=s=>page.locator(s)
  const add=async id=>{
    await el("#selectSquad").click()
    await el("#query").fill(id)
    await el('[data-id="'+id+'"]').locator(".changeMember").click()
    await page.keyboard.press("Escape")
  }
  const edit=(k,v)=>el("#edit-"+k).selectOption(String(v))
  const stats=el(".operatorStats .stat")
  const check=async expected=>{
    const actual=await stats.allTextContents()
    if(actual.join()!==expected)throw Error(actual+" != "+expected)
  }
  await add("char_311_mudrok")
  await edit("elite",0)
  await edit("potential",1)
  if(await el("#edit-trust").inputValue()!=="200")throw Error("Default trust")
  await check("2707,515,407,10,70s,32,2,1.6s")
  await edit("trust",100)
  await check("2707,515,407,10,70s,32,2,1.6s")
  await edit("trust",2)
  await check("2217,515,348,10,70s,32,2,1.6s")
  await edit("trust",0)
  await check("2207,515,347,10,70s,32,2,1.6s")
  await edit("level",1)
  await check("1677,370,229,10,70s,32,2,1.6s")
  await edit("potential",6)
  await check("1677,370,258,10,66s,30,2,1.6s")
  await add("char_222_bpipe")
  await check("2664,769,382,0,70s,11,1,1s")
  await edit("trust",0)
  await check("2664,684,382,0,70s,11,1,1s")
  await edit("moduleLevel",1)
  await check("2634,661,382,0,70s,11,1,1s")
  await edit("module","")
  await check("2484,611,382,0,70s,11,1,1s")
  await edit("level",45)
  await check("2107,563,347,0,70s,11,1,1s")
  await add("char_110_deepcl")
  await edit("trust",0)
  await edit("elite",0)
  await check("638,259,77,10,60s,6,1,1.48s")
  await edit("potential",1)
  await check("638,259,77,10,70s,8,1,1.6s")
  await edit("id","char_311_mudrok")
  await check("1677,370,258,10,66s,30,2,1.6s")
  for(const lang of ["zh-CN","zh-TW","ja","ko","en"]){
    await el("#lang").selectOption(lang)
    await page.waitForFunction(code=>document.documentElement.lang===code,lang)
    const labels=await stats.evaluateAll(nodes=>nodes.map(n=>n.title))
    if(new Set(labels).size!==8 || labels.includes(""))throw Error("Missing tooltip "+lang)
  }
  const sizes=[]
  for(const [width,height] of [[1920,1080],[1280,720],[960,720],[390,800]]){
    await page.setViewportSize({width,height})
    const row=await stats.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top))
    if(new Set(row).size!==1 || row[0]>=(await el("#edit-id").boundingBox()).y)throw Error("Stat row "+width)
    const bounds=await el(".statPanel").evaluate(node=>[node.scrollWidth-node.clientWidth,Math.round(node.getBoundingClientRect().bottom-innerHeight),node.clientHeight])
    if(bounds[0]>1)throw Error("Stat overflow "+width)
    sizes.push([width,...bounds])
  }
  return sizes
}
