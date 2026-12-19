import {healing,enemyStats,plot,rate,total,type Meter,type AnalysisView} from "../live/metrics"

export const formats = ["CSV","JSON","PNG"] as const
function download(blob:Blob,file:string) {
  const link=document.createElement("a")
  link.href=URL.createObjectURL(blob)
  link.download=file
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
export function report(m:Meter,view:AnalysisView,format:typeof formats[number]) {
  const name="ArkFramework-"+m.code+"-"+("time" in m ? m.time : m.battle)+"."+format.toLowerCase()
  if(format==="JSON")return download(new Blob([JSON.stringify(m,null,2)],{type:"application/json"}),name)
  const fmt=(n:number)=>Number.isFinite(n)?String(+n.toFixed(2)):"—"
  const damage=total(m),healed=healing(m)
  const rows=m.rows.map(r=>[view.name(r.id),fmt(r.actual),fmt(rate(r.actual,m.elapsed)),fmt(rate(100*r.actual,damage))+"%",...r.types.map(fmt),fmt(r.healing??NaN),fmt(rate(r.healing??NaN,m.elapsed)),healed?fmt(100*(r.healing??0)/healed)+"%":"—"])
  const labels=["Operator","Damage","DPS","Share","Physical","Arts","True","Elemental","Healing","HPS","Heal share"]
  if(format==="CSV"){
    const quote=(s:string)=>'"'+(/^\s*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'
    const csv=[labels,...rows].map(row=>row.map(quote).join(",")).join("\r\n")
    return download(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}),name)
  }
  const canvas=document.createElement("canvas")
  canvas.width=1710
  canvas.height=360+rows.length*48
  const ctx=canvas.getContext("2d")!
  ctx.fillStyle="#101820"
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle="#63e6cf"
  ctx.font="bold 32px sans-serif"
  ctx.fillText("ARKFRAMEWORK   /   "+m.code+"    "+fmt(m.elapsed)+" s"+(m.partial?" · PARTIAL":""),40,56)
  const stats=enemyStats(m)
  const counts=stats.measured||stats.estimate
  ctx.font="22px sans-serif"
  ctx.fillStyle="#e2ebf5"
  ctx.fillText(labels[1]+"  "+fmt(damage)+"     DPS  "+fmt(rate(damage,m.elapsed))+
    (counts?"     Kills / Leaks  "+(stats.estimate?"≈ ":"")+counts.kills+" / "+counts.leaks:""),40,101)
  ctx.save()
  ctx.translate(40,136)
  ctx.scale(1.54,1.15)
  ctx.strokeStyle="#63e6cf"
  ctx.lineWidth=2
  ctx.stroke(new Path2D("M"+plot(m).path))
  ctx.restore()
  ;[labels,...rows].forEach((row,i)=>{
    ctx.fillStyle=i?"#e2ebf5":"#63e6cf"
    row.forEach((cell,j)=>ctx.fillText(cell,j?130+j*145:40,314+i*48,j?135:224))
  })
  canvas.toBlob(blob=>{if(blob)download(blob,name)})
}
