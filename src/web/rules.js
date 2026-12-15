function neighbours(list, active) {
  const sequence = list.filter(s => s.category === active.category && s.zone === active.zone &&
    kind(s) === kind(active)).sort((a, b) => a.code.localeCompare(b.code, "en", {numeric:true}));
  const index = sequence.indexOf(active);
  return [sequence[index - 1], sequence[index + 1]];
}

function matchMeta(op, filters) {
  return (!filters.branch || op?.branch === filters.branch) &&
    (!filters.position || op?.position === filters.position) &&
    (!filters.factions || op?.factions?.includes(filters.factions));
}

const unlocked = (m, [e, l]) => m.elite > e || (m.elite === e && m.level >= l);
function defaults(id) {
  return {
    id,
    elite: 0,
    level: training[id].levels[0],
    potential: 1,
    skill: 0,
    skillLevel: 1,
    module: "",
    moduleLevel: 0,
  };
}
function limits(m) {
  const op = training[m.id],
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
function promote(member, full, skillChoice = "", moduleChoice = "") {
  const op = training[member.id];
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

function checked(rows, ids) {
  if (!Array.isArray(rows) || rows.length !== ids.length) throw Error();
  return Object.fromEntries(
    rows.map((m, i) => {
      const op = training[ids[i]];
      const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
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
      return [m.id, Object.fromEntries(Object.keys(defaults(m.id)).map((k) => [k, m[k]]))];
    }),
  );
}

function canReturn(status) {
  return status?.connected && !status.suspended && (status.queued || (status.owned && [1, 2].includes(status.phase)));
}

function launchBlock() {
  if (sending) return t("请求处理中", "Request pending");
  if (live?.suspended) return t("游戏已最小化，等待恢复", "Game minimized · Waiting for restore");
  if (!live?.connected || !live.instance) return t("等待插件连接", "Connecting to plugin");
  if (live.queued || live.owned) return t("本地战斗进行中", "Battle in progress");
  if (!live.ready) return t("请先返回游戏主页", "Return to the game home screen");
  if (!current) return t("请选择关卡", "Select a stage");
  if (current.preset) return t("暂不支持预设关卡", "Preset stage unavailable");
  if (!team.length) return t("请先添加干员", "Add an operator");
  if (!presets.length || !live.training || !team.every(id => training[id]))
    return t("练度数据不可用", "Training data unavailable");
  return "";
}
