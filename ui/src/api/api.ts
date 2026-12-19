import {restoreStreamFrame} from "./streamFrame"
import {apiVersion} from "./apiContract"
import type {Member} from "../operation/squad/roster"
import type {RecordEntry} from "../live/metrics"
import type {RuntimeSnapshot} from "../app/operationTypes"
type Squad = RecordEntry["squad"]
type Edit = {action:"control";instance:string;runId?:string;token:number;command:string}
  | {action:"start"; trialOptions?:Record<string,number>; instance:string; members:string[]; stage:string; training:Member[]}
  | {action:"end"; instance:string; runId:string}
type SlotEdit = {slot:number; expected:Squad|null; squad:Squad|null}
export const apiBase = "/api/v" + apiVersion + "/"
const token = location.hash.slice(1) || sessionStorage.session;
export const openSystem=location.search==="?view=system"
export const monitor=location.search==="?monitor=1"
history.replaceState(null, "", monitor?"/?monitor=1":"/");
if (token) sessionStorage.session = token;
export const headers = { Authorization: "Bearer " + token };
export class HttpError extends Error {
  constructor(readonly status:number) { super("HTTP " + status); }
}
export function expired(error:unknown) {
  return error instanceof HttpError && (error.status === 401 || error.status === 403)
}

function requireSuccess(response:Response) {
  if (!response.ok) throw new HttpError(response.status)
  return response
}

export async function api(path:string, method = "GET", signal?:AbortSignal) {
  const timeout=AbortSignal.timeout(15000)
  const r = await fetch(apiBase + path, { headers, method, signal: signal ? AbortSignal.any([signal,timeout]) : timeout });
  return requireSuccess(r);
}
type SlotReply = (Squad|null|false)[] | {error:string; slots?:(Squad|null|false)[]}
export function saveSlot(payload:SlotEdit):Promise<SlotReply> {
  return post("squads", payload);
}
export function postBattle(payload:Edit):Promise<RuntimeSnapshot> {
  return post("battle", payload);
}
async function post(path:string, payload:Edit|SlotEdit) {
  const r = await fetch(apiBase + path, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
  });
  return requireSuccess(r).json();
}
export async function json(path:string) {
  return (await api(path)).json();
}
export async function changeSystem(body:string) {
  const response = await fetch(apiBase + "system", {
    method: "POST", headers: { ...headers, "Content-Type": "text/plain" },
    body, signal: AbortSignal.timeout(8500),
  });
  requireSuccess(response);
}

// A stream slot is optional. Excess tabs receive a single authenticated
// heartbeat every five seconds and resume streaming when a slot is available.
export async function watchService(update:(state:string)=>void, stream?:{
  badge:(name:string)=>void
  enabled:()=>boolean
  subscribe:(restart:()=>void)=>()=>void
  receive:(snapshot:RuntimeSnapshot)=>void
}) {
  let failures = 0
  let changed = false
  const report = (dirty:boolean) => {
    failures = 0
    changed ||= dirty
    update(changed ? "changed" : "online")
  }
  while (sessionStorage.session) {
    const controller = new AbortController()
    const battle=!!stream?.enabled()
    let switching=false
    const unsubscribe=stream?.subscribe(()=>{ switching=true; controller.abort() })
    const expire = () => controller.abort()
    let timer = setTimeout(expire, 15000)
    try {
      const response = await fetch(apiBase + "events?fallback=1&badge=1"+(battle?"&battle=1&delta=1":""), {headers, signal:controller.signal})
      requireSuccess(response)
      if (!response.body) throw Error("Empty event stream")
      if (response.headers.get("Content-Type")?.startsWith("application/json")) {
        const heartbeat = await response.json()
        if (typeof heartbeat.changed !== "boolean") throw Error("Invalid heartbeat")
        if(!switching && typeof heartbeat.badge==="string")stream?.badge(heartbeat.badge)
        report(heartbeat.changed)
        clearTimeout(timer)
        await new Promise(resolve => setTimeout(resolve, 5000))
        continue
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let base:RuntimeSnapshot|undefined
      let pending = ""
      try {
        for (;;) {
          const part = await reader.read()
          if (part.done) break
          pending += part.value
          const frames = pending.split("\n\n")
          pending = frames.pop() ?? ""
          if (!frames.length) continue
          clearTimeout(timer)
          timer = setTimeout(expire, 15000)
          if (!switching) for (const frame of frames) {
            const badge="event: badge\ndata: "
            if(frame.startsWith(badge))stream?.badge(frame.slice(badge.length))
            const prefix="event: battle\ndata: "
            const updatePrefix="event: battle-update\ndata: "
            if(battle && frame.startsWith(prefix)){
              const full:RuntimeSnapshot=JSON.parse(frame.slice(prefix.length))
              base=full
              stream?.receive(full)
            }else if(battle && frame.startsWith(updatePrefix)){
              stream?.receive(restoreStreamFrame(base,JSON.parse(frame.slice(updatePrefix.length))))
            }
          }
          report(frames.some(f => f.startsWith("event: index-changed")))
        }
      } finally { reader.releaseLock() }
    } catch (error) {
      if (expired(error)) {
        update("expired")
        return
      }
      // Transient disconnect. Only the event stream is retried.
    }
    finally {
      unsubscribe?.()
      clearTimeout(timer)
      controller.abort()
    }
    if(switching)continue
    update("off")
    if (!sessionStorage.session) return
    failures = Math.min(5, failures + 1)
    await new Promise(resolve => setTimeout(resolve, Math.min(8000, 400 * 2 ** failures)))
  }
}
