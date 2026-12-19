import {ref,shallowRef} from "vue"
import type {AnalysisView} from "../live/metrics"
import type {StageView} from "../operation/stage/stageCatalog"

type Page = {kind:"stage"; view:StageView|null} | {kind:"analysis";view:AnalysisView}
export const page=shallowRef<Page>()
export function stage(view:StageView|null){page.value={kind:"stage",view}}

export function analysisPage(view:AnalysisView){page.value={kind:"analysis",view}}
export const toast=ref("")
let timer=0
export function flash(message:string){
  toast.value=message
  clearTimeout(timer)
  timer=window.setTimeout(()=>{toast.value=""},2300)
}
