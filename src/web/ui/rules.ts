import {workspace as ws} from "./main"
import {t, kind} from "./i18n"
import type {Member, Training} from "./roster"
import type {Stage} from "./stages"
import type {RuntimeSnapshot} from "./workspace"

export function neighbours(list:Stage[], active:Stage) {
  const sequence = list.filter(s => s.category === active.category && s.zone === active.zone &&
    kind(s) === kind(active)).sort((a, b) => a.code.localeCompare(b.code, "en", {numeric:true}));
  const index = sequence.indexOf(active);
  return [sequence[index - 1], sequence[index + 1]];
}

export function matchMeta(op:Training, filters:{branch:string;position:string;factions:string}) {
  return (!filters.branch || op?.branch === filters.branch) &&
    (!filters.position || op?.position === filters.position) &&
    (!filters.factions || !!op?.factions?.includes(filters.factions));
}

export const unlocked = (m:Member, [e, l]:[number,number]) => m.elite > e || (m.elite === e && m.level >= l);
export function defaults(id:string) {
  return {
    id,
    elite: 0,
    level: ws.training[id].levels[0],
    potential: 1,
    skill: 0,
    skillLevel: 1,
    module: "",
    moduleLevel: 0,
  };
}
export function limits(m:Member) {
  const op = ws.training[m.id],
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
  const op = ws.training[member.id];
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
  m.skill = skills.includes(wanted) ? wanted : skills[0] || 0;
  m.module = moduleChoice === "none" ? "" :
    (preferred || available.find(x => x.code.endsWith("-X")) || available[0])?.id || "";
  const {cap, max} = limits(m);
  m.skillLevel = cap || 1;
  m.moduleLevel = max;
  return m;
}

export function checked(rows:Member[]|null|undefined, ids:string[]):Record<string,Member> {
  if (!Array.isArray(rows) || rows.length !== ids.length) throw Error();
  return Object.fromEntries(
    rows.map((m, i) => {
      const op = ws.training[ids[i]];
      const inRange = (n:number, min:number, max:number) => Number.isInteger(n) && n >= min && n <= max;
      if (
        !op ||
        m.id !== ids[i] ||
        !inRange(m.elite, 0, op.levels.length - 1) ||
        !inRange(m.level, 1, op.levels[m.elite]) ||
        !inRange(m.potential, 1, 6) ||
        !inRange(m.skill, 0, op.skills.length) ||
        typeof m.module !== "string"
      )
        throw Error();
      const { cap, max } = limits(m);
      if (!inRange(m.skillLevel, 1, m.skill ? cap : 1) || !inRange(m.moduleLevel, m.module ? 1 : 0, max))
        throw Error();
      const {id,elite,level,potential,skill,skillLevel,module,moduleLevel} = m;
      return [id, {id,elite,level,potential,skill,skillLevel,module,moduleLevel}];
    }),
  );
}

export function canReturn(status:RuntimeSnapshot|null) {
  return status?.connected && !status.suspended && (status.queued || (status.owned && [1, 2].includes(status.phase ?? -1)));
}

export function launchBlock() {
  if (ws.uncertain) return t("正在确认上次操作，请勿重复发送", "Checking previous request");
  if (ws.sending) return t("请求处理中", "Request pending");
  if (ws.live?.suspended) return t("游戏已最小化，等待恢复", "Game minimized · Waiting for restore");
  if (!ws.live?.connected || !ws.live.instance) return t("等待插件连接", "Connecting to plugin");
  if (ws.live.queued || ws.live.owned) return t("本地战斗进行中", "Battle in progress");
  if (!ws.live.ready) return t("请先返回游戏主页", "Return to the game home screen");
  if (!ws.current) return t("请选择关卡", "Select a stage");
  if (ws.current.preset) return t("暂不支持预设关卡", "Preset stage unavailable");
  if (!ws.team.length) return t("请先添加干员", "Add an operator");
  if (!ws.presets.length || !ws.live.training || !ws.team.every(id => ws.training[id]))
    return t("练度数据不可用", "Training data unavailable");
  return "";
}
