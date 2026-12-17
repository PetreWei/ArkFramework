import {shallowReactive} from "vue"
import {catalogState, squadState, sessionState, preferencesState} from "./operationTypes"

// One workspace per browser tab. Replace top-level values to publish changes.
export const catalog = shallowReactive(catalogState())
export const squad = shallowReactive(squadState())
export const session = shallowReactive(sessionState())
export const preferences = shallowReactive(preferencesState())
