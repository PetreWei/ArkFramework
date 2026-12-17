import {maxSquadMembers} from "./capacity"
import {catalog, session, squad} from "./stores"
import {t, kind, roles} from "./i18n"
import type {Member, Training, Operator} from "./roster"
import {capability,type Stage} from "./stages"
import type {RuntimeSnapshot} from "./workspace"

const stageOrder = new Intl.Collator("en", {numeric:true})
function previewOrder(s:Stage) {
  if(!s.preview)return 0
  if(s.variant==="NORMAL")return 1
  if(s.variant==="emergency")return 2
  return 3
}
export function byOperation(a:Stage,b:Stage) {
  return (a.order??Infinity)-(b.order??Infinity) || previewOrder(a)-previewOrder(b) || stageOrder.compare(a.id,b.id) || stageOrder.compare(a.zone??"",b.zone??"") || stageOrder.compare(a.code,b.code)
}
export function neighbours(list:Stage[], active:Stage) {
  // Match the chapter dropdown, independent of the current search and chapter.
  const difficulty = kind(active)
  const family=(s:Stage)=>s.category==="MAIN" ? s.code.match(/^(TR|H|S)(?=\d|-)/i)?.[0] ?? "" : ""
  const route=family(active)
  const sequence = list.filter(s => s.category === active.category && (s.kind==="asset")===(active.kind==="asset") && family(s) === route && kind(s) === difficulty)
    .sort(byOperation)
  const index = sequence.indexOf(active)
  return index < 0 ? [undefined,undefined] : [sequence[index-1],sequence[index+1]]
}

export function matchMeta(op:Training, filters:{branch:string;position:string;factions:string}) {
  return (!filters.branch || (op?.branchId || op?.branch) === filters.branch) &&
    (!filters.position || op?.position === filters.position) &&
    (!filters.factions || !!op?.factions?.includes(filters.factions));
}

export const unlocked = (m:Member, [e, l]:[number,number]) => m.elite > e || (m.elite === e && m.level >= l);
export function lastUnlockedSkill(m:Member) {
  const skills=catalog.training[m.id].skills
  for(let i=skills.length-1;i>=0;--i) {
    if(unlocked(m,skills[i].gate)) return i+1
  }
  return 0
}
export function defaults(id:string) {
  const op=catalog.training[id]
  const elite=op.levels.length-1
  const m:Member={id,elite,level:op.levels[elite],potential:6,trust:200,skill:0,skillLevel:1,module:"",moduleLevel:0}
  m.skill=lastUnlockedSkill(m)
  m.module=op.modules.find(mod=>mod.max>0 && unlocked(m,mod.gate))?.id ?? ""
  const {cap,max}=limits(m)
  return {...m,skillLevel:cap||1,moduleLevel:max}
}
export function limits(m:Member) {
  const op = catalog.training[m.id],
    skill = op.skills[m.skill - 1],
    mod = op.modules.find((x) => x.id === m.module);
  let cap = 0;
  if (skill && unlocked(m, skill.gate)) {
    cap = 1;
    for (const gate of skill.ranks) {
      if (!unlocked(m, gate) || cap === 10) break;
      cap++;
    }
  }
  return { cap, max: mod && unlocked(m, mod.gate) ? mod.max : 0 };
}
export function promote(member:Member, full:boolean, skillChoice = "", moduleChoice = "") {
  const op = catalog.training[member.id];
  const elite = op.levels.length - 1;
  const m = { ...member, elite, level: op.levels[elite] };
  if (!full) return m;
  m.potential = 6;
  const skills = op.skills.map((s,i) => unlocked(m,s.gate) ? i + 1 : 0).filter(Boolean);
  const available = op.modules.filter(x => unlocked(m,x.gate));
  const preferred = moduleChoice
    ? available.find(x => x.code.endsWith("-" + moduleChoice))
    : available.find(x => x.id === m.module);
  const wanted = Number(skillChoice) || m.skill;
  m.skill = skills.includes(wanted) ? wanted : skills.at(-1) || 0;
  m.module = moduleChoice === "none" ? "" :
    (preferred || available[0])?.id || "";
  const {cap, max} = limits(m);
  m.skillLevel = cap || 1;
  m.moduleLevel = max;
  return m;
}

export function checked(rows:Member[]|null|undefined, ids:string[]):Record<string,Member> {
  if (!Array.isArray(rows) || rows.length !== ids.length) throw Error();
  return Object.fromEntries(
    rows.map((m, i) => {
      const op = catalog.training[ids[i]];
      const inRange = (n:number, min:number, max:number) => Number.isInteger(n) && n >= min && n <= max;
      if (
        !op ||
        m.id !== ids[i] ||
        !inRange(m.elite, 0, op.levels.length - 1) ||
        !inRange(m.level, 1, op.levels[m.elite]) ||
        !inRange(m.potential, 1, 6) ||
        (m.trust !== undefined && !inRange(m.trust, 0, 200)) ||
        !inRange(m.skill, 0, op.skills.length) ||
        typeof m.module !== "string"
      )
        throw Error();
      const { cap, max } = limits(m);
      if (!inRange(m.skillLevel, 1, m.skill ? cap : 1) || !inRange(m.moduleLevel, m.module ? 1 : 0, max))
        throw Error();
      // Older squads allowed an empty slot even when a skill was unlocked.
      const {id,elite,level,potential,skillLevel,module,moduleLevel} = m;
      const skill = m.skill || lastUnlockedSkill(m);
      return [id, {id,elite,level,potential,trust:m.trust ?? 200,skill,skillLevel,module,moduleLevel}];
    }),
  );
}

// Resolve inconsistent flags conservatively. A stale ready flag must never
// enable commands during a transition or a suspended connection.
export function runtimePhase(status:RuntimeSnapshot|null) {
  if (status?.suspended) return "suspended";
  if (!status?.connected) return "offline";
  if (status.phase === 3) return "returning";
  if (status.queued) return "queued";
  if (status.phase === 1) return "starting";
  if (status.phase === 2) return "active";
  if (status.owned) return "busy";
  if (status.phase === 4 && !status.ready) return "failed";
  return status.ready && status.instance ? "ready" : "waiting";
}

export function canReturn(status:RuntimeSnapshot|null) {
  const phase = runtimePhase(status);
  return phase === "queued" || (!!status?.owned && (phase === "starting" || phase === "active"));
}

type SessionStatus = {launcher:number; native:number; phase:number}

// Prefer the live core and session over the tray's cached observation.
export function sessionState(data?:SessionStatus) {
  if(!data)return "offline"
  if(data.native)return "core"
  const phases = ["offline","starting","waiting","restart","loading","core","failed"] as const
  const tray = ["web","closed","starting","core","missing","failed","gameFirst","waiting","restart","loading","failed"] as const
  return (data.phase ? phases[data.phase] : tray[data.launcher]) ?? "offline"
}

export function authorizationHint() {
  return t("本地战斗需要 Windows 管理员授权，才能在游戏启动时加载插件。","Local battles require Windows administrator approval to load plugins when the game starts.")
}

export function launchTiming(data?:SessionStatus) {
  return sessionState(data)==="gameFirst"
    ? t("重启游戏时连接","Connect on restart")
    : t("下次启动时连接","Connect on next launch")
}

export function canConnect(data:(SessionStatus & {missingFiles:string[];managed:number})|undefined, connected:boolean) {
  return !!data && !connected && !data.native && !data.managed && !data.phase && !data.missingFiles.length &&
    ["closed","gameFirst","failed"].includes(sessionState(data))
}

export function companionLabel(data?:SessionStatus) {
  switch(sessionState(data)) {
    case "web": return t("仅 Web","Web only")
    case "closed": return t("游戏未启动","Game closed")
    case "starting": return t("连接中","Connecting")
    case "core": return t("核心已连接","Core online")
    case "missing": return t("缺少运行文件","Missing files")
    case "failed": return t("游戏连接失败","Connection failed")
    case "gameFirst": return t("游戏运行中，未连接","Game running · Offline")
    case "waiting": return t("等待游戏启动","Waiting for game")
    case "restart": return t("等待游戏重新启动","Waiting for next launch")
    case "loading": return t("正在加载","Loading")
    default: return t("未连接","Offline")
  }
}

export function connectionNotice(status:{suspended?:boolean;connected?:boolean}|null, data?:Parameters<typeof companionLabel>[0]) {
  if(status?.suspended)return t("游戏已最小化", "Minimized")
  if(!status?.connected)return companionLabel(data)
  return ""
}

export function squadRestriction(options?:Record<string,number>){
  if(!options)return ""
  if(options.teamLimit && squad.team.length>options.teamLimit)
    return t("编队人数上限","Squad limit")+" · "+squad.team.length+"/"+options.teamLimit
  if(options.banned){
    const banned=Object.keys(roles).filter((_,i)=>options.banned & (1<<i))
    const conflicts=squad.team.map(lookup).filter(op=>op&&banned.includes(op.category))
    if(conflicts.length)return t("禁用职业","Banned classes")+" · "+conflicts.map(op=>op!.name).join(", ")
  }
  return ""
}
export function launchBlock() {
  if (session.uncertain) return t("请核对上次操作后解除锁定", "Review the last request before unlocking");
  if (session.sending) return t("请求处理中", "Request pending");
  switch (runtimePhase(session.live)) {
    case "offline":
    case "suspended": return connectionNotice(session.live);
    case "failed":
    case "waiting": return t("请先返回游戏主页", "Return to the game home screen");
    case "ready": break;
    default: return t("本地战斗进行中", "Battle in progress");
  }
  if (!catalog.current) return t("请选择关卡", "Select a stage");
  switch(capability(catalog.current,session.live)){
    case "preview":return t("仅供预览","Preview only")
    case "unsupported":return t("暂不支持","Unsupported")
    case "preset":if(!session.overrides[catalog.current.id]?.customSquad)return "";break
  }
  const restriction=squadRestriction(session.overrides[catalog.current.id])
  if(restriction)return restriction
  if (!squad.team.length) return t("请先添加干员", "Add an operator");
  if (!catalog.catalogReady || !session.live?.training || !squad.team.every(id => catalog.training[id]))
    return t("练度数据不可用", "Training data unavailable");
  return "";
}

export function valid(ids:unknown): ids is string[] {
  return (
    Array.isArray(ids) &&
    ids.length <= maxSquadMembers &&
    ids.every(lookup) &&
    new Set(ids.map((x) => base(lookup(x)!))).size === ids.length
  );
}
export const lookup = (id:string) => catalog.ops.find((o) => o.id === id);
export function base(o:Operator) {
  return o.code === "R001" ? "amiya" : o.id;
}
