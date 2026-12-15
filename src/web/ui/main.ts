import { createApp, reactive, shallowReactive, toRefs } from "vue"
import { createPinia, defineStore } from "pinia"
import { initialWorkspace } from "./workspace"
const pinia = createPinia()
// Large catalog arrays stay raw. UI adapters publish a view after each edit.
export const workspace = defineStore("workspace", () => toRefs(shallowReactive(initialWorkspace())))(pinia)
export {api, json, postBattle, headers, changeSystem, watchService} from "./api"
import Shell from "./Shell.vue"
export {updateControls} from "./controls"
export {updateRoster} from "./roster"
export {stage,teamPage,analysisPage,flash} from "./pages"

export interface Snapshot {
  draftIssue: string
  runtimeIssue: string
  mode: string
  english: boolean
  details: boolean
  connection: string
  connected: boolean
  suspended: boolean
  owned: boolean
  ready: boolean
  scene: string
  instance: string
  meter: boolean
}
export interface Settings {
  build: string
  pid: number
  launcher: number
  phase: number
  launchFailed: number
  launchError: number
  native: number
  tray: number
  missingFiles: string[]
  compact: number
  english: number
  plugins: {id: number; name: string; installed: number; state: number}[]
}
export interface Bridge {
  navigate: (name: string) => void
  language: () => void
  stop: () => void
  read: () => Promise<Settings>
  logs: () => Promise<string>
  change: (body: string) => Promise<void>
}

export function mount(api: Bridge, initial: Snapshot) {
  const state = reactive(initial)
  createApp(Shell, { api, state }).use(pinia).mount("#shell")
  return (next: Snapshot) => Object.assign(state, next)
}
