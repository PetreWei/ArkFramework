// Keep image traffic below the server's three worker slots remaining with two open streams.
export function imageCache(fetchBlob:(path:string)=>Promise<Blob>, maxBytes=16*1024*1024, maxEntries=110) {
  const ready = new Map<string, {url:string; bytes:number}>()
  const waiting = new Map<string, Set<HTMLImageElement>>()
  const running = new Map<string, Set<HTMLImageElement>>()
  const targets = new WeakMap<HTMLImageElement,string>()
  let bytes = 0

  function current(img:HTMLImageElement, path:string) {
    return img.isConnected && targets.get(img) === path
  }

  function remember(path:string, blob:Blob) {
    const item = {url:URL.createObjectURL(blob), bytes:blob.size}
    ready.set(path,item)
    bytes += item.bytes
    while (ready.size > maxEntries || bytes > maxBytes) {
      const oldest = ready.keys().next().value!
      const removed = ready.get(oldest)!
      ready.delete(oldest)
      bytes -= removed.bytes
      URL.revokeObjectURL(removed.url)
    }
    return item.url
  }

  function pump() {
    while (running.size < 2 && waiting.size) {
      const [path, images] = waiting.entries().next().value!
      waiting.delete(path)
      if (![...images].some(img => current(img,path))) continue
      running.set(path, images)
      void load(path, images)
    }
  }

  async function load(path:string, images:Set<HTMLImageElement>) {
    try {
      const blob = await fetchBlob(path)
      if (blob.size > maxBytes) throw Error("Image exceeds cache limit")
      if (![...images].some(img => current(img,path))) return
      const url = remember(path, blob)
      for (const img of images) if (current(img,path)) img.src = url
    } catch {
      for (const img of images) {
        if (!current(img,path)) continue
        if (path.startsWith("images/char_")) request(img, "avatars/" + path.slice(7))
        else img.hidden = true
      }
    } finally {
      running.delete(path)
      pump()
    }
  }

  function request(img:HTMLImageElement, path:string) {
    targets.set(img, path)
    img.hidden = false
    const hit = ready.get(path)
    if (hit) {
      ready.delete(path)
      ready.set(path,hit)
      img.src = hit.url
      return
    }
    const pending = running.get(path) ?? waiting.get(path)
    if (pending) pending.add(img)
    else {
      waiting.set(path,new Set([img]))
      pump()
    }
  }

  return (img:HTMLImageElement, id:string, portrait=false) =>
    request(img,(portrait ? "images/" : "avatars/") + encodeURIComponent(id))
}
