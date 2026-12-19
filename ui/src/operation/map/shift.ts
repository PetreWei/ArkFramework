import type {Cell,Point} from "../intelligence/intel.ts"

export const directions:Point[]=[[1,0],[0,1],[-1,0],[0,-1]]
// Board coordinates are top-down. Only test center crossings, not collision response.
export function shiftPath(cells:Cell[][],walk:string[],obstacles:ReadonlySet<string>,
  x:number,y:number,direction:number,distance:number){
  if(!directions[direction]||!Number.isFinite(distance)||distance<0||walk[y]?.[x]!=="1")return
  const [dx,dy]=directions[direction]
  const key=(a:number,b:number)=>a+","+(cells.length-1-b)
  if(obstacles.has(key(x,y))||cells[y]?.[x]?.key==="tile_hole")return
  const result=(kind:"clear"|"blocked"|"pit"|"edge",length:number,step:number)=>({
    kind,x:x+dx*step,y:y+dy*step,
    x1:x*50+24,y1:y*50+24,x2:(x+dx*length)*50+24,y2:(y+dy*length)*50+24
  })
  for(let step=1;step-0.5<=distance;step++){
    const a=x+step*dx,b=y+step*dy,cell=cells[b]?.[a]
    if(!cell)return result("edge",step-0.5,step-1)
    if(obstacles.has(key(a,b)))return result("blocked",step-0.5,step)
    if(cell.key==="tile_hole")return result("pit",step-0.5,step)
    if(walk[b]?.[a]!=="1")return result("blocked",step-0.5,step)
  }
  return result("clear",distance,Math.floor(distance+0.5))
}
