import {ref,shallowRef} from "vue"
import type {AnalysisView} from "./metrics"
import type {StageView} from "./stages"

type Page = {kind:"stage"; view:StageView|null} | {kind:"team"} | {kind:"analysis";view:AnalysisView}
export const page=shallowRef<Page>()
export function stage(view:StageView|null){page.value={kind:"stage",view}}
export function teamPage(){page.value={kind:"team"}}
export function analysisPage(view:AnalysisView){page.value={kind:"analysis",view}}
export const toast=ref("")
let timer=0
export function flash(message:string){
  toast.value=message
  clearTimeout(timer)
  timer=window.setTimeout(()=>{toast.value=""},2300)
}
