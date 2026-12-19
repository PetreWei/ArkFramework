import {json,postBattle} from "../api/api"
import {session} from "../app/stores"
import {flash} from "../app/pages"
import {t} from "../i18n/i18n"
import type {RuntimeSnapshot} from "../app/operationTypes"

// A stream may update an existing run. Only a fresh poll or command can switch runs.
export function applySnapshot(next:RuntimeSnapshot|null, source:"poll"|"stream"|"command"="poll", generation=session.requestGeneration){
  if(generation!==session.requestGeneration || next?.error==="busy")return false
  const prior=session.live
  if(source==="stream" && (session.reading || session.sending || !next?.connected || next.error ||
     !prior?.instance || next.instance!==prior.instance || !prior.runId || next.runId!==prior.runId))return false
  if(next?.connected && prior?.instance && next.instance===prior.instance){
    if(next.tick!=null && prior.tick!=null && next.tick<prior.tick)return false
    if(next.runId && next.runId===prior.runId && next.field && prior.field &&
       next.field.token===prior.field.token && next.field.frame<prior.field.frame)return false
  }
  const sameRuntime=!next?.instance || next.instance===prior?.instance
  session.live=next?.suspended ? {...(sameRuntime?prior:null),...next,ready:false} : next
  return true
}

export async function command(payload:Parameters<typeof postBattle>[0]){
  sessionStorage.unconfirmed="1"
  const reply=await postBattle(payload)
  if(reply.error==="unconfirmed" || (!reply.connected && !reply.error && !reply.suspended) ||
     (reply.connected && !reply.suspended && reply.instance!==payload.instance))throw Error("Unconfirmed command")
  sessionStorage.removeItem("unconfirmed")
  return reply
}

export function unconfirmed(){
  session.uncertain=true
  applySnapshot(null)
  flash(t("未确认执行结果，请检查系统页","No confirmation. Check System."))
}

export async function control(commandName:string){
  const instance=session.live?.instance, token=session.live?.field?.token
  if(!instance || !token || session.sending || session.uncertain || session.live?.suspended)return
  const field=session.live?.field
  if(field?.playable===false && !(commandName==="1" && field.speed===0))return
  const runId=session.live?.runId
  session.requestGeneration++
  session.sending=true
  try{
    const reply=await command({action:"control",instance,token,runId,command:commandName})
    if(reply.error || reply.suspended)return flash(t("请求未执行","Request rejected"))
    applySnapshot(reply,"command")
    const tracked=reply.actionResult?.id===reply.id && !!reply.id
    if(tracked ? reply.actionResult?.outcome!=="accepted" : commandName!=="step" || !reply.field)return
    // Poll only for confirmation. Never resend a pending action.
    const before=reply.field?.frame
    for(let i=0;i<12;i++){
      await new Promise(resolve=>setTimeout(resolve,190))
      const state=await json("battle").catch(()=>null)
      if(!state || state.error==="busy")continue
      if(state.instance!==instance || state.runId!==reply.runId || (state.field && state.field.token!==token))break
      if(!applySnapshot(state))continue
      if(!tracked){
        if(state.field && state.field.frame!==before && state.field.speed===0)return
        continue
      }
      if(state.actionResult?.id!==reply.id)break
      if(state.actionResult.outcome==="verified")return
      if(state.actionResult.outcome==="failed")return flash(t("请求未执行","Request rejected"))
      if(state.actionResult.outcome!=="accepted")break
    }
    if(tracked){sessionStorage.unconfirmed="1";unconfirmed()}
  }catch{unconfirmed()}
  finally{session.sending=false}
}
