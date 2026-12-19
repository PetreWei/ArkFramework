import {createApp, shallowReactive, watchEffect} from "vue"
export {api, json, postBattle, headers, changeSystem, watchService} from "../api/api"
import Shell from "./Shell.vue"
export {updateControls} from "./controls"
export {updateRoster} from "../operation/squad/roster"
export {stage,analysisPage,flash} from "./pages"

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
  connection: {state:"web"|"closed"|"starting"|"core"|"missing"|"failed"|"gameFirst"|"waiting"|"restart"|"loading"|"offline";canAuthorize:boolean;canCancel:boolean}
  launcher: number
  phase: number
  managed: number
  launchFailed: number
  launchError: number
  lastFailure?: {code:number;observedAtMs:number}|null
  native: number
  tray: number
  missingFiles: string[]
  compact: number
  english: number
  plugins: {id: number; key?: string; name: string; installed: number; state: number}[]
}
export interface Bridge {
  checkConnection: () => Promise<void>
  acknowledge: () => void
  navigate: (name: string) => void
  language: (code:string) => void
  stop: () => void
  read: (signal:AbortSignal) => Promise<Settings>
  logs: () => Promise<string>
  change: (body: string) => Promise<void>
}

export function mount(api: Bridge, read: () => Snapshot) {
  const state = shallowReactive(read())
  watchEffect(() => Object.assign(state, read()))
  createApp(Shell, { api, state }).mount("#shell")
}
