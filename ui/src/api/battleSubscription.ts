import {ref,watch} from "vue"
import {watchService} from "./api"
import {preferences,session} from "../app/stores"
import {pollBattle,pollDelay} from "../operation/battle"
import {applySnapshot} from "../system/runtime"
import {visiblePoll} from "./polling"

export async function checkConnection() {
  if(session.info?.details && session.connection==="online")await pollBattle()
}

function setBadge(name:string) {
  const link=document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if(!link || link.dataset.current===name || !Object.hasOwn(link.dataset,name))return
  const icon=link.dataset[name]
  if(!icon?.startsWith("data:image/svg+xml;base64,"))return
  link.href=icon
  link.dataset.current=name
}

export async function watchRuntime(){
  const visible=ref(!document.hidden)
  const visibility=()=>{visible.value=!document.hidden}
  document.addEventListener("visibilitychange",visibility)
  const focus=()=>{if(!session.live?.connected || session.live.suspended)void checkConnection()}
  window.addEventListener("focus",focus)
  const streaming=()=>!!(visible.value && preferences.mode==="live" && session.live?.owned &&
    !session.sending && !session.live.suspended && !session.live.queued && session.live.instance)
  let received=0
  const stopPoll = session.info?.details ? visiblePoll(async()=>{
    if (!streaming() || Date.now()-received>1200) await pollBattle()
  }, pollDelay) : undefined;
  try {
    await watchService(connection => {
      session.connection=connection
      if(connection==="off" || connection==="expired")setBadge("offline")
    }, {
      badge:setBadge,
      enabled:streaming,
      subscribe:restart=>watch(streaming,()=>{received=0;restart()},{flush:"sync"}),
      receive:result=>{
        if(streaming() && applySnapshot(result,"stream"))received=Date.now()
      }
    });
  } finally {
    window.removeEventListener("focus",focus)
    document.removeEventListener("visibilitychange",visibility)
    stopPoll?.();
  }

}
