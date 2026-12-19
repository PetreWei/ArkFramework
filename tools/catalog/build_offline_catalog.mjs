import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { dirname, join } from 'node:path'
import { args, characters, main, read, table, write } from './data.mjs'
import { generate } from './build_resource_index.mjs'
import { activities } from './build_stage_order.mjs'

function training(data) {
  const { subProfDict, equipDict } = table(data, 'uniequip'),
    teams = table(data, 'handbook_team')
  const gate = ({ phase, level }) => [Number(phase.split('_').at(-1)), level]
  const gates = (rows) => (rows ?? []).map((r) => gate(r.unlockCond))
  const ops = {}
  for (const [key, op] of Object.entries(characters(data))) {
    if (!key.startsWith('char_') || op.isNotObtainable) continue
    const ranks = gates(op.allSkillLvlup)
    ops[key] = {
      levels: op.phases.map((p) => p.maxLevel),
      skills: (op.skills ?? []).map((s) => ({
        gate: gate(s.unlockCond),
        ranks: ranks.concat(gates(s.levelUpCostCond)),
      })),
      modules: [],
      branch: subProfDict[op.subProfessionId]?.subProfessionName ?? null,
      position: op.position ?? null,
      factions: [op.nationId, op.groupId, op.teamId].filter(Boolean).map((k) => teams[k]?.powerName || k),
    }
  }
  for (const [id, m] of Object.entries(equipDict)) {
    const target = ops[m.tmplId || m.charId]
    if (target && m.type === 'ADVANCED')
      target.modules.push({
        id,
        name: m.uniEquipName,
        code: [m.typeName1, m.typeName2].filter(Boolean).join('-'),
        gate: gate({ phase: m.unlockEvolvePhase, level: m.unlockLevel }),
        max: Object.keys(m.itemCost ?? {}).length || 1,
      })
  }
  return ops
}

function grouping(key, s, zones, names, activity) {
  let zone = s.zoneId
  const z = zones[zone] ?? {}
  let title = [z.zoneNameFirst, z.zoneNameSecond].filter(Boolean).join(' ')
  const chapter = key.match(/^(?:main|sub|tough)_(1[5-9])-/)
  if (chapter && ['MAIN', 'SUB'].includes(s.stageType) && z.zoneNameSecond) {
    zone = 'main_' + chapter[1]
    title = '第十' + '零一二三四五六七八九'[Number(chapter[1]) % 10] + '章 ' + z.zoneNameSecond
  }
  const variant = key.endsWith('#f#')
    ? '突袭'
    : /#s#?$/.test(key)
      ? '六星'
      : key.startsWith('tough_')
        ? '磨难'
        : '普通'
  const row = {
    zone,
    area: names[zone] || title || zone,
    preset: !!s.isPredefined,
    category: s.stageType === 'SUB' ? 'MAIN' : s.stageType,
    variant,
  }
  if (s.stageType === 'ACTIVITY') {
    const { event, act, archive, category } = activity(key, zone)
    row.category = category
    if (archive) Object.assign(row, { zone: archive.retroId, area: archive.name })
    else if (act) Object.assign(row, { zone: event, area: act.name.replace(/·复刻$/, '') })
  }
  return row
}
function enemy(ref, db) {
  const { id, level = 0 } = ref
  const layers = ref.useDb === false ? [] : (db[id] ?? []).filter((d) => d.level <= level).map((d) => d.enemyData)
  if (ref.overwrittenData) layers.push(ref.overwrittenData)
  layers.reverse()
  function field(name, fallback = '—', attr = true) {
    for (const d of layers) {
      const item = (attr ? d.attributes : d)?.[name]
      if (item?.m_defined && item.m_value != null) {
        // These two game attributes use floating point labels even at whole values.
        if (['magicResistance', 'moveSpeed'].includes(name) && Number.isInteger(item.m_value))
          return item.m_value.toFixed(1)
        return String(item.m_value)
      }
    }
    return fallback
  }
  return {
    id,
    level,
    name: field('name', id, false),
    rank: field('levelType', '', false),
    hp: field('maxHp'),
    attack: field('atk'),
    defense: field('def'),
    resist: field('magicResistance'),
    speed: field('moveSpeed'),
    modified: !!ref.overwrittenData,
    count: 0,
    branchCount: 0,
  }
}
function points(route) {
  if (!route) return []
  const moves = (route.checkpoints ?? []).filter((c) => c?.type === 'MOVE').map((c) => c.position)
  return [route.startPosition, ...moves, route.endPosition].map((p) => [p.col, p.row])
}
export function detail(id, level, db) {
  const tiles = level.mapData.tiles.map((t) => ({ key: t.tileKey, terrain: t.buildableType }))
  const cells = level.mapData.map.map((row) => row.map((i) => tiles[i]))
  const routes = (level.routes ?? []).map(points)
  const enemies = [],
    indexes = new Map(),
    events = []
  function register(ref) {
    if (!indexes.has(ref.id)) indexes.set(ref.id, enemies.push(enemy(ref, db)) - 1)
    return indexes.get(ref.id)
  }
  for (const ref of level.enemyDbRefs ?? []) register(ref)
  function collect(fragments, wave, waveDelay, branch = '') {
    for (const [i, f] of (fragments ?? []).entries())
      for (const a of f.actions ?? []) {
        if (a.actionType !== 'SPAWN' || !a.key) continue
        const enemy = register({ id: a.key }),
          route = a.routeIndex ?? -1,
          count = a.count
        const conditional = !!(
          branch ||
          a.hiddenGroup ||
          a.randomSpawnGroupKey ||
          a.randomSpawnGroupPackKey ||
          a.managedByScheduler === false ||
          (a.randomType ?? 'ALWAYS') !== 'ALWAYS' ||
          (a.refreshType ?? 'ALWAYS') !== 'ALWAYS'
        )
        enemies[enemy][branch ? 'branchCount' : 'count'] += count
        events.push({
          wave,
          fragment: i + 1,
          branch,
          count,
          enemy,
          route: !branch && route >= 0 && route < routes.length ? route : -1,
          waveDelay,
          fragmentDelay: f.preDelay ?? 0,
          delay: a.preDelay,
          interval: a.interval,
          conditional,
        })
      }
  }
  const waves = level.waves ?? []
  waves.forEach((w, i) => collect(w.fragments, i + 1, w.preDelay))
  for (const [name, b] of Object.entries(level.branches ?? {})) collect(b.phases, 0, 0, name)
  return {
    id,
    cells,
    routes,
    waves: waves.length,
    enemies,
    events,
    total: enemies.reduce((n, e) => n + e.count, 0),
    branchCount: enemies.reduce((n, e) => n + e.branchCount, 0),
    conditional: events.reduce((n, e) => n + (e.conditional ? e.count : 0), 0),
  }
}

export function database(data) {
  const rows = read(join(data, 'levels/enemydata/enemy_database.json')).enemies
  return Object.fromEntries(rows.map((e) => [e.Key, e.Value.sort((a, b) => a.level - b.level)]))
}
function build(data, output) {
  const ops = training(data),
    zones = table(data, 'zone').zones,
    stages = table(data, 'stage').stages
  const names = Object.fromEntries(
    Object.entries(table(data, 'campaign').campaignZones).map(([k, v]) => [k, v.name]),
  )
  for (const m of table(data, 'medal').medalList) {
    const title = m.getMethod?.match(/【([^】]+)】/)?.[1]
    if (m.template === 'PassTower' && m.unlockParam?.length && title) names[m.unlockParam[0]] ??= title
  }
  for (const t of Object.values(table(data, 'climb_tower').towers))
    for (const id of [...(t.levels ?? []), ...(t.hardLevels ?? [])])
      if (stages[id]) names[stages[id].zoneId] = t.name
  const activity = activities(data),
    db = database(data),
    filters = {}
  const rows = generate(data, join(output, 'resource-index.tsv'))
  const folder = join(output, 'catalog-v1')
  mkdirSync(folder)
  for (const [type, key] of rows) {
    if (type !== 'S') continue
    if (!/^[a-z0-9_#-]+$/i.test(key)) throw Error('Invalid stage ' + key)
    const stage = stages[key]
    filters[key] = grouping(key, stage, zones, names, activity)
    write(
      join(folder, 'stage-' + key + '.json'),
      detail(key, read(join(data, 'levels', stage.levelId + '.json')), db),
    )
  }
  write(join(folder, 'metadata.json'), { ops, filters })
  console.log(Object.keys(filters).length, 'maps,', Object.keys(ops).length, 'operators')
}

if (main(import.meta.url)) {
  const { data, output } = args({ data: undefined, output: undefined })
  if (existsSync(output)) throw Error('Output already exists')
  mkdirSync(dirname(output), { recursive: true })
  const tmp = mkdtempSync(join(dirname(output), 'catalog-'))
  try {
    build(data, tmp)
    // A Windows indexer can briefly hold a handle to a newly written file.
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(tmp, output)
        break
      } catch (error) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 8 || existsSync(output)) throw error
        await sleep(100 * (attempt + 1))
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
