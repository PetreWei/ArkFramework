import {shallowRef} from "vue"
interface Controls {
  mode:string
  english:boolean
  state:string
  reason:string
  online:boolean
  canEnd:boolean
  sending:boolean
  pull:()=>void
  send:(action:string)=>void
}
export const controls=shallowRef<Controls>()
export function updateControls(value?:Controls) {controls.value=value}
