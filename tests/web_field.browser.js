// Run only on the isolated English workspace.
async page=>{
  const field={hud:{dp:6,slots:0},cardsComplete:true,cards:[
    {id:"char_002_amiya",uid:30,cost:18,status:"cost",visible:true,inHand:true}
  ],token:12,frame:101,speed:1,units:[
    {id:"char_222_bpipe",x:2,y:3,hp:.75,enemy:false,sp:12,maxSp:40,range:[[2,3],[3,3]]},
    {id:"enemy_1007_slime",instance:9,x:3,y:2,hp:.4,enemy:true}
  ]}
  const commands=[]
  await page.route("**/api/v1/battle",route=>{
    if(route.request().method()==="POST"){
      const {instance,token,command,action}=route.request().postDataJSON()
      if(instance!=="fixture"||token!==12||action!=="control")throw Error("Wrong trial")
      commands.push(command)
      if(command==="step")field.frame++
      else field.speed=+command
    }
    return route.fulfill({json:{field,training:[{id:"char_222_bpipe",level:90,elite:2,potential:6,skill:3,skillLevel:10,module:"",moduleLevel:0}],instance:"fixture",owned:true,phase:2,stage:"main_00-01",connected:true}})
  })
  await page.getByRole("button",{name:"Live",exact:true}).click()
  const panel=page.locator(".liveField")
  await panel.locator("svg title").first().waitFor({state:"attached"})
  await panel.locator('.liveCard[title*="DP −12"][title*="Deployment limit reached"]').waitFor()
  const titles=await panel.locator("svg title").allTextContents()
  if(!titles[0].startsWith("D3")||!titles[0].endsWith("75%")||!titles[1].startsWith("C4"))throw Error(String(titles))
  await panel.getByText("SP 12 / 40").click()
  if(await panel.locator('rect[fill="#93642c"]').count()!==2)throw Error("Attack tiles")
  await panel.getByText("≈ 27–28s").waitFor()
  await panel.getByText("Possible ground blocks 0").waitFor()
  if(await panel.locator(".contact").count())throw Error("False contact")
  field.units[1].y=3
  field.frame++
  await panel.getByText("Enemies in range on other tiles 1").waitFor()
  await panel.getByText("Possible ground blocks 1").waitFor()
  await panel.locator(".unit").nth(1).click()
  await panel.getByText("C4 → D4").waitFor()
  field.units[1].x=2
  field.frame++
  await panel.getByText("Same tile 1").waitFor()
  await panel.getByRole("button",{name:"Shortcuts"}).click()
  await panel.locator("#liveKeys input").first().press("K")
  await page.keyboard.press("Escape")
  await page.keyboard.press("k")
  await panel.getByRole("button",{name:"Pause",exact:true}).and(panel.locator("[aria-pressed=true]")).waitFor()
  await page.keyboard.press("k")
  await panel.locator("button[aria-pressed=true]").filter({hasText:/^1×$/}).waitFor()
  for(const name of ["Pause","Step","4×"])await panel.getByRole("button",{name,exact:true}).click()
  await panel.locator("button[aria-pressed=true]").filter({hasText:"4×"}).waitFor()
  if(commands.join()!=="0,1,0,step,4")throw Error(String(commands))
  return "Live coordinates, HP, controls and trial identity passed"
}
