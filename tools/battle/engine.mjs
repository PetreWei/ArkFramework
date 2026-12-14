// The engine and local data stay in their own checkouts. No npm install or copied assets.
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const base = path.resolve(import.meta.dirname, '../..');
const repo =
  [base, path.resolve(base, '..'), path.resolve(base, '../..')].find((dir) =>
    existsSync(path.join(dir, '.tools/wave-data/zh_CN/gamedata')),
  ) ?? base;
const engine = path.resolve(process.env.ARK_AUE || path.join(repo, '../Arknights-Universal-Engine'));
const data = path.resolve(process.env.ARK_GAMEDATA || path.join(repo, '.tools/wave-data/zh_CN/gamedata'));
const database =
  process.env.ARK_ENEMY_DB || path.join(repo, '../Arknights-Simulator/data/gamedata/enemy_database.json');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
registerHooks({
  resolve(name, ctx, next) {
    if (!/^@aue\/[a-z]+$/.test(name)) return next(name, ctx);
    const file = path.join(engine, 'packages', name.slice(5), 'src/index.js');
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
});
const { extractLevel } = await import('@aue/data');
const { OFFICIAL_SOURCE, matchContent, ROSTER } = await import('@aue/content');
const { createWorld, step, deployProblem } = await import('@aue/sim');
const enemyDb = read(database);
const handbook = read(path.join(data, 'excel/enemy_handbook_table.json'));
const levels = new Map();
const stages = [];
for (const [id, stage] of Object.entries(read(path.join(data, 'excel/stage_table.json')).stages)) {
  if (!stage.code || !stage.levelId || stage.diffGroup === 'TOUGH' || stage.difficulty === 'FOUR_STAR')
    continue;
  if (!/^[a-z0-9_/-]+$/i.test(stage.levelId)) continue;
  const file = path.join(data, 'levels', stage.levelId + '.json');
  if (!existsSync(file)) continue;
  levels.set(id, file);
  stages.push({ id, code: stage.code, name: stage.name });
}
export const catalog = { stages, roster: Object.entries(ROSTER).map(([id, r]) => ({ id, name: r.name })) };

async function training({ id, skill }) {
  if (!Object.hasOwn(ROSTER, id) || !Number.isInteger(skill) || skill < 0 || skill > 2)
    throw Error('请检查干员和技能编号');
  const t = await OFFICIAL_SOURCE.training(id);
  if (skill && !t.skills[skill]) throw Error(ROSTER[id].name + ' 没有该技能');
  return {
    id,
    build: {
      elite: t.phases.length - 1,
      level: t.phases.at(-1).maxLevel,
      potential: 6,
      trust: 100,
      skill: t.skills.length ? skill : -1,
      skillLevel: 10,
    },
  };
}

export async function begin(id, team) {
  if (!levels.has(id)) throw Error('找不到本地关卡');
  if (
    !Array.isArray(team) ||
    !team.length ||
    team.length > 12 ||
    new Set(team.map((t) => t.id)).size !== team.length
  )
    throw Error('请选择 1 至 12 名不同干员');
  const raw = extractLevel({ id, level: read(levels.get(id)), enemyDb, handbook, commit: 'local' });
  const deck = await Promise.all(team.map(training));
  const source = { ...OFFICIAL_SOURCE, levels: { [id]: raw } };
  const c = await matchContent({ level: id, difficulty: 'NORMAL', seed: 1, decks: [deck] }, { source });
  const w = createWorld(c, { seed: 1, players: 1 });
  const cards = c.decks[0].map((op, i) => ({
    op,
    name: ROSTER[deck[i].id].name,
    cost: c.operators[op].cost,
  }));
  const tiles = c.level.tiles.map((row) => row.map((t) => ({ key: t.key, build: t.buildable })));
  const p = w.players[0];
  const seen = new Set();
  function snapshot() {
    const units = w.units
      .filter((u) => !u.hidden && !u.spot)
      .map((u) => ({
        id: u.id,
        x: u.x,
        y: u.y,
        key: u.key,
        ally: u.owner === 0 && u.kind === 0,
        hp: Math.ceil(u.hp),
        max: u.maxHp,
        dir: u.dir,
        sp: u.skill?.sp,
      }));
    return {
      frame: w.frame,
      result: w.result,
      life: p.life,
      cost: p.cost,
      deployed: p.deployed,
      wave: w.sched.wave + 1,
      spawned: seen.size,
      units,
    };
  }
  function advance(frames, action) {
    if (!Number.isInteger(frames) || frames < 0 || frames > 60) throw Error('帧数无效');
    let cmd;
    if (action) {
      const { type, op, row, col, dir, unit } = action;
      if (type === 'deploy') {
        if (
          !c.decks[0].includes(op) ||
          ![row, col, dir].every(Number.isInteger) ||
          !tiles[row]?.[col] ||
          dir < 0 ||
          dir > 3
        )
          throw Error('部署位置或方向无效');
        cmd = { type, op, row, col, dir };
        const issue = deployProblem(w, c, 0, cmd);
        if (issue) {
          const reasons = {
            'already deployed': '已在场上',
            'not enough cost': '部署费用不足',
            'tile not buildable for this operator': '地形不适合该干员',
            'tile occupied': '地块已占用',
          };
          throw Error('无法部署 · ' + (reasons[issue] ?? issue));
        }
      } else if (
        ['retreat', 'skill'].includes(type) &&
        w.units.some((u) => u.id === unit && u.kind === 0 && u.owner === 0)
      ) {
        cmd = { type, unit };
      } else throw Error('请选择场上的己方单位');
    }
    for (let i = 0; i < Math.max(frames, cmd ? 1 : 0) && w.result < 0; i++) {
      step(w, c, i === 0 && cmd ? [[0, cmd]] : []);
      for (const u of w.units) if (u.kind === 1) seen.add(u.id);
    }
    return snapshot();
  }
  return { advance, initial: { tiles, cards, ...snapshot() } };
}
