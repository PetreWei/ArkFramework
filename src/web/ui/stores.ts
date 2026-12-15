import {shallowReactive, toRefs} from "vue"
import {createPinia, defineStore} from "pinia"
import {catalogState, squadState, sessionState, preferencesState} from "./workspace"

export const pinia = createPinia()
export const catalog = defineStore("catalog", () => toRefs(shallowReactive(catalogState())))(pinia)
export const squad = defineStore("squad", () => toRefs(shallowReactive(squadState())))(pinia)
export const session = defineStore("session", () => toRefs(shallowReactive(sessionState())))(pinia)
export const preferences = defineStore("preferences", () => toRefs(shallowReactive(preferencesState())))(pinia)
