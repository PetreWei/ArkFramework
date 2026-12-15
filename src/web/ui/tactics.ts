import { reactive } from "vue"
import {viewport} from "./intel"

// Keep map state when switching tabs or UI language. Reset on a new stage selection.
let current=-1
const ui=reactive({
  filter:-1, group:"*", selected:0, labels:true, route:true, locked:"",
  pan:viewport(0,0,1,0,0)
})
export type Tactics=typeof ui
export function tactics(selection:number) {
  if(current!==selection) {
    current=selection
    Object.assign(ui,{filter:-1,group:"*",selected:0,route:true,locked:"",pan:viewport(0,0,1,0,0)})
  }
  return ui
}
