import { createApp, reactive } from "vue"
import Shell from "./Shell.vue"
export {updateControls} from "./controls"
export {updateRoster} from "./roster"
export {stage,teamPage,analysisPage,flash} from "./pages"

export interface Snapshot {
  draftIssue: string
  mode: string
  english: boolean
  details: boolean
  connection: string
  connected: boolean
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
  headless: number
  browserBuild: number
  browser: number
  missingFiles: string[]
  compact: number
  english: number
  plugins: {name: string; installed: number; state: number}[]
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
  createApp(Shell, { api, state }).mount("#shell")
  return (next: Snapshot) => Object.assign(state, next)
}
