// Use an empty isolated preview with a full operator catalog.
async page=>{
  if(new URL(page.url()).hostname!=="127.0.0.1")throw Error("Local preview only")
  page.setDefaultTimeout(6000)
  const el=s=>page.locator(s)
  await el("#stageTab").click()
  await el("#quest").waitFor()
  if(await el("#stageSort").count())throw Error("Unexpected stage sort selector")
  const ids=await el("#quest option").evaluateAll(list=>list.map(o=>o.value).filter(Boolean))
  if(ids.length<2 || new Set(ids).size!==ids.length)throw Error("Stage ID order")
  await el("#selectSquad").click()
  const total=Number((await el("#query").getAttribute("placeholder")).match(/\d+/)[0])
  const pages=Math.ceil(total/50)
  const current=el(".library .head #pages [role=status]")
  if(await el("#pages input").count() || !await el("#prev").isDisabled())throw Error("Page controls")
  const picker=el("#pages select")
  const labels=await picker.locator("option").allTextContents()
  if(labels.join()!==Array.from({length:pages},(_,i)=>i+1).join())throw Error("Page choices")
  if(!await current.evaluate(node=>{
    const box=node.getBoundingClientRect()
    return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===node.nextElementSibling
  }))throw Error("Fraction is not clickable")
  await picker.selectOption({label:String(pages)})
  if(await current.innerText()!==pages+" / "+pages || !await el("#next").isDisabled())throw Error("Jump to last page")
  await el("#prev").click()
  if(await picker.inputValue()!==String(pages-2))throw Error("Previous page did not update picker")
  await picker.selectOption({label:"1"})
  const seen=new Set()
  for(let i=0;i<pages;i++){
    const ids=await el("#cards .card").evaluateAll(nodes=>nodes.map(n=>n.dataset.id))
    if(ids.length!==Math.min(50,total-i*50) || await current.innerText()!==[i+1,pages].join(" / "))throw Error("Incorrect operator page "+(i+1))
    ids.forEach(id=>seen.add(id))
    if(i+1<pages)await el("#next").click()
  }
  if(seen.size!==total || !await el("#next").isDisabled())throw Error("Operator coverage")
  await el("#query").fill("char_222_bpipe")
  if(await picker.count() || !await el("#next").isDisabled() || await current.innerText()!=="1 / 1" || await el("#cards .card").count()!==1)throw Error("Filtered pagination")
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
  await el('[data-id="char_222_bpipe"]').locator(".changeMember").click()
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
  await el('[data-id="char_002_amiya"]').locator(".changeMember").click()
  for(const id of ["char_112_siege","char_103_angel","char_362_saga","char_290_vigna"]){
    await el("#query").fill(id)
    await el('[data-id="'+id+'"]').locator(".changeMember").click()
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
  await el("#operatorSort").selectOption("ascending")
  await page.keyboard.press("Escape")
  await checkOrder()
  await el("#edit-id").selectOption("char_222_bpipe")
  await el("#edit-potential").selectOption("1")
  await checkOrder()
  await el("#edit-elite").selectOption("0")
  await el("#lang").selectOption("en")
  await page.waitForFunction(()=>document.documentElement.lang==="en")
  await checkOrder()
  return expected
}
