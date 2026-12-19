// Build a read-only index of scheduled spawns in local game data.
import { join, sep } from 'node:path'
import { readdirSync } from 'node:fs'
import { atomic, read, table } from './data.mjs'

function difficulty(stage) {
  if (stage.difficulty !== 'NORMAL')
    return { FOUR_STAR: '突袭', SIX_STAR: '六星' }[stage.difficulty] ?? stage.difficulty
  return { EASY: '剧情', NORMAL: '标准', TOUGH: '磨难' }[stage.diffGroup] ?? '普通'
}
const seconds = (value) => (Number.isInteger(value) ? value.toFixed(1) : value)
function* spawns(level, names) {
  for (const [wi, w] of (level.waves ?? []).entries()) {
    for (const [fi, f] of (w.fragments ?? []).entries()) {
      for (const a of f.actions ?? []) {
        if (a?.actionType !== 'SPAWN') continue
        const key = a.key || '?'
        const conditional =
          a.randomSpawnGroupKey ||
          a.hiddenGroup ||
          [a.randomType, a.refreshType].some((t) => t != null && t !== 'ALWAYS')
        yield [
          'A',
          wi + 1,
          fi + 1,
          seconds(a.preDelay),
          a.count,
          seconds(a.interval),
          a.routeIndex,
          key,
          names[key]?.name || key,
          Number(Boolean(conditional)),
        ]
      }
    }
  }
}
const [data, output] = process.argv.slice(2)
if (!output) throw Error('Expected GAMEDATA OUTPUT')
const stages = table(data, 'stage').stages,
  names = table(data, 'enemy_handbook').enemyData
const dir = join(data, 'levels')
const paths = new Map(
  readdirSync(dir, { recursive: true })
    .filter((p) => p.endsWith('.json'))
    .map((p) => [p.slice(0, -5).split(sep).join('/').toLowerCase(), join(dir, p)]),
)
const lines = ['ARK_WAVES_2']
const emit = (fields) =>
  lines.push(
    fields
      .map((v) =>
        String(v ?? '')
          .trim()
          .replace(/\s+/g, ' '),
      )
      .join('\t'),
  )
let total = 0,
  actions = 0,
  missing = 0,
  empty = 0
for (const [key, s] of Object.entries(stages)) {
  const file = paths.get(s.levelId?.toLowerCase())
  if (!file) {
    missing++
    continue
  }
  const level = read(file)
  const rows = [...spawns(level, names)]
  if (!rows.length) {
    empty++
    continue
  }
  emit([
    'S',
    key,
    s.code || key,
    s.name || '-',
    difficulty(s),
    Number(Boolean(Object.keys(level.branches ?? {}).length)),
    s.levelId,
  ])
  rows.forEach(emit)
  total++
  actions += rows.length
}
if (!total) throw Error('No indexed stages')
atomic(output, lines.join('\n') + '\n')
console.log(total, 'stages,', actions, 'spawn records,', missing, 'missing levels,', empty, 'without main spawns')
