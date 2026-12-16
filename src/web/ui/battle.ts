import {capability} from "./stages"
import {catalog, preferences, session, squad} from "./stores"
import {flash} from "./pages"
import * as ArkUI from "./main"
import {json, postBattle} from "./api"
import {t} from "./i18n"
import {captureRun,storeRun} from "./runContext"
import {snapshot} from "./training"
import {analysisPage} from "./analysis"
import {canReturn, launchBlock, runtimePhase} from "./rules"

type Start=Extract<Parameters<typeof postBattle>[0],{action:"start"}>
let last:{payload:Start;context:ReturnType<typeof captureRun>}|undefined
function mayRetry(){
  return !!last && last.payload.instance===session.live?.instance && last.payload.stage===session.live?.stage
}
export function battleBar() {
  if (preferences.mode === "system") return;
  if (!session.info?.details || preferences.mode === "history" || !session.ready) return;
  const online = session.live?.connected;
  const canEnd = !session.uncertain && canReturn(session.live);
  const reason = launchBlock();
  const phase = runtimePhase(session.live);
  const state = session.uncertain || phase === "suspended" ? reason :
    session.live?.notice === "transition-timeout" ? t("场景切换超时，请查看系统日志", "Transition delayed · Check logs") :
    session.live?.notice === "launch-failed" ? t("上次启动失败", "Previous launch failed") : {
      offline: t("插件未连接", "Plugin offline"),
      queued: t("等待启动", "Queued"),
      ready: catalog.current ? {
        custom:t("主页就绪","Ready"),preset:t("预设编队","Preset squad"),
        preview:t("仅供预览","Preview only"),unsupported:t("暂不支持","Unsupported")
      }[capability(catalog.current,session.live)] : t("请选择关卡","Select a stage"),
      waiting: t("等待主页", "Waiting for home"),
      starting: t("启动中", "Starting"),
      active: t("本地战斗中", "In local battle"),
      busy: t("场景切换中", "Changing scene"),
      returning: t("正在返回", "Returning"),
      failed: t("启动失败", "Failed"),
    }[phase];
  ArkUI.updateControls({
    mode: preferences.mode, english: preferences.en, online: !!online, canEnd: !!canEnd, reason, state,
    sending: session.sending || session.uncertain || !!session.live?.suspended, send: sendBattle, canRetry:canEnd&&mayRetry(), retry:()=>sendBattle("end",true),
  });
  if (preferences.mode === "live") analysisPage();
}
export async function pollBattle(initial = false) {
  if (!initial && (session.sending || session.reading || document.hidden)) return;
  session.reading = true;
  const generation = session.requestGeneration;
  try {
    const result = await json("battle");
    if (generation !== session.requestGeneration || result.error === "busy") return;
    const reconnect = !initial && !result.suspended && result.connected && (!session.live?.connected || session.live.instance !== result.instance);
    session.live = result.suspended ? { ...session.live, ...result, ready: false } : result;
    if (reconnect) flash(t("插件已重连，保留当前编队", "Reconnected · Web squad kept"));
  } catch {
    if (generation === session.requestGeneration) session.live = null;
  } finally {
    session.reading = false;
  }
}

export function pollDelay() {
  if (session.live?.suspended) return 1000;
  if (!session.live?.connected) return 3000;
  if (session.live.queued || session.live.owned) return 280;
  return preferences.mode === "history" ? 2500 : preferences.mode === "live" ? 700 : 1400;
}
// A fresh snapshot proves connectivity, never the outcome of a lost command.
// Acknowledging only unlocks the UI. No command is replayed.
export function acknowledge() {
  if (!session.uncertain || !session.live?.connected || !session.live.instance || session.live.suspended || session.sending) return;
  session.uncertain = false;
  sessionStorage.removeItem("unconfirmed");
}
export async function sendBattle(action:"start"|"end",retry=false) {
  if (session.uncertain || session.sending || !session.live?.connected || session.live.suspended || !catalog.current) return;
  if (action === "end") {
    if (!canReturn(session.live)) return;
  } else if (launchBlock()) return;
  if (!session.live.instance) return;
  const previous=retry&&action==="end"&&mayRetry()?last:undefined
  if(retry&&!previous)return
  const context=action==="start"?captureRun():undefined
  const payload = action==="end" ? { action, instance: session.live.instance, runId:session.live.runId ?? "" }
    : catalog.current.trainingCamp || (catalog.current.presetRoster&&!session.overrides[catalog.current.id]?.customSquad) ? {action, instance:session.live.instance, stage:catalog.current.id, members:[], training:[]}
    : { action, instance: session.live.instance, stage: catalog.current.id, members: [...squad.team], training:snapshot().members.map(({trust,...build})=>build) };
  const {teamLimit,banned,...options}=session.overrides[catalog.current.id]||{}
  if(action==="start" && options && Object.keys(options).length){
    if((options.initialSp!=null||options.dpRate||options.move_speed)&&!session.live.trialModifiers)return flash(t("请重新加载插件","Reload the plugin"))
    if(!session.live.trialOptions || ((options.max_hp||options.atk||options.def)&&!session.live.enemyRules) || (options.customSquad&&!session.live.customSquad))return flash(t("请重新加载插件","Reload the plugin"))
    Object.assign(payload,{trialOptions:options})
  }
  session.requestGeneration++;
  session.sending = true;
  try {
    // Reloading mid-request loses the response, so mark the tab before sending.
    sessionStorage.unconfirmed = "1";
    let reply = await postBattle(payload);
    if(previous&&reply.connected&&!reply.error&&!reply.suspended){
      sessionStorage.removeItem("unconfirmed")
      const until=Date.now()+30000
      while(Date.now()<until){
        await new Promise(resolve=>setTimeout(resolve,350))
        try{reply=await json("battle")}catch{session.live=null;break}
        // Concurrent tabs may hold the status lock during scene transitions.
        if(reply.error==="busy")continue
        if(!reply.connected||reply.error||reply.suspended||reply.instance!==previous.payload.instance||reply.notice==="launch-failed")break
        session.live=reply
        if(reply.ready&&!reply.owned&&!reply.queued&&reply.phase===0){
          sessionStorage.unconfirmed="1"
          action="start"
          reply=await postBattle(previous.payload)
          break
        }
      }
      if(action==="end"){flash(t("请求未执行","Request rejected"));return}
    }
    if (reply.error === "unconfirmed" || (!reply.connected && !reply.error && !reply.suspended)) throw Error();
    sessionStorage.removeItem("unconfirmed");
    if (reply.suspended) {
      session.live = { ...session.live, connected:reply.connected, suspended: true, ready: false };
      return;
    }
    if (reply.connected) session.live = reply;
    else if (reply.error) session.live = null;
    if (reply.connected && !reply.error && action === "start") {
      if(payload.action==="start")last={payload,context:context??""}
      const run=previous?.context??context
      if(run&&reply.id)void storeRun(reply.id,run).catch(()=>flash(t("未保存布阵记录","Plan snapshot unavailable")))
      preferences.mode = "live";
    }
    if (reply.error) {
      flash(
        reply.error === "preset"
          ? t("暂不支持预设关卡", "Preset stage unavailable")
          : t("请求未执行", "Request rejected") + " · " + reply.error,
      );
    } else flash(action === "start" ? t("启动请求已接收", "Launch queued") : t("正在返回", "Returning"));
  } catch {
    session.uncertain = true;
    session.live = null;
    flash(t("未确认执行结果，请检查系统页", "No confirmation. Check System."));
  } finally {
    session.sending = false;
  }
}
