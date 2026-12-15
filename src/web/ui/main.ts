import {createApp, shallowReactive, watchEffect} from "vue"
import {pinia} from "./stores"
export {workspace} from "./stores"
export {api, json, postBattle, headers, changeSystem, watchService} from "./api"
import Shell from "./Shell.vue"
export {updateControls} from "./controls"
export {updateRoster} from "./roster"
export {stage,teamPage,analysisPage,flash} from "./pages"

export interface Snapshot {
  catalogIssue: boolean
  storageIssue: boolean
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
  acknowledge: () => void
  navigate: (name: string) => void
  language: () => void
  stop: () => void
  read: () => Promise<Settings>
  logs: () => Promise<string>
  change: (body: string) => Promise<void>
}

export function mount(api: Bridge, read: () => Snapshot) {
  const state = shallowReactive(read())
  watchEffect(() => Object.assign(state, read()))
  createApp(Shell, { api, state }).use(pinia).mount("#shell")
}
