import {api} from "./api"
import {imageCache} from "./imageCache"

export const image = imageCache(async path => (await api(path)).blob())
