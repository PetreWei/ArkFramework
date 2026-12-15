import {api} from "./api"

const urls = new Map<string,Promise<string>>();
export async function image(img:HTMLImageElement, id:string, portrait=false):Promise<void> {
  const path = (portrait ? "images/" : "avatars/") + encodeURIComponent(id);
  try {
    if (!urls.has(path))
      urls.set(
        path,
        api(path)
          .then((r) => r.blob())
          .then((blob) => URL.createObjectURL(blob)),
      );
    const url = await urls.get(path)!;
    if (img.isConnected) img.src = url;
    if (urls.size > 110) {
      const oldest = urls.keys().next().value!;
      urls
        .get(oldest)!
        .then((u) => URL.revokeObjectURL(u))
        .catch(() => {});
      urls.delete(oldest);
    }
  } catch {
    urls.delete(path);
    if (portrait && id.startsWith("char_")) return image(img, id, false);
    img.hidden = true;
  }
}
