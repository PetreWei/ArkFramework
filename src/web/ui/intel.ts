import {framesPerSecond} from "./combatMath.ts"

export interface Cell {key:string; terrain:string}
export type Point = [number,number]
export interface Enemy {
  id:string; name:string; rank:string; level:number
  hp:string; attack:string; defense:string; resist:string; speed:string
  count:number; branchCount:number; modified:boolean
}
export interface Spawn {
  wave:number; fragment:number; enemy:number; route:number; count:number
  waveDelay:number; fragmentDelay:number; delay:number; interval:number
  conditional:boolean; branch:string
}
export interface Intel {
  waves:number; total:number; branchCount:number; conditional:number
  cells:Cell[][]; routes:Point[][]; enemies:Enemy[]; events:Spawn[]
}

export function coordName(row:number,col:number) {
  if(!Number.isSafeInteger(row)||!Number.isSafeInteger(col)||row<0||col<0)return "—"
  let label=""
  for(let n=row+1;n;n=Math.floor((n-1)/26))
    label=String.fromCharCode(65+(n-1)%26)+label
  return label+(col+1)
}
const positions=["NONE","MELEE","RANGED","ALL"]
function deploymentType(cell:Cell,info:TacticalData|undefined,x:number,y:number){
  const code=info?.deployment?.[y]?.[x]
  return positions[Number(code)]??(positions.includes(cell.terrain)?cell.terrain:"NONE")
}

export function placementIssue(data:Intel,info:TacticalData|undefined,ranges:RangeTable|undefined,
  units:Record<string,{x:number;y:number}>,id:string,x:number,y:number,cap=info?.stats?.characterLimit,observedType?:string){
  const cell=data.cells[y]?.[x],unit=ranges?.units[id]
  if(!cell||!unit||info?.excluded.includes(id))return "restricted"
  const row=data.cells.length-1-y
  if(info?.devices?.[x+","+row]||Object.entries(units).some(([k,p])=>k!==id&&p.x===x&&p.y===y))return "occupied"
  const type=observedType??deploymentType(cell,info,x,y)
  if(type==="NONE"||info?.blocked.some(([a,b])=>a===x&&b===row))return "restricted"
  if(type!=="ALL"&&type!==unit.position&&unit.position!=="ALL")return "position"
  if(cap&&cap>0&&Object.keys(units).length+(units[id]?0:1)>cap)return "limit"
}

// The board is top-down. Runtime tile and unit coordinates start at the bottom.
// A preview only describes geometry. Hand cost, cooldown and slots stay separate.
export function deploymentCandidates(data:Intel,info:TacticalData|undefined,ranges:RangeTable|undefined,id:string,
  field:{unitsComplete?:boolean;units:{x:number;y:number;enemy:boolean}[]
    tiles?:{x:number;y:number;occupied?:boolean;deployable?:boolean;observed?:boolean;terrain?:string}[]}){
  const result=new Set<string>()
  const position=ranges?.units[id]?.position
  if(!info||!position||!["MELEE","RANGED","ALL"].includes(position)||field.unitsComplete!==true||!field.tiles?.length)return
  const occupied=new Set(field.units.filter(u=>!u.enemy).map(u=>u.x+","+u.y))
  for(const tile of field.tiles){
    const {x,y}=tile
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||tile.occupied!==false||
      tile.deployable===false||tile.terrain==="NONE"||occupied.has(x+","+y))continue
    const row=data.cells.length-1-y
    if(!placementIssue(data,info,ranges,{},id,x,row,0,tile.observed?tile.terrain:undefined))result.add(coordName(y,x))
  }
  return result
}

export function tiles(cells:Cell[][],info?:TacticalData) {
  return cells.flatMap((row,y)=>row.map((c,x)=>{
    const entry=c.key.startsWith("tile_start")||c.key==="tile_flystart"
    const goal=c.key==="tile_end"
    const bottom=cells.length-1-y
    const params=info?.tileParams?.[x+","+bottom]
    const device=info?.devices?.[x+","+bottom]
    const blocked=info?.blocked.some(([a,b])=>a===x&&b===bottom)
    const water=/^tile_(deepwater|water|icemist)/.test(c.key)
    const pit=/^tile_(hole|blackhole)/.test(c.key)
    const portal=/^tile_(tunel|tunnel|teleport)/.test(c.key)
    const hazard=/^tile_(hole|lava|volcano|burn|corrosion|poison|infection|icemist|deepwater|water|blackhole)/.test(c.key)
    const terrain=deploymentType(c,info,x,y)
    const mobility=info?.mobility?.[y]?.[x]
    const height=info?.heights?.[y]?.[x]
    const wall=height===undefined?c.key==="tile_wall":height==="1"
    const fill=entry?"#833a38":goal?"#20558b":c.key==="tile_forbidden"?"#1b2731":pit?"#090f17":portal?"#51426a":water?"#245369":hazard?"#673e32":wall?"#647582":"#344450"
    const stroke=entry?"#ff7868":goal?"#6ebaff":wall?"#95a6b1":"#4b606d"
    const label=coordName(bottom,x)
    const description=label+" ("+x+", "+bottom+") "+c.key.replace(/^tile_/,"")
    return {x,y,label,key:c.key.replace(/^tile_/,""),terrain,mobility,height,entry,goal,wall,fill,stroke,description,params,device,blocked,hazard,water,pit,portal,
      hatch:!!device||blocked||terrain==="NONE"}
  }))
}
export function checkpoints(intel:Intel,index:number):Point[] {
  const event=intel.events[index]
  if(!event || event.branch || event.route<0)return []
  return (intel.routes[event.route]||[]).map(([x,y])=>[x*50+24,(intel.cells.length-1-y)*50+24])
}
export function viewport(width:number,height:number,scale:number,x:number,y:number) {
  const zoom=Math.max(1,Math.min(4,scale))
  const clamp=(n:number,size:number)=>Math.sign(n)*Math.min(Math.abs(n),size*(zoom-1)/2)
  return {zoom,x:clamp(x,width)||0,y:clamp(y,height)||0}
}
interface Fragment {
  key:string
  first:Spawn
  indexes:number[]
  duration:number
}
export function fragments(events:Spawn[],filter:number) {
  const groups=new Map<string,Fragment>()
  events.forEach((event,index)=>{
    if(filter>=0&&event.enemy!==filter)return
    const key=JSON.stringify([event.branch||"",event.wave,event.fragment])
    const group=groups.get(key)??{key,first:event,indexes:[] as number[],duration:5}
    group.indexes.push(index)
    const last=event.delay+Math.max(0,event.count-1)*event.interval
    group.duration=Math.max(group.duration,Math.ceil(last/5)*5)
    groups.set(key,group)
  })
  return [...groups.values()]
}
// Limit SVG/DOM work for large formations but always show the first and last spawn.
export function markers(event:Spawn,duration:number) {
  const size=Math.min(80,Math.max(0,event.count))
  return Array.from({length:size},(_,i)=>{
    const k=size===1?0:Math.round(i*(event.count-1)/(size-1))
    return 100*(event.delay+k*event.interval)/duration
  })
}

export function spawnOffset(event:Spawn,ordinal:number){
  const k=Math.max(0,Math.min(event.count-1,ordinal))
  return Math.round((event.delay+k*event.interval)*1000)/1000
}

export type RouteInfo={mode:string;start:Point;end:Point;spawnOffset?:Point;steps:[string|number,Point|number,Point?][];diagonal:boolean}
export interface FragmentTiming {
  waveOffset?:number
  start:number
  gates:number
  barrier?:boolean
  clear?:number
  groups?:[string,number,number,string|null,string|null,number|null,string|null][]
}
export type Schedule=Record<string,FragmentTiming>

export function timingFor(schedule:Schedule|undefined,spawn:Spawn){
  return spawn.branch?undefined:schedule?.[spawn.wave+":"+spawn.fragment]
}

export function clockLabel(timing:FragmentTiming|undefined,offset:number){
  const seconds=Math.round(((timing?.start??0)+offset)*1000)/1000
  return (timing?"≈":"+")+seconds+"s"+(timing?.gates?" + Δ":"")
}

export type BriefingEntry={
  phase:"before"|"during"|"after";key:string;files:Record<string,string>
  wave?:number;fragment?:number;delay?:number
}
export type TacticalData={
  briefings?:BriefingEntry[]
  id:string;walk:string[];blocked:Point[];routes:(RouteInfo|null)[];excluded:string[]
  runes?:[string,Record<string,string|number>][]
  tileParams?:Record<string,Record<string,string|number>>
  timeline?:Schedule
  extraRoutes?:(RouteInfo|null)[]
  deployment?:string[];mobility?:string[];heights?:string[];devices?:Record<string,string>;enemies?:Record<string,EnemyDetails>
  stats:Record<string,number>;notes:Record<string,string>
}
export interface EnemyDetails {
  applyWay?:string
  motion?:string
  damage?:string[]
  notCountInTotal?:boolean
  values:Record<string,number>
  immune:string[]
  changes:Record<string,[number|boolean|string,number|boolean|string]>
}
// Database radius is in tiles. Only draw explicit ranged attacks.
export function excludedSpawns(enemies:Pick<Enemy,"id"|"count">[],details?:Record<string,EnemyDetails>){
  return enemies.reduce((sum,e)=>sum+(details?.[e.id]?.notCountInTotal?e.count:0),0)
}

export function enemyRadius(profile?:EnemyDetails){
  if(!profile||!["RANGED","ALL"].includes(profile.applyWay??""))return 0
  const r=profile.values.rangeRadius
  return Number.isFinite(r)&&r>0?r*50:0
}
type Bonus=[elite:number,level:number,potential:number,squad:number,self:number]
type Charge=[initial:number|null,cost:number,recovery:string|number,rate:number,duration?:number|null,activation?:string,charges?:number]
export interface TimingData {
  source:string
  tokens?:Record<string,[string[],(string|null)[]]>
  base:Bonus[]
  upgrades:Record<string,Bonus[][]>
  skills:Record<string,(Charge|null)[][]>
}
type BuildGate={elite:number;level:number;potential:number;module:string;moduleLevel:number}
export function vanguardBonus(data:TimingData,source?:BuildGate){
  if(!source)return
  function active(rows:Bonus[]){
    return rows.filter(([elite,level,potential])=>source!.potential>=potential&&
      (source!.elite>elite||source!.elite===elite&&source!.level>=level))
      .sort((a,b)=>b[0]-a[0]||b[1]-a[1]||b[2]-a[2])[0]
  }
  return active(data.upgrades[source.module]?.[source.moduleLevel-1]??[])??active(data.base)
}

export function firstCharge(skill:Charge|null|undefined,at:number|undefined,bonus:number,override?:number){
  if(!skill)return
  const [initial,cost,recovery,rate,duration,activation,charges]=skill
  if(override==null&&(initial==null||!Number.isFinite(initial)||!Number.isFinite(bonus)))return
  const start=override??(initial!+bonus)
  if(!Number.isFinite(start)||!Number.isFinite(cost)||cost<=0||start<0)return
  const remaining=Math.max(0,cost-start)
  const delay=!remaining?0:recovery==="INCREASE_WITH_TIME"&&Number.isFinite(rate)&&rate>0?remaining/rate:undefined
  const readyFrame=at!=null&&Number.isFinite(at)&&at>=0&&delay!=null
    ?Math.ceil(at*framesPerSecond-1e-8)+Math.ceil(delay*framesPerSecond-1e-8):undefined
  const ready=readyFrame==null?undefined:Math.ceil(readyFrame*10/framesPerSecond)/10
  const active=duration!=null&&Number.isFinite(duration)&&duration>0?duration:undefined
  return {start:Math.min(start,cost),cost,remaining,recovery,ready,readyFrame,active,activation,charges,bonus:override==null?bonus:0}
}

export type RangeTable={timing?:TimingData;units:Record<string,{position:string;phases:string[];skills?:(string|null)[][]}>;ranges:Record<string,Point[]>}

export function attackArea(points:Point[],x:number,y:number,turn:number):Point[]{
  return points.map(([col,row])=>{
    for(let i=0;i<turn;i++)[col,row]=[row,-col]
    return [x+col,y-row]
  })
}

// All obstacle keys are bottom-origin world coordinates. Hypotheses never edit live data.
export function groundObstacles(info?:TacticalData){
  return new Set(Object.entries(info?.devices??{}).filter(([,id])=>
    ["trap_001_crate","trap_020_roadblock","trap_480_roadblockxb"].includes(id)).map(([k])=>k))
}

// Prefer straight steps on ties and never cut blocked corners.
function walkPath(rows:string[],start:Point,end:Point,diagonal:boolean,cells:Cell[][],obstacles:ReadonlySet<string>):Point[]{
  const open=(x:number,y:number)=>rows[rows.length-1-y]?.[x]==="1"
  type Node={point:Point;cost:number;parent?:Node}
  const queue:Node[]=[{point:start,cost:0}]
  const best=new Map([[start.join(),0]])
  const steps=[[1,0],[0,1],[-1,0],[0,-1]]
  if(diagonal)steps.push([1,1],[1,-1],[-1,1],[-1,-1])
  while(queue.length){
    let i=0
    for(let j=1;j<queue.length;j++)if(queue[j].cost<queue[i].cost)i=j
    const node=queue.splice(i,1)[0]
    const [x,y]=node.point
    if(node.cost!==best.get(node.point.join()))continue
    if(x===end[0]&&y===end[1]){
      const path:Point[]=[]
      for(let n:Node|undefined=node;n;n=n.parent)path.push(n.point)
      return path.reverse()
    }
    for(const [dx,dy] of steps){
      const point:Point=[x+dx,y+dy],key=point.join()
      // Pits are a last resort, not ordinary roads or impassable walls.
      const pit=cells[rows.length-1-point[1]]?.[point[0]]?.key==="tile_hole"
      const cost=node.cost+(pit?1_000_000:obstacles.has(key)?1_000:dx&&dy?Math.SQRT2:1)
      if(cost>=(best.get(key)??Infinity)||!open(...point)||(dx&&dy&&(!open(x+dx,y)||!open(x,y+dy))))continue
      best.set(key,cost)
      queue.push({point,cost,parent:node})
    }
  }
  return []
}

export function traceRoute(rows:string[],r:RouteInfo,cells:Cell[][]=[],mobility?:string[],obstacles:ReadonlySet<string>=new Set()){
  const pixel=([x,y]:Point):Point=>[x*50+24,(rows.length-1-y)*50+24]
  const lines:Point[][]=[],nodes:Point[]=[],waits:{point:Point;kind:string;time:number;before:number;hidden:boolean}[]=[]
  let last:Point|undefined=r.start, incomplete=false
  if(r.mode!=="WALK"&&r.mode!=="FLY")return {lines,nodes,waits,incomplete:true,patrol:false}
  const adjusted=([x,y]:Point,[dx,dy]:Point=[0,0])=>pixel([x+dx,y+dy])
  nodes.push(adjusted(last,r.spawnOffset))
  function move(to:Point,offset?:Point){
    const destination=adjusted(to,offset)
    if(last){
      let p=[last,to]
      if(r.mode==="WALK")p=walkPath(rows,last,to,r.diagonal,cells,obstacles)
      else if(mobility?.length===rows.length){
        const blocked=[...routeCells([p.map(pixel)])].some(key=>{
          const [x,y]=key.split(",").map(Number)
          return ["0","1"].includes(mobility[y]?.[x])
        })
        if(blocked){
          const air=mobility.map(row=>row.replace(/[01]/g,"0").replace(/[23]/g,"1"))
          p=walkPath(air,last,to,true,[],new Set())
        }
      }
      if(p.length){
        const path=p.map(pixel)
        path[0]=nodes[nodes.length-1]
        if(path.length===1)path.push(destination)
        else path[path.length-1]=destination
        lines.push(path)
      }
      else incomplete=true
    }
    last=to
    nodes.push(destination)
  }
  let patrolStart:Point|undefined,patrolOffset:Point|undefined
  for(const [kind,value,offset] of r.steps){
    if(kind==="DISAPPEAR"){
      if(typeof value==="number"&&value>0)
        waits.push({point:nodes[nodes.length-1],hidden:true,kind:"WAIT_FOR_SECONDS",time:value,before:lines.length})
      last=undefined
    }
    else if(kind==="ALERT")continue
    else if(kind==="PATROL_MOVE"&&Array.isArray(value)){
      if(!patrolStart){patrolStart=value;patrolOffset=offset}
      move(value,offset)
    }
    else if(kind==="APPEAR_AT_POS"&&Array.isArray(value)){last=undefined;move(value,offset)}
    else if((kind==="MOVE"||kind==="MAP_OFFSET_MOVE")&&Array.isArray(value))move(value,offset)
    else if(typeof kind==="string"&&kind.startsWith("WAIT")&&typeof value==="number"&&value>=0)
      waits.push({point:nodes[nodes.length-1],hidden:!last,kind,time:value,before:lines.length})
    else incomplete=true
  }
  // Show one circuit. A finite playback cannot predict when a patrol dies.
  if(last)move(patrolStart??r.end,patrolOffset)
  return {lines,nodes,waits,incomplete,patrol:!!patrolStart}
}

// Tile centers are at 24 + 50n. A corner touch does not count.
// Each line starts independently so portal crossings never fill the gap.
export function routeCells(lines:Point[][]){
  const cells=new Set<string>()
  for(const line of lines){
    if(!line.length)continue
    let [ax,ay]=line[0]
    let x=Math.floor((ax+1)/50),y=Math.floor((ay+1)/50)
    cells.add(x+","+y)
    for(const [px,py] of line.slice(1)){
      const tx=Math.floor((px+1)/50),ty=Math.floor((py+1)/50)
      const steps=Math.abs(tx-x)+Math.abs(ty-y)
      if(!Number.isFinite(steps)||steps>512)return new Set<string>()
      const dx=Math.sign(tx-x),dy=Math.sign(ty-y)
      const w=Math.abs(px-ax),h=Math.abs(py-ay)
      while(x!==tx||y!==ty){
        const nextX=x===tx?Infinity:Math.abs(50*(x+(dx>0?1:0))-1-ax)*h
        const nextY=y===ty?Infinity:Math.abs(50*(y+(dy>0?1:0))-1-ay)*w
        if(nextX<=nextY)x+=dx
        if(nextY<=nextX)y+=dy
        cells.add(x+","+y)
      }
      ax=px
      ay=py
    }
  }
  return cells
}

// Each segment is independent so a teleport never becomes a visible crossing.
export function routeSegments(lines:Point[][]){
  let distance=0
  const segments=lines.flatMap(line=>line.slice(1).flatMap(([x,y],i)=>{
    const [a,b]=line[i],dx=x-a,dy=y-b
    const length=Math.hypot(dx,dy)
    if(!length)return []
    distance+=length
    return [{a,b,dx,dy,length,end:distance}]
  }))
  return {segments,distance}
}

export function routePosition(path:ReturnType<typeof routeSegments>,distance:number):Point|undefined{
  if(!path.distance)return
  const offset=distance%path.distance
  const s=path.segments.find(s=>s.end>offset)!
  const k=1-(s.end-offset)/s.length
  return [s.a+s.dx*k,s.b+s.dy*k]
}

type Motion={from:Point;to:Point;start:number;end:number}
export function trajectory(trace:ReturnType<typeof traceRoute>,speed:number,start:number,fragmentOffset=0,waveOffset?:number){
  if(trace.patrol||trace.incomplete||!Number.isFinite(speed)||speed<=0)return []
  const result:Motion[]=[]
  let time=start
  for(let i=0;i<=trace.lines.length;i++){
    for(const wait of trace.waits){
      if(wait.before!==i)continue
      let end:number
      if(wait.kind==="WAIT_FOR_SECONDS")end=time+wait.time
      else if(wait.kind==="WAIT_CURRENT_FRAGMENT_TIME")end=Math.max(time,wait.time-fragmentOffset)
      else if(wait.kind==="WAIT_CURRENT_WAVE_TIME"&&waveOffset!==undefined)
        end=Math.max(time,wait.time-waveOffset-fragmentOffset)
      else return []
      if(!wait.hidden&&end>time)result.push({from:wait.point,to:wait.point,start:time,end})
      time=end
    }
    const line=trace.lines[i]
    if(!line)break
    for(let j=1;j<line.length;j++){
      const from=line[j-1],to=line[j]
      const end=time+Math.hypot(to[0]-from[0],to[1]-from[1])/(50*speed)
      if(end>time)result.push({from,to,start:time,end})
      time=end
    }
  }
  return result
}

export function positionAt(track:Motion[],time:number):Point|undefined{
  const s=track.find(s=>time>=s.start&&time<s.end)
  if(!s)return
  const k=(time-s.start)/(s.end-s.start)
  return [s.from[0]+k*(s.to[0]-s.from[0]),s.from[1]+k*(s.to[1]-s.from[1])]
}

export function spawnRoute(info:TacticalData|undefined,event:Spawn|undefined){
  if(!event||event.route<0)return
  return (event.branch?info?.extraRoutes:info?.routes)?.[event.route]??undefined
}

// The level scales movement independently of the trial's percentage adjustment.
export function enemySpeed(enemy:Enemy|undefined,stats?:Record<string,number>){
  return Number(enemy?.speed)*(stats?.moveMultiplier??1)*((stats?.move_speed??100)/100)
}

export function playback(data:Intel,info:TacticalData,indexes:number[],assume=false,obstacles=groundObstacles(info)){
  const paths=new Map<RouteInfo,ReturnType<typeof traceRoute>>()
  let duration=0,skipped=0,conditional=0
  const tracks=[]
  for(const index of indexes){
    const e=data.events[index]
    const route=spawnRoute(info,e)
    if(!route){skipped+=e.count;continue}
    if(e.branch||e.conditional){
      conditional+=e.count
      if(!assume){skipped+=e.count;continue}
    }
    if(!paths.has(route))paths.set(route,traceRoute(info.walk,route,data.cells,info.mobility,obstacles))
    const trace=paths.get(route)!
    for(let k=0;k<e.count;k++){
      const time=spawnOffset(e,k)
      const track=trajectory(trace,enemySpeed(data.enemies[e.enemy],info.stats),time,0,timingFor(info.timeline,e)?.waveOffset)
      if(!track.length){skipped++;continue}
      duration=Math.max(duration,track[track.length-1].end)
      tracks.push({index,k,time,track,enemy:e.enemy,route:e.route,lines:trace.lines})
    }
  }
  return {tracks,duration:Math.ceil(duration),skipped,conditional}
}

// Remaining route length, excluding waits and hidden transitions.
export function remainingTiles(track:Motion[],at:number){
  const i=track.findIndex(s=>at>=s.start&&at<s.end)
  if(i<0)return
  let distance=0
  for(let j=i;j<track.length;j++){
    const s=track[j]
    const portion=j===i?(s.end-at)/(s.end-s.start):1
    distance+=portion*Math.hypot(s.to[0]-s.from[0],s.to[1]-s.from[1])
  }
  return distance/50
}

export type TargetState={
  hidden?:boolean;camouflage?:boolean;revealed?:boolean;untargetable?:boolean
  airborne?:boolean;blockedHere?:boolean;taunt?:number;distance:number;defense?:number;spawnTime?:number
}
export function prioritize<T extends TargetState>(candidates:T[],options:{reveal?:boolean;air?:boolean;branch?:string}={}){
  return candidates.filter(u=>Number.isFinite(u.distance)&&u.distance>=0&&!u.untargetable&&
    (!u.airborne||options.air)&&(!(u.hidden||u.camouflage)||u.revealed||options.reveal))
    .sort((a,b)=>Number(!!b.blockedHere)-Number(!!a.blockedHere)||
      (options.branch==="fastshot"?Number(!!b.airborne)-Number(!!a.airborne):0)||
      (options.branch==="longrange"?(a.defense??Infinity)-(b.defense??Infinity):0)||
      (b.taunt??0)-(a.taunt??0)||a.distance-b.distance||(a.spawnTime??0)-(b.spawnTime??0))
}
