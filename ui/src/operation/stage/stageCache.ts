import type {Intel} from "../intelligence/intel"

// Cache only immutable details for the lifetime of this page. Never share
// commands, slots, drafts, history or session snapshots through this cache.
export function stageCache(fetchText:(id:string)=>Promise<string>) {
  const entries = new Map<string, Intel>()
  const pending = new Map<string, Promise<Intel>>()
  return (id:string):Promise<Intel> => {
    const hit = entries.get(id)
    if (hit) {
      entries.delete(id)
      entries.set(id, hit)
      return Promise.resolve(hit)
    }
    const inflight = pending.get(id)
    if (inflight) return inflight
    const read = fetchText(id).then(text => {
      const data = JSON.parse(text)
      if (data?.id !== id || !Array.isArray(data.cells) || !Array.isArray(data.events) ||
          !Array.isArray(data.routes) || !Array.isArray(data.enemies)) throw Error("Invalid stage details")
      if (text.length <= 512 * 1024) {
        entries.set(id, data)
        if (entries.size > 8) entries.delete(entries.keys().next().value!)
      }
      return data as Intel
    }).finally(() => pending.delete(id))
    pending.set(id, read)
    return read
  }
}
