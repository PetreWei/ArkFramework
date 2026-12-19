import {shallowRef} from "vue"
interface Controls {
  mode:string
  english:boolean
  state:string
  reason:string
  online:boolean
  canRetry:boolean
  retry:()=>void
  canEnd:boolean
  sending:boolean
  send:(action:"end"|"start")=>void
}
export const controls=shallowRef<Controls>()
export function updateControls(value?:Controls) {controls.value=value}
