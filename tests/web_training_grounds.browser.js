// Fresh isolated workspace with the CN catalog.
async page=>{
  await page.selectOption("#categories","TRAINING")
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
  return tiles
}
