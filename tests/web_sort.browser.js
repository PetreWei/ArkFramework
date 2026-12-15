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
  await el("#showSquad").click()
  const rank=()=>el("#cards em").first().innerText()
  if(await el("#operatorSort").inputValue()!=="id")throw Error("Default ID order")
  await el("#operatorSort").selectOption("rarity")
  if(await rank()!=="R6")throw Error("Descending rarity")
  await el("#operatorSort").selectOption("ascending")
  if(await rank()!=="R1")throw Error("Ascending rarity")
  await el("#query").fill("char_222_bpipe")
  await el('[data-id="char_222_bpipe"]').click()
  const build={elite:"2",level:"90",potential:"6",skill:"3",skillLevel:"10",module:"uniequip_002_bpipe",moduleLevel:"3"}
  for(const [key,value] of Object.entries(build)){
    const actual=await el("#edit-"+key).inputValue()
    if(actual!==value)throw Error(key+" "+actual+" != "+value)
  }
  await el("#query").clear()
  await el("#operatorSort").selectOption("squad")
  if(await el("#cards .card").first().getAttribute("data-id")!== "char_222_bpipe")throw Error("Squad sort")
  await el("#query").fill("char_002_amiya")
  await el('[data-id="char_002_amiya"]').click()
  await el("#sortTeam").click()
  if(!(await el("#slots .slot").first().getAttribute("aria-label")).includes("阿米娅"))throw Error("Team order")
  await el("#newSlot").click()
  await page.waitForFunction(()=>document.querySelector("#squadSlot")?.value==="5")
  return build
}
