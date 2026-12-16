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
  let label=""
  for(let n=row+1;n;n=Math.floor((n-1)/26))
    label=String.fromCharCode(65+(n-1)%26)+label
  return label+(col+1)
}
export function tiles(cells:Cell[][],info?:TacticalData) {
  return cells.flatMap((row,y)=>row.map((c,x)=>{
    const entry=c.key.startsWith("tile_start")||c.key==="tile_flystart"
    const goal=c.key==="tile_end"
    const bottom=cells.length-1-y
    const device=info?.devices?.[x+","+bottom]
    const blocked=info?.blocked.some(([a,b])=>a===x&&b===bottom)
    const hazard=/^tile_(hole|lava|volcano|burn|corrosion|poison|infection|icemist|deepwater|water|blackhole)/.test(c.key)
    const wall=info?.heights?info.heights[y]?.[x]==="1":c.key==="tile_wall"||c.terrain==="RANGED"
    const fill=entry?"#833a38":goal?"#20558b":c.key==="tile_forbidden"?"#1b2731":c.key==="tile_hole"?"#090f17":hazard?"#673e32":wall?"#647582":"#344450"
    const stroke=entry?"#ff7868":goal?"#6ebaff":wall?"#95a6b1":"#4b606d"
    const label=coordName(bottom,x)
    const description=label+" ("+x+", "+bottom+") "+c.key.replace(/^tile_/,"")+" · "+c.terrain
    return {x,y,label,entry,goal,wall,fill,stroke,description,device,blocked,hazard,
      hatch:entry||goal||blocked||c.terrain==="NONE"}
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

export type RouteInfo={mode:string;start:Point;end:Point;steps:[string,Point|number][];diagonal:boolean}
export type TacticalData={
  id:string;walk:string[];blocked:Point[];routes:(RouteInfo|null)[];excluded:string[]
  heights?:string[];devices?:Record<string,string>;enemies?:Record<string,EnemyDetails>
  stats:Record<string,number>;notes:Record<string,string>
}
export interface EnemyDetails {
  values:Record<string,number>
  immune:string[]
  changes:Record<string,[number|boolean,number|boolean]>
}
export type RangeTable={units:Record<string,{position:string;phases:string[];skills?:(string|null)[][]}>;ranges:Record<string,Point[]>}

export function attackArea(points:Point[],x:number,y:number,turn:number):Point[]{
  return points.map(([col,row])=>{
    for(let i=0;i<turn;i++)[col,row]=[row,-col]
    return [x+col,y-row]
  })
}

// Static terrain only. Prefer straight steps on ties and never cut blocked corners.
function walkPath(rows:string[],start:Point,end:Point,diagonal:boolean):Point[]{
  const open=(x:number,y:number)=>rows[rows.length-1-y]?.[x]==="1"
  const queue:Point[]=[start], parents=[-1], seen=new Set([start.join()])
  const steps=[[1,0],[0,1],[-1,0],[0,-1]]
  if(diagonal)steps.push([1,1],[1,-1],[-1,1],[-1,-1])
  for(let i=0;i<queue.length;i++){
    const [x,y]=queue[i]
    if(x===end[0] && y===end[1]){
      const path:Point[]=[]
      for(let j=i;j>=0;j=parents[j])path.push(queue[j])
      return path.reverse()
    }
    for(const [dx,dy] of steps){
      const p:Point=[x+dx,y+dy]
      if(!open(...p)||seen.has(p.join())||(dx&&dy&&(!open(x+dx,y)||!open(x,y+dy))))continue
      queue.push(p);parents.push(i);seen.add(p.join())
    }
  }
  return []
}

export function traceRoute(rows:string[],r:RouteInfo){
  const pixel=([x,y]:Point):Point=>[x*50+24,(rows.length-1-y)*50+24]
  const lines:Point[][]=[],nodes:Point[]=[],waits:{point:Point;kind:string;time:number}[]=[]
  let last:Point|undefined=r.start, incomplete=false
  nodes.push(pixel(last))
  function move(to:Point){
    if(last){
      const p=r.mode==="WALK"?walkPath(rows,last,to,r.diagonal):[last,to]
      if(p.length)lines.push(p.map(pixel))
      else incomplete=true
    }
    last=to
    nodes.push(pixel(to))
  }
  for(const [kind,value] of r.steps){
    if(kind==="DISAPPEAR")last=undefined
    else if(kind==="APPEAR_AT_POS"&&Array.isArray(value)){last=undefined;move(value)}
    else if(kind==="MOVE"&&Array.isArray(value))move(value)
    else if(kind.startsWith("WAIT")&&last&&typeof value==="number")
      waits.push({point:pixel(last),kind,time:value})
    else incomplete=true
  }
  if(last)move(r.end)
  return {lines,nodes,waits,incomplete}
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
