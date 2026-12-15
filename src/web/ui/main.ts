import { createApp, reactive, h, render } from "vue"
import Analysis from "./Analysis.vue"
import type {AnalysisView} from "./metrics"
export {updateControls} from "./controls"
import Shell from "./Shell.vue"

import Roster from "./Roster.vue"
export {updateRoster} from "./roster"
import StagePage from "./StagePage.vue"
import type {StageView} from "./stages"

export interface Snapshot {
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
  browser: number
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

// Keep the picker mounted while the async stage details arrive.
export function stage(root: HTMLElement, view: StageView | null) {
  render(view ? h(StagePage, {view, key:view.selection+":"+view.english}) : null, root)
}

export function teamPage(root: HTMLElement) {
  render(h(Roster), root)
}
export function analysisPage(root: HTMLElement, view: AnalysisView) {
  render(h(Analysis, {view, key:view.history?"history":"live"}), root)
}
export function clearPage(root: HTMLElement) {
  render(null, root)
}
