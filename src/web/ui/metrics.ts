export interface Hit {
  id: string
  actual: number
  types: number[]
}
export interface Meter {
  battle: number
  stage: string
  code: string
  available?: boolean
  elapsed: number
  ended?: boolean
  partial?: boolean
  recent?: number
  hud?: {dp?:number; life?:number; slots?:number; remaining?:number; enemyTotal?:number; countedKills?:number; countedLeaks?:number; estimatedKills?:number; estimatedLeaks?:number}
  series?: [number,number][]
  operatorSeries?: Record<string,[number,number][]>
  timeline?: [number,number,number,number,number][] // second, DP, life, valid kills, leaks
  timelineTruncated?: boolean
  rows: Hit[]
}
import type {Member} from "./roster"
export type SquadInfo = {name?:string;tags?:string;notes?:string;favorite?:boolean}
export interface RecordEntry extends Meter {
  time:number
  squad:SquadInfo & {members:Member[]; stage:string; label:string}
}
export interface AnalysisView {
  history:boolean
  english:boolean
  code:string
  connected:boolean
  meter?:Meter
  count?:number
  historyStage:string
  setHistoryStage:(id:string)=>void
  stageLabel:(id:string)=>string
  records:(offset?:number,stage?:string)=>Promise<RecordEntry[]>
  restore:(squad:RecordEntry["squad"])=>void
  name:(id:string)=>string
  module:(id:string,mod:string)=>string
  avatar:(img:HTMLImageElement,id:string)=>void
}
export function total(m:Meter) {
  return m.rows.reduce((sum,r)=>sum+r.actual,0)
}
export function rate(amount:number,elapsed:number) {
  return elapsed>0 ? amount/elapsed : NaN
}
export function progress(count?:number,remaining?:number) {
  // Remaining includes leaks. Never present this difference as kills.
  if (!count || !Number.isInteger(count) || remaining==null || !Number.isInteger(remaining)
    || remaining<0 || remaining>count) return null
  return (count-remaining)+" / "+count
}
// A history record must never inherit the currently selected map's enemy count.
export function enemyStats(m:Meter, liveTotal?:number) {
  const {remaining, enemyTotal, estimatedKills:kills, estimatedLeaks:leaks} = m.hud ?? {}
  const count = enemyTotal ?? liveTotal
  const done = m.partial ? null : progress(count,remaining)
  const valid = (v:unknown):v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0
  const {countedKills, countedLeaks} = m.hud ?? {}
  if (done && valid(enemyTotal) && valid(remaining) && valid(countedKills) && valid(countedLeaks)
    && countedKills + countedLeaks + remaining === enemyTotal)
    return {done, estimate:null, measured:{kills:countedKills, leaks:countedLeaks}}
  const estimate = !m.partial && valid(kills) && valid(leaks) && valid(remaining) &&
    (count == null || (done && kills + leaks + remaining === count))
    ? {kills, leaks} : null
  return {done, estimate}
}
export function plot(m:Meter, duration=m.elapsed) {
  const length=Number.isFinite(duration)?Math.max(1,Math.ceil(duration)):1
  const step=Math.ceil(length/180)
  const points:number[]=Array(Math.ceil(length/step)).fill(0)
  for(const [sec,amount] of m.series||[]) {
    if (!Number.isFinite(sec) || sec<0 || !Number.isFinite(amount)) continue
    const i=Math.min(points.length-1,Math.floor(sec/step))
    points[i]+=amount/Math.min(step,length-i*step)
  }
  const peak=Math.max(...points)
  const path=points.map((v,i)=>{
    const y=(110-100*v/Math.max(1,peak)).toFixed(1)
    return (800*i/points.length).toFixed(1)+","+y+" "+(800*(i+1)/points.length).toFixed(1)+","+y
  }).join(" ")
  return {path,step,peak}
}
export function selection(records:RecordEntry[],primary:number|null,secondary:number|null) {
  const has=(time:number|null)=>records.some(m=>m.time===time)
  const first=has(primary)?primary:records[0]?.time??null
  return [first,secondary!==first && has(secondary)?secondary:null] as const
}
