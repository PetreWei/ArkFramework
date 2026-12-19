import { join } from 'node:path'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { args, cn, locales, main, read, write, fresh, characters, table } from './data.mjs'
import { database } from './build_offline_catalog.mjs'
import { levelFiles, levelKey, regions } from './build_previews.mjs'
import { Briefings } from './briefing.mjs'
import { clean, elite, inspection } from './inspection.mjs'

const point = (p) => [p.col, p.row]
const offset = (v) => [v?.x ?? 0, v?.y ?? 0]
const checkpoints = [
  'MOVE',
  'WAIT_FOR_SECONDS',
  'WAIT_FOR_PLAY_TIME',
  'WAIT_CURRENT_FRAGMENT_TIME',
  'WAIT_CURRENT_WAVE_TIME',
  'DISAPPEAR',
  'APPEAR_AT_POS',
  'ALERT',
  'PATROL_MOVE',
  'WAIT_BOSSRUSH_WAVE',
]
function routeData(route) {
  if (!route) return null
  const steps = []
  for (const step of route.checkpoints ?? []) {
    if (!step) continue
    const kind = checkpoints[step.type] ?? step.type
    const spatial = ['MOVE', 'APPEAR_AT_POS', 'PATROL_MOVE', 'MAP_OFFSET_MOVE'].includes(kind)
    const entry = [kind, spatial && step.position ? point(step.position) : (step.time ?? 0)]
    const reach = offset(step.reachOffset)
    if (spatial && reach.some(Boolean) && !step.randomizeReachOffset) entry.push(reach)
    steps.push(entry)
  }
  const spawn = offset(route.spawnOffset)
  return {
    spawnOffset: spawn.some(Boolean) ? spawn : undefined,
    mode: ['WALK', 'FLY'][route.motionMode] ?? route.motionMode,
    start: point(route.startPosition),
    end: point(route.endPosition),
    steps,
    diagonal: route.allowDiagonalMove ?? false,
  }
}
const fields = new Set([
  'massLevel',
  'baseAttackTime',
  'attackSpeed',
  'blockVolume',
  'maxHp',
  'atk',
  'def',
  'magicResistance',
  'moveSpeed',
  'lifePointReduce',
  'rangeRadius',
  'viewRadius',
  'applyWay',
  'motion',
  'notCountInTotal',
])
function enemyDetails(ref, db) {
  const layers =
    ref.useDb === false
      ? []
      : (db[ref.id] ?? []).filter((r) => r.level <= (ref.level ?? 0)).map((r) => r.enemyData)
  const base = {},
    changes = {}
  for (const layer of [...layers, ref.overwrittenData ?? {}]) {
    for (const [k, item] of Object.entries({ ...layer, ...layer.attributes })) {
      if (!fields.has(k) && !k.endsWith('Immune')) continue
      if (!item?.m_defined || item.m_value == null) continue
      const value = item.m_value
      if (layer === ref.overwrittenData && k in base && base[k] !== value) changes[k] = [base[k], value]
      base[k] = value
    }
  }
  const { applyWay, motion, notCountInTotal, ...values } = base
  const immune = []
  for (const k of Object.keys(values))
    if (k.endsWith('Immune')) {
      if (values[k]) immune.push(k)
      delete values[k]
    }
  return { applyWay, motion, notCountInTotal, values, immune, changes }
}

// Nominal clock in seconds. Keep unknown clear waits separate from delays.
const seconds = (n) => Number(n.toFixed(3))
function timeline(level) {
  const result = {}
  let cursor = 0,
    gates = 0
  for (const [wi, w] of (level.waves ?? []).entries()) {
    cursor += w.preDelay || 0
    const start = cursor,
      initial = gates
    let pending = false,
      item
    for (const [fi, f] of (w.fragments ?? []).entries()) {
      cursor += f.preDelay || 0
      let span = 0,
        barrier = false
      const groups = []
      for (const a of f.actions ?? []) {
        if (!a || a.managedByScheduler === false) continue
        const delay = a.preDelay || 0
        let duration = 0
        if (['SPAWN', 0].includes(a.actionType)) {
          duration = Math.max(0, (a.count ?? 1) - 1) * (a.interval || 0)
          pending ||= !a.dontBlockWave
          const group = a.randomSpawnGroupKey,
            pack = a.randomSpawnGroupPackKey
          if (group || pack || a.hiddenGroup)
            groups.push([a.key, a.routeIndex, delay, group, pack, a.weight, a.hiddenGroup])
        } else if (['PREVIEW_CURSOR', 1].includes(a.actionType)) duration = 0.3
        span = Math.max(span, delay + duration)
        barrier ||= Boolean(a.blockFragment)
      }
      item = { start: seconds(cursor), gates }
      if (gates === initial) item.waveOffset = seconds(cursor - start)
      if (groups.length) item.groups = groups
      if (barrier) {
        item.barrier = true
        gates++
      }
      result[wi + 1 + ':' + (fi + 1)] = item
      cursor += span
    }
    cursor += w.postDelay || 0
    const limit = w.maxTimeWaitingForNextWave ?? -1
    if (pending && limit !== 0 && wi + 1 < level.waves.length) {
      item.clear = limit
      gates++
    }
  }
  return result
}
function blackboard(row) {
  return Object.fromEntries(
    (row.blackboard ?? []).filter((b) => b?.key).map((b) => [b.key, b.valueStr || b.value]),
  )
}
function mapRules(level, difficulty, stats, blocked) {
  const { map, tiles } = level.mapData
  const tileParams = {},
    runes = []
  map.toReversed().forEach((row, i) =>
    row.forEach((idx, x) => {
      const tile = tiles[idx],
        y = i
      if (tile.isNonebuildableLike) blocked.push([x, y])
      const fields = blackboard(tile)
      if (Object.keys(fields).length) tileParams[[x, y]] = fields
    }),
  )
  for (const rune of level.runes ?? []) {
    if (!rune?.key || !['ALL', difficulty].includes(rune.difficultyMask)) continue
    const key = rune.key,
      params = blackboard(rune)
    runes.push([key, params])
    if (key === 'global_forbid_location') {
      // Rune locations are (row,column), the public coordinates are (x,y).
      for (const [, a, b] of String(params.location).matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*\)/g)) {
        const x = Number(b),
          y = Number(a)
        if (x < map[map.length - 1 - y]?.length && !blocked.some(([i, j]) => i === x && j === y))
          blocked.push([x, y])
      }
    }
    const stat = { global_initial_cost_add: 'initialCost', global_placable_char_num_add: 'characterLimit' }[key]
    const v = params.value
    if (!Number.isInteger(v)) continue
    if (stat in stats) stats[stat] = Math.max(0, stats[stat] + v)
    else if (['global_lifepoint', 'gbuff_lifepoint'].includes(key) && v > 0) stats.maxLifePoint = v
  }
  return { runes, tileParams }
}
function extract(level, hard, db, difficulty) {
  const grid = level.mapData,
    stats = {}
  for (const k of [
    'initialCost',
    'maxCost',
    'maxLifePoint',
    'characterLimit',
    'costIncreaseTime',
    'moveMultiplier',
  ])
    if (typeof level.options?.[k] === 'number') stats[k] = level.options[k]
  const fixed = (hard && level.hardPredefines) || level.predefines || {}
  const blocked = (level.tilesDisallowToLocate ?? []).filter((p) => 'col' in p).map(point)
  const devices = {}
  for (const unit of [...(fixed.characterInsts ?? []), ...(fixed.tokenInsts ?? [])]) {
    if (!unit.position || unit.hidden) continue
    const pos = point(unit.position)
    devices[pos] = unit.inst?.characterKey ?? null
    blocked.push(pos)
  }
  const rows = (fn) => grid.map.map((row) => row.map((i) => fn(grid.tiles[i])).join(''))
  function masks(field, names) {
    return rows((tile) => {
      const value = tile[field]
      const index = Number.isInteger(value) ? value : names.indexOf(value)
      return index >= 0 && index < names.length ? index : '?'
    })
  }
  const deployment = masks('buildableType', ['NONE', 'MELEE', 'RANGED', 'ALL'])
  const mobility = masks('passableMask', ['NONE', 'WALK_ONLY', 'FLY_ONLY', 'ALL'])
  const walk = mobility.map((row) => row.replace(/./g, (c) => ('13'.includes(c) ? '1' : '0')))
  const heights = rows((t) => (['HIGHLAND', 1].includes(t.heightType) ? 1 : 0))
  const enemies = {}
  for (const r of level.enemyDbRefs ?? []) if (r?.id) enemies[r.id] = enemyDetails(r, db)
  const rules = mapRules(level, difficulty || (hard ? 'FOUR_STAR' : 'NORMAL'), stats, blocked)
  return {
    ...rules,
    timeline: timeline(level),
    heights,
    deployment,
    mobility,
    devices,
    enemies,
    stats,
    blocked,
    walk,
    excluded: level.excludeCharIdList ?? [],
    extraRoutes: (level.extraRoutes ?? []).map(routeData),
    routes: (level.routes ?? []).map(routeData),
  }
}
function timing(rank) {
  const sp = rank.spData
  return rank.skillType === 'PASSIVE' || !sp?.spCost
    ? null
    : [sp.initSp, sp.spCost, sp.spType, sp.increment, rank.duration, rank.skillType, sp.maxChargeTime]
}
function bonuses(rows) {
  const result = []
  for (const r of rows) {
    const v = Object.fromEntries((r.blackboard ?? []).map((b) => [b.key, b.value]))
    if ('sp' in v)
      result.push([
        elite(r.unlockCondition),
        r.unlockCondition.level,
        r.requiredPotentialRank + 1,
        v.sp,
        v['bpipe_e_2[locate].sp'] ?? 0,
      ])
  }
  return result
}
function metadata(data, chars) {
  const skills = table(data, 'skill'),
    equipment = table(data, 'battle_equip')
  const source = 'char_222_bpipe',
    upgrades = {},
    tokens = {},
    units = {},
    ranges = {}
  const base = bonuses(
    (chars[source]?.talents ?? []).flatMap((t) => t.candidates ?? []).filter((r) => r.prefabKey === '2'),
  )
  for (const mid of table(data, 'uniequip').charEquip[source] ?? []) {
    upgrades[mid] = (equipment[mid]?.phases ?? []).map((phase) =>
      bonuses(
        phase.parts
          .filter((p) => !p.isToken)
          .flatMap((p) => p.addOrOverrideTalentDataBundle?.candidates ?? [])
          .filter((r) => r.talentIndex === 1),
      ),
    )
  }
  const times = {}
  for (const [key, c] of Object.entries(chars)) {
    if (!key.startsWith('char_')) continue
    const ranks = (c.skills ?? []).map((s) => skills[s.skillId]?.levels ?? [])
    units[key] = {
      position: c.position,
      skills: ranks.map((rs) => rs.map((r) => r.rangeId)),
      phases: c.phases.map((p) => p.rangeId),
    }
    times[key] = ranks.map((rs) => rs.map(timing))
    const overrides = (c.skills ?? []).map((s) => s.overrideTokenKey)
    const shared = Object.keys(c.displayTokenDict ?? {})
      .filter((t) => !overrides.includes(t))
      .sort()
    if (shared.length || overrides.some(Boolean)) tokens[key] = [shared, overrides]
  }
  for (const [k, v] of Object.entries(table(data, 'range'))) ranges[k] = v.grids.map(point)
  return { units, timing: { source, base, upgrades, tokens, skills: times }, ranges }
}
export function generate(data, locales, previews, out) {
  fresh(out)
  const db = database(data),
    meta = metadata(data, characters(data))
  write(join(out, 'metadata.json'), meta)
  const handbook = table(data, 'enemy_handbook').enemyData
  const briefings = new Briefings(data, out)
  const notes = {}
  for (const [lang, region] of Object.entries({ 'zh-CN': 'cn', ...regions })) {
    const base = region === 'cn' ? data : join(locales, region, 'gamedata')
    const chars = table(base, 'character')
    briefings.locale(lang, base, chars)
    const enemies = table(base, 'enemy_handbook').enemyData
    const patch = join(base, 'excel/char_patch_table.json')
    const patched = existsSync(patch) ? { ...chars, ...read(patch).patchChars } : chars
    inspection(base, lang, out, patched, enemies)
    const descriptions = {}
    for (const [k, v] of Object.entries(chars)) if (k.startsWith('trap_')) descriptions[k] = v.name
    for (const [k, e] of Object.entries(enemies)) {
      const parts = Object.values(e.abilityList ?? {})
        .map((a) => clean(a.text))
        .filter(Boolean)
      const text = [...new Set(parts)].join('\n') || clean(e.ability)
      if (text) descriptions[k] = text
    }
    write(join(out, 'stage-abilities-' + lang + '.json'), descriptions)
    for (const [k, s] of Object.entries(table(base, 'stage').stages)) {
      if (s.description) (notes[k] ??= {})[lang] = clean(s.description)
    }
  }
  const stages = table(data, 'stage').stages,
    levels = new Map()
  for (const [key, s] of Object.entries(stages))
    if (s.levelId && !s.isStoryOnly) levels.set(key, levelKey(s.levelId))
  for (const r of read(join(previews, 'metadata.json')))
    if (r.preview === 'level' && r.kind !== 'internal') levels.set(r.id, r.levelKey)
  for (const r of Object.values(table(data, 'story_review_meta').trainingCampData.stageData))
    levels.set(r.stageId, levelKey(r.levelId))
  const files = levelFiles(data)
  let count = 0
  for (const [key, path] of levels) {
    if (!files.has(path)) continue
    const level = read(files.get(path))
    if (!level.mapData) continue
    const s = stages[key]
    const doc = extract(level, key.endsWith('#f#'), db, s?.diffGroup === 'EASY' ? 'EASY' : s?.difficulty)
    for (const [id, profile] of Object.entries(doc.enemies)) {
      const damage = handbook[id]?.damageType
      if (damage?.length) profile.damage = damage
    }
    const entries = briefings.stage(key, level)
    if (entries.length) doc.briefings = entries
    if (/[\\/]/.test(key)) throw Error('Invalid stage ID: ' + key)
    write(join(out, 'stage-' + key + '.json'), { ...doc, id: key, notes: notes[key] ?? {} })
    count++
  }
  for (const f of readdirSync(out))
    if (f.startsWith('stage-') && statSync(join(out, f)).size > 1024 * 1024)
      throw Error('Oversized tactical document: ' + f)
  console.log(count, 'tactical documents,', Object.keys(meta.units).length, 'operator profiles')
}
if (main(import.meta.url)) {
  const opts = args({ data: cn, locales, previews: 'runtime/data/previews-v1', output: undefined })
  generate(opts.data, opts.locales, opts.previews, opts.output)
}
