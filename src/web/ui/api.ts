import type {Member} from "./roster"
import type {RecordEntry} from "./metrics"
import type {RuntimeSnapshot} from "./workspace"
type Squad = RecordEntry["squad"]
type Edit = {action:"sync"|"start"; instance:string; members:string[]; stage:string; training:Member[]}
  | {action:"end"; instance:string}
  | {action:"saveSlot"; slot:number; expected:Squad|null; squad:Squad}
const token = location.hash.slice(1) || sessionStorage.session;
history.replaceState(null, "", "/");
if (token) sessionStorage.session = token;
export const headers = { Authorization: "Bearer " + token };
export async function api(path:string, method = "GET") {
  const r = await fetch("/api/v1/" + path, { headers, method, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(String(r.status));
  return r;
}
type SlotReply = (Squad|null)[] | {error:string; slots?:(Squad|null)[]}
export function postBattle(payload:Extract<Edit,{action:"saveSlot"}>):Promise<SlotReply>
export function postBattle(payload:Exclude<Edit,{action:"saveSlot"}>):Promise<RuntimeSnapshot>
export async function postBattle(payload:Edit):Promise<RuntimeSnapshot | SlotReply> {
  const r = await fetch("/api/v1/battle", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export async function json(path:string) {
  return (await api(path)).json();
}
export async function changeSystem(body:string) {
  const response = await fetch("/api/v1/system", {
    method: "POST", headers: { ...headers, "Content-Type": "text/plain" },
    body, signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw Error(String(response.status));
}

// Event streams are read-only. Transient disconnects must not re-run startup or edits.
export async function watchService(update:(state:string)=>void) {
  let failures = 0
  let changed = false
  for (;;) {
    try {
      const stream = await fetch("/api/v1/events", {headers})
      if (stream.status===401 || stream.status===403) return
      if (!stream.ok || !stream.body) throw Error()
      const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = ""
      try {
        for (;;) {
          const part = await reader.read()
          if (part.done) break
          pending += part.value
          const frames = pending.split("\n\n")
          pending = frames.pop() ?? ""
          if (frames.some(f => f.startsWith("event: index-changed"))) changed = true
          failures = 0
          update(changed ? "changed" : "online")
        }
      } finally { reader.releaseLock() }
    } catch { /* bounded reconnect backoff below */ }
    update("off")
    if (!sessionStorage.session || ++failures > 8) return
    await new Promise(resolve => setTimeout(resolve, Math.min(8000, 400 * 2 ** failures)))
  }
}
