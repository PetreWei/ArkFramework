import { existsSync, readdirSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import { args, cn, fresh, locales, main, read, table, write } from './data.mjs'
import { database, detail } from './build_offline_catalog.mjs'
import { eventCategory } from './build_stage_order.mjs'
import { records } from './build_resource_index.mjs'

export const levelKey = (path) => path.toLowerCase().replace(/\.json$/, '')
export const identity = (r) => r.stageId || r.id
export const regions = { 'zh-TW': 'tw', en: 'en', ja: 'jp', ko: 'kr' }
export function levelFiles(root) {
  const dir = join(root, 'levels')
  return new Map(
    readdirSync(dir, { recursive: true })
      .filter((f) => /^level_.*\.json$/i.test(basename(f)))
      .map((f) => [levelKey(f.split(sep).join('/')), join(dir, f)]),
  )
}
export function* sources(root) {
  const events = table(root, 'activity')
  for (const r of Object.values(table(root, 'handbook_info').handbookStageData)) yield ['STORY', 'memory', '', r]
  for (const r of Object.values(events.actFunData?.stages ?? {})) {
    if (!r.levelId || r.isStoryOnly) continue
    const year = String(2019 + Number(r.stageId.split('_')[0].slice(3, -3)))
    yield ['APRIL', 'april_' + year, year, { ...r, isPredefined: true }]
  }
  const design = events.activity.TYPE_ACT42D0?.act42d0
  for (const group of ['stageInfoData', 'challengeInfoData'])
    for (const r of Object.values(design?.[group] ?? {}))
      yield ['DESIGN', 'act42d0', events.basicInfo.act42d0.name, r]
  for (const r of Object.values(table(root, 'roguelike').stages))
    yield ['ROGUELIKE', 'act12d6', events.basicInfo.act12d6.name, r]
  const topics = table(root, 'roguelike_topic')
  for (const [key, info] of Object.entries(topics.details))
    for (const r of Object.values(info.stages)) yield ['ROGUELIKE', key, topics.topics[key].name, r]
  for (const [key, info] of Object.entries(table(root, 'sandbox').sandboxActTables))
    for (const r of Object.values(info.stageDatas)) yield ['SANDBOX', key, events.basicInfo[key].name, r]
  if (existsSync(join(root, 'excel/crisis_v2_table.json')))
    for (const s of Object.values(table(root, 'crisis_v2').recalRuneData?.seasons ?? {}))
      for (const r of Object.values(s.stages))
        yield [
          'HOLO',
          s.seasonId,
          '#' + s.seasonCode,
          { ...r, code: r.levelCode, name: r.levelName.replace(/^#+/, '') },
        ]
  if (!existsSync(join(root, 'excel/sandbox_perm_table.json'))) return
  const perm = table(root, 'sandbox_perm')
  for (const series of Object.values(perm.detail))
    for (const [key, info] of Object.entries(series)) {
      const title = perm.basicInfo[key].topicName ?? key
      for (const r of Object.values(info.stageData)) if (r.levelId) yield ['SANDBOX', key, title, r]
      for (const r of Object.values(info.subStageData ?? {}))
        yield ['SANDBOX', key, title, { ...r, stageId: r.subStageId, code: r.subStageId }]
    }
}
export function recordKind(category, key, fileOnly) {
  if (key.endsWith('_autochess_enemy_data')) return 'internal'
  if (fileOnly && ['COOP', 'AUTOCHESS'].includes(category)) return 'asset'
  return key.startsWith('s2_') || fileOnly || key.startsWith('map_level_') ? 'layout' : 'operation'
}
export function build(root, out, resources, langs) {
  fresh(out)
  const stages = table(root, 'stage').stages,
    areas = table(root, 'activity').basicInfo
  const base = new Set([...records(root)].filter((r) => r[0] === 'S').map((r) => r[1]))
  const paths = new Set([...base].map((id) => levelKey(stages[id].levelId)))
  const files = levelFiles(root),
    db = database(root),
    rows = new Map(),
    covered = new Set()
  const save = (key, doc) => write(join(out, 'stage-' + key + '.json'), doc)
  function add(id, category, zone, area, r, extra) {
    if (base.has(id)) return
    if (rows.has(id) || !id || !/^[a-z0-9_#-]+$/i.test(id)) throw Error(id)
    const path = levelKey(r.levelId || '')
    const item = {
      id,
      category,
      zone,
      area: area || zone,
      name: r.name || '',
      code: r.code || id,
      levelKey: path,
      kind: recordKind(category, id, extra.fileOnly),
      preview: 'record',
      ...extra,
    }
    if (files.has(path)) {
      const level = read(files.get(path))
      if (level.mapData) {
        save(id, detail(id, level, db))
        covered.add(path)
        item.preview = 'level'
        if (category === 'STORY' || r.isPredefined) {
          item.presetRoster = ['characterInsts', 'characterCards']
            .flatMap((k) => level.predefines?.[k] ?? [])
            .map((u) => u.inst?.characterKey)
            .filter(Boolean)
          item.preset = true
        }
      }
    }
    rows.set(id, item)
  }
  for (const [key, r] of Object.entries(stages)) {
    if (base.has(key) || r.isStoryOnly) continue
    const event = key.split('_')[0]
    if (event === 'easy') {
      const parent = base.has(key.slice(5)) ? key.slice(5) : 'main_' + key.slice(5)
      if (base.has(parent)) {
        add(key, 'MAIN', stages[parent].zoneId, '', r, { parent, variant: 'easy' })
        continue
      }
    }
    const a = areas[event]
    if (r.stageType !== 'ACTIVITY' || !a) throw Error('Unclassified supplemental stage ' + key)
    add(key, eventCategory(event, a.type, a.displayType), event, a.name, r, {
      family: key.split('#')[0],
      variant: r.difficulty ?? 'NORMAL',
    })
  }
  if (resources && existsSync(resources))
    for (const r of read(resources)) {
      const id = r.stageId,
        item = rows.get(id)
      if (
        item?.variant !== 'easy' ||
        item.preview !== 'record' ||
        levelKey(r.levelId) !== levelKey(stages[id].levelId)
      )
        continue
      const cells = r.tiles.map((line) =>
        line.map((t) => ({
          key: t.tileKey,
          terrain: ['NONE', 'MELEE', 'RANGED', 'ALL'][t.buildableType] ?? 'NONE',
        })),
      )
      save(id, {
        id,
        cells,
        routes: [],
        enemies: [],
        events: [],
        waves: 0,
        total: 0,
        branchCount: 0,
        conditional: 0,
      })
      item.preview = 'map'
    }
  const replacements = new Set()
  for (const [cat, zone, area, r] of sources(root)) {
    const key = identity(r),
      family = r.linkedStageId || key
    add(key, cat, zone, area, r, {
      operator: r.charId ?? null,
      family,
      variant: r.isElite ? 'emergency' : 'NORMAL',
    })
    for (const [i, path] of (r.levelReplaceIds ?? []).entries()) {
      if (replacements.has(levelKey(path)) || !files.has(levelKey(path))) continue
      replacements.add(levelKey(path))
      add(
        'map_' + basename(path, '.json'),
        cat,
        zone,
        area,
        { ...r, levelId: path },
        { family, variant: 'R' + (i + 1), sourceId: key },
      )
    }
  }
  const folders = {
    'obt/rune': 'CRISIS',
    'obt/crisis': 'CRISIS',
    'activities/act17d1': 'MULTI',
    'activities/act5d1': 'CRISIS',
    'activities/act38rune': 'CRISIS',
    'activities/act2multi': 'COOP',
  }
  for (const path of [...files.keys()].sort()) {
    if (covered.has(path) || paths.has(path)) continue
    const parts = path.split('/'),
      zone = parts[1],
      cat = zone.includes('autochess') ? 'AUTOCHESS' : folders[parts.slice(0, 2).join('/')]
    if (!cat || !read(files.get(path)).mapData) continue
    const code = parts.at(-1).replace(/^level_/, '')
    add('map_' + zone + '_' + code, cat, zone, areas[zone]?.name, { levelId: path, code }, { fileOnly: true })
  }
  for (const [locale, region] of Object.entries(regions)) {
    const local = join(langs, region, 'gamedata')
    if (!existsSync(local)) continue
    const events = table(local, 'activity').basicInfo,
      localized = table(local, 'stage').stages
    for (const [key, item] of rows) {
      if (events[item.zone]?.name) (item.areas ??= {})[locale] = events[item.zone].name
      if (localized[key]?.name) (item.names ??= {})[locale] = localized[key].name
    }
    for (const [, , area, r] of sources(local)) {
      const item = rows.get(identity(r))
      if (item && r.name) {
        ;(item.names ??= {})[locale] = r.name
        if (area) (item.areas ??= {})[locale] = area
      }
    }
  }
  const items = [...rows.values()]
  for (const item of items)
    if (item.sourceId)
      for (const k of ['names', 'areas']) {
        const parent = rows.get(item.sourceId)
        if (parent[k]) item[k] = parent[k]
      }
  const training = new Set([...files.keys()].filter((p) => /^obt\/training\/level_mechanism_[1-7]$/.test(p)))
  write(join(out, 'metadata.json'), items)
  const counts = (k) =>
    Object.fromEntries(Object.entries(Object.groupBy(items, (r) => r[k])).map(([key, list]) => [key, list.length]))
  const report = {
    baseRecords: base.size,
    baseLevels: paths.size,
    files: files.size,
    added: items.length,
    levels: covered.size,
    byCategory: counts('category'),
    byKind: counts('kind'),
    byCoverage: counts('preview'),
    missing: items.filter((r) => r.preview === 'record').map((r) => r.id),
    training: training.size,
    unassigned: [...files.keys()].filter((k) => !paths.has(k) && !covered.has(k) && !training.has(k)).sort(),
  }
  write(join(out, 'coverage.json'), report)
  console.log(items.length, 'supplemental records')
}
if (main(import.meta.url)) {
  const opts = args({ data: cn, resources: '../ArknightsGameResource/levels.json', locales, output: undefined })
  build(opts.data, opts.output, opts.resources, opts.locales)
}
