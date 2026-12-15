// Use an empty isolated preview with a full operator catalog.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(6000)
  const el=s=>page.locator(s)
  await el("#stageTab").click()
  await el("#quest").waitFor()
  const id=await el("#quest").inputValue()
  const codes=()=>el("#quest option").evaluateAll(list=>list.map(o=>o.value))
  const first=await codes()
  await el("#stageSort").selectOption("desc")
  if((await codes())[0]===first[0] || await el("#quest").inputValue()!==id)throw Error("Stage sort")
  await el("#teamTab").click()
  const total=Number(await el(".library h2 small").innerText())
  const pages=Math.ceil(total/50)
  const current=el(".library .head #pageNumber")
  if(await current.inputValue()!=="1" || !await el("#prev").isDisabled())throw Error("Page controls")
  await current.fill(String(pages))
  await current.press("Enter")
  if(await current.inputValue()!==String(pages) || !await el("#next").isDisabled())throw Error("Direct jump to last page")
  await el("#prev").click()
  if(await current.inputValue()!==String(pages-1))throw Error("Previous page")
  for(const value of ["0",String(pages+1),"1.5","invalid",""]){
    await current.fill(value)
    await current.press("Enter")
    if(await current.inputValue()!==String(pages-1))throw Error("Invalid page accepted: "+value)
  }
  await current.fill("1")
  await current.press("Escape")
  if(await current.inputValue()!==String(pages-1))throw Error("Cancel page edit")
  await current.fill("1")
  await current.press("Tab")
  const seen=new Set()
  for(let i=0;i<pages;i++){
    const ids=await el("#cards .card").evaluateAll(nodes=>nodes.map(n=>n.dataset.id))
    if(ids.length!==Math.min(50,total-i*50) || await current.inputValue()!==String(i+1))throw Error("Incorrect operator page "+(i+1))
    ids.forEach(id=>seen.add(id))
    if(i+1<pages)await el("#next").click()
  }
  if(seen.size!==total || !await el("#next").isDisabled())throw Error("Operator coverage")
  await el("#query").fill("char_222_bpipe")
  if(!await current.isDisabled() || await current.inputValue()!=="1" || await el("#cards .card").count()!==1)throw Error("Filtered pagination")
  await el("#query").clear()
  const rank=async()=>"R"+await el("#cards .card").first().getAttribute("data-rarity")
  if(await el("#operatorSort").inputValue()!=="release")throw Error("Default release order")
  const firstOp=()=>el("#cards .card").first().getAttribute("data-id")
  if(await firstOp()!=="char_4152_morphs")throw Error("Newest operator "+await firstOp())
  await el("#operatorSort").selectOption("oldest")
  if(await firstOp()==="char_4152_morphs")throw Error("Reverse release order")
  await el("#stars button").nth(5).click()
  if(await rank()!=="R6")throw Error("Rarity filter")
  await el("#role button").first().click()
  const role=await el("#role button").first().getAttribute("aria-label")
  const badges=el("#cards .card .classBadge")
  if(!await badges.count() || !await badges.evaluateAll((xs,name)=>xs.every(x=>x.getAttribute("aria-label")===name),role))throw Error("Class filter")
  await el(".quickFilters .reset").click()
  await el("#operatorSort").selectOption("rarity")
  if(await rank()!=="R6")throw Error("Descending rarity")
  await el("#operatorSort").selectOption("ascending")
  if(await rank()!=="R1")throw Error("Ascending rarity")
  await el("#query").fill("char_222_bpipe")
  await el('[data-id="char_222_bpipe"]').dblclick()
  const build={elite:"2",level:"90",potential:"6",skill:"3",skillLevel:"10",module:"uniequip_002_bpipe",moduleLevel:"3"}
  for(const [key,value] of Object.entries(build)){
    const actual=await el("#edit-"+key).inputValue()
    if(actual!==value)throw Error(key+" "+actual+" != "+value)
  }
  await el("#query").clear()
  const options=await el("#operatorSort option").evaluateAll(xs=>xs.map(x=>x.value))
  if(options.join()!=="release,oldest,name,nameDesc,rarity,ascending,id,idDesc")throw Error("Operator sort options")
  const firstByOrder={}
  for(const key of options){
    await el("#operatorSort").selectOption(key)
    firstByOrder[key]=await firstOp()
  }
  if(firstByOrder.name!=="char_009_12fce" || firstByOrder.id!=="char_002_amiya")throw Error("Name or ID order")
  for(const [a,b] of [["name","nameDesc"],["id","idDesc"]]){
    if(firstByOrder[a]===firstByOrder[b])throw Error("Direction unchanged: "+a)
  }
  await el("#operatorSort").selectOption("rarity")
  const top=await el("#cards .card").evaluateAll(xs=>xs.slice(0,5).map(x=>x.dataset.id))
  if(top.join()!=="char_427_vigil,char_362_saga,char_222_bpipe,char_4228_closur,char_1045_svash2")throw Error("Rarity tie-breaks "+top)
  await el("#query").fill("char_002_amiya")
  await el('[data-id="char_002_amiya"]').dblclick()
  for(const id of ["char_112_siege","char_103_angel","char_362_saga","char_290_vigna"]){
    await el("#query").fill(id)
    await el('[data-id="'+id+'"]').dblclick()
  }
  const order=()=>el("#edit-id option").evaluateAll(nodes=>nodes.map(n=>n.value))
  const members=await order()
  await el("#query").clear()
  const expected=[]
  for(let i=0;i<pages;i++){
    const ids=await el("#cards .card").evaluateAll(nodes=>nodes.map(n=>n.dataset.id))
    expected.push(...ids.filter(id=>members.includes(id)))
    if(i+1<pages)await el("#next").click()
  }
  if(expected.length!==members.length || expected.join()===members.join())throw Error("Invalid sort fixture")
  const checkOrder=async()=>{
    await el("#sortTeam").click()
    const actual=await order()
    if(actual.join()!==expected.join())throw Error("Squad differs from Rarity ↓: "+actual)
  }
  await checkOrder()
  await el("#operatorSort").selectOption("ascending")
  await el("#edit-id").selectOption("char_222_bpipe")
  await el("#edit-potential").selectOption("1")
  await checkOrder()
  await el("#edit-elite").selectOption("0")
  await el("#lang").selectOption("en")
  await page.waitForFunction(()=>document.documentElement.lang==="en")
  await checkOrder()
  return expected
}
