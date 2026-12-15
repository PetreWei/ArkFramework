import {createApp, proxyRefs, shallowReactive, toRefs, watchEffect} from "vue"
import {createPinia, defineStore, storeToRefs} from "pinia"
import {catalogState, squadState, sessionState, preferencesState} from "./workspace"

const pinia = createPinia()
// Each key belongs to one store. The controller view shares refs, never copies state.
export const workspace = proxyRefs({
  ...storeToRefs(defineStore("catalog", () => toRefs(shallowReactive(catalogState())))(pinia)),
  ...storeToRefs(defineStore("squad", () => toRefs(shallowReactive(squadState())))(pinia)),
  ...storeToRefs(defineStore("session", () => toRefs(shallowReactive(sessionState())))(pinia)),
  ...storeToRefs(defineStore("preferences", () => toRefs(shallowReactive(preferencesState())))(pinia)),
})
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
