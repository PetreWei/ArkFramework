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
export function tiles(cells:Cell[][]) {
  return cells.flatMap((row,y)=>row.map((c,x)=>{
    const entry=c.key.startsWith("tile_start")||c.key==="tile_flystart"
    const goal=c.key==="tile_end"
    const wall=c.key==="tile_wall"||c.terrain==="RANGED"
    const fill=entry?"#833a38":goal?"#20558b":c.key==="tile_hole"?"#090f17":wall?"#647582":"#344450"
    const stroke=entry?"#ff7868":goal?"#6ebaff":wall?"#95a6b1":"#4b606d"
    const bottom=cells.length-1-y
    const label=coordName(bottom,x)
    const description=label+" ("+x+", "+bottom+") "+c.key.replace(/^tile_/,"")+" · "+c.terrain
    return {x,y,label,entry,goal,wall,fill,stroke,description,hatch:entry||goal||(!wall&&c.key!=="tile_road")}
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
