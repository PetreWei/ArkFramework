// Run only on the isolated English workspace.
async page=>{
  const field={unitsComplete:true,tiles:[
    {x:1,y:4,terrain:"RANGED",occupied:false},{x:2,y:4,terrain:"RANGED",occupied:true},
    {x:1,y:3,terrain:"MELEE",occupied:false},{x:3,y:4,terrain:"RANGED",occupied:false,deployable:false}
  ],hud:{dp:6,slots:0},cardsComplete:true,cards:[
    {id:"char_002_amiya",uid:30,cost:18,status:"cost",visible:true,inHand:true}
  ],token:12,frame:101,speed:1,units:[
    {id:"char_222_bpipe",instance:2,x:2,y:3,hp:.75,enemy:false,sp:12,maxSp:40,range:[[2,3],[3,3]]},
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
    return route.fulfill({json:{field,training:[{id:"char_002_amiya",elite:2,skill:3,skillLevel:10},{id:"char_222_bpipe",level:90,elite:2,potential:6,skill:3,skillLevel:10,module:"",moduleLevel:0}],instance:"fixture",owned:true,phase:2,stage:"main_00-01",connected:true}})
  })
  await page.getByRole("button",{name:"Live",exact:true}).click()
  const panel=page.locator(".liveField")
  await panel.locator("svg title").first().waitFor({state:"attached"})
  await panel.locator('.liveCard[title*="DP −12"][title*="Deployment limit reached"]').waitFor()
  await panel.locator(".liveCard").click()
  const preview=panel.locator(".previewInfo")
  await preview.getByText("Candidate tiles 1").waitFor({timeout:5000})
  await panel.locator('.previewTile[aria-label="E2"]').click()
  const area=()=>panel.locator(".previewRange").evaluateAll(nodes=>nodes.map(n=>n.parentElement.getAttribute("transform")).join())
  const right=await area()
  await preview.getByRole("button",{name:"Rotate"}).click()
  const down=await area()
  if(!right||!down||right===down)throw Error("Live preview rotation")
  await preview.getByRole("button",{name:"Skill range"}).click()
  if(await area()===down)throw Error("Live skill preview")
  field.tiles[0].occupied=true
  field.frame++
  await preview.getByText("Candidate tiles 0").waitFor({timeout:5000})
  if(await area())throw Error("Stale preview after tile occupation")
  field.unitsComplete=false
  field.frame++
  await preview.getByText("Incomplete placement data").waitFor({timeout:5000})
  field.unitsComplete=true
  field.cards=[]
  field.frame++
  await preview.waitFor({state:"detached",timeout:5000})
  if(commands.length)throw Error("Preview issued a game command")
  const titles=await panel.locator("svg title").allTextContents()
  if(!titles[0].startsWith("D3")||!titles[0].endsWith("75%")||!titles[1].startsWith("C4"))throw Error(String(titles))
  await panel.getByText("SP 12 / 40").click()
  if(await panel.locator('rect[fill="#93642c"]').count()!==2)throw Error("Attack tiles")
  await panel.getByText("≈ 27–28s").waitFor()
  field.events=[{sequence:1,kind:"skill",instance:2,id:"char_222_bpipe",enemy:false,frame:field.frame,from:1,to:0},
    {sequence:2,kind:"state",instance:2,id:"char_222_bpipe",enemy:false,frame:field.frame,from:4,to:5},
    {sequence:5,kind:"state",instance:11,id:"enemy_test",enemy:true,frame:field.frame,from:1,to:9,cell:{x:5,y:3,frame:1}},
    {sequence:3,kind:"shift",instance:9,id:"enemy_test",enemy:true,frame:field.frame,origin:{x:5,y:3,frame:1},cell:{x:5,y:2,hole:true,frame:2}},
    {sequence:4,kind:"disappear",instance:9,id:"enemy_test",enemy:true,frame:field.frame,lastState:9,cell:{x:5,y:2,hole:true,frame:2}}]
  Object.assign(field.units[0],{stateId:5,stateSince:field.frame+1,effects:["stun","cold"],currentHp:750,maximumHp:1000,displayedShield:42})
  field.frame++
  await panel.locator(".stateId").filter({hasText:"Stun #5"}).waitFor({timeout:5000})
  await panel.locator(".stateLog summary").click()
  await panel.getByText("Skill → Stun").waitFor({timeout:5000})
  await panel.locator(".stateLog").getByText("Last seen Unbalanced",{exact:false}).waitFor({timeout:5000})
  await panel.locator(".stateLog select").selectOption("shift")
  await panel.getByText("Moving → Unbalanced · D6").waitFor({timeout:5000})
  await panel.locator(".stateLog").getByText("Last seen Unbalanced",{exact:false}).waitFor({timeout:5000})
  await panel.getByText("D6 → C6 · Hole").waitFor({timeout:5000})
  await panel.locator(".stateLog select").selectOption("skill")
  await panel.locator(".stateLog p").filter({hasText:"Skill ended"}).waitFor({timeout:5000})
  await panel.getByText("Skill → Stun").waitFor({state:"hidden",timeout:5000})
  await panel.locator(".stateLog select").selectOption("")
  await panel.getByText("HP 750 / 1000",{exact:true}).waitFor({timeout:5000})
  await panel.getByText("Displayed shield 42").waitFor({timeout:5000})
  await panel.locator(".effect").filter({hasText:"Stun"}).waitFor({timeout:5000})
  field.frame+=15
  await panel.locator(".effect").filter({hasText:"Cold"}).getByText("Observed 0.5s").waitFor({timeout:5000})
  delete field.units[0].effects
  delete field.units[0].displayedShield
  field.frame++
  await panel.locator(".effectBadge").waitFor({state:"detached",timeout:5000})
  await panel.getByText("Possible ground blocks 0").waitFor()
  if(await panel.locator(".contact").count())throw Error("False contact")
  field.units[1].y=3
  field.frame++
  await panel.getByText("Enemies in range on other tiles 1").waitFor()
  await panel.getByText("Possible ground blocks 1").waitFor()
  await panel.locator(".unit").nth(1).click()
  await panel.getByText("C4 → D4").waitFor()
  Object.assign(field.units[1],{xy:[3.1,3],trail:[[field.frame,3,3],[field.frame+1,3.1,3]]})
  field.frame++
  await panel.getByText("X 3.100 · Y 3.000").waitFor({timeout:5000})
  if(!(await panel.locator(".positionXY").getAttribute("title")).includes("3.000, 3.000"))throw Error("Missing position history")
  await panel.getByText("Measured speed 3.000").waitFor({timeout:5000})
  await panel.locator(".footTrail").waitFor({state:"attached",timeout:5000})
  delete field.units[1].xy
  delete field.units[1].trail
  field.units[1].x=2
  field.frame++
  await panel.getByText("Same tile 1").waitFor()
  field.units[0].blockUsed=2
  Object.assign(field.units[1],{blocked:true,blocker:2,blockDemand:2,x:3})
  field.frame++
  await panel.locator(".blockLink").filter({hasText:"Blocked by"}).click({timeout:5000})
  await panel.getByText("Block used 2").waitFor()
  if(await panel.locator(".blockPartner").count()!==1)throw Error("Missing blocker link")
  await panel.locator(".blockLink").filter({hasText:"Blocking"}).click()
  field.units[1].blocker=42
  field.frame++
  await panel.getByText("Blocked, source unknown").waitFor()
  field.units[1].blocked=false
  field.frame++
  await panel.getByText("Unblocked",{exact:true}).waitFor()
  if(await panel.locator(".blockPartner").count())throw Error("Stale blocker")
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
