import {json,postBattle} from "./api"
import {session} from "./stores"
import {flash} from "./pages"
import {t} from "./i18n"
import type {RuntimeSnapshot} from "./workspace"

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
  session.requestGeneration++
  session.sending=true
  try{
    const reply=await command({action:"control",instance,token,command:commandName})
    if(reply.error || reply.suspended)return flash(t("请求未执行","Request rejected"))
    applySnapshot(reply,"command")
    if(commandName!=="step" || !reply.field)return
    // A step acknowledges before the next simulation tick. Never resend it.
    const before=reply.field.frame
    for(let i=0;i<5;i++){
      await new Promise(resolve=>setTimeout(resolve,190))
      const state=await json("battle").catch(()=>null)
      if(state?.error==="busy")continue
      if(state?.instance!==instance || state.field?.token!==token || state.runId!==reply.runId)break
      if(applySnapshot(state) && state.field.frame!==before && state.field.speed===0)break
    }
  }catch{unconfirmed()}
  finally{session.sending=false}
}
