import { readFileSync, readdirSync } from 'node:fs'
import { join, parse } from 'node:path'
import { args, atomic, cn, main, read, root, table } from './data.mjs'
import { identity, levelKey, levelFiles, recordKind, sources } from './build_previews.mjs'
import { records } from './build_resource_index.mjs'
import { eventCategory, familyId, sequence } from './build_stage_order.mjs'
const ui = join(root, 'ui/src')
const text = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
export function audit(data, index, previews, sequencePath = join(ui, 'operation/stage/stageSequence.ts')) {
  const stages = table(data, 'stage').stages,
    rows = read(join(previews, 'metadata.json')),
    coverage = read(join(previews, 'coverage.json'))
  const [header, ...lines] = text(index).split('\n')
  const base = lines.filter((l) => l.startsWith('S\t')).map((l) => l.split('\t')[1])
  const native = new Set(base),
    expected = new Set([...records(data)].filter((r) => r[0] === 'S').map((r) => r[1]))
  const errors = {},
    known = new Set()
  function error(reason, value) {
    ;(errors[reason] ??= []).push(value)
  }
  if (base.length !== Number(header.split('\t')[1])) error('wrongIndexCount', base.length)
  for (const id of [...base, ...rows.map((r) => r.id)]) {
    if (known.has(id) && !errors.duplicateIds?.includes(id)) error('duplicateIds', id)
    known.add(id)
  }
  const stories = new Set(),
    required = new Set(),
    supplemental = {},
    levels = {}
  for (const [id, s] of Object.entries(stages)) {
    ;(s.isStoryOnly ? stories : required).add(id)
    levels[id] = levelKey(s.levelId || '')
  }
  const activities = table(data, 'activity').basicInfo
  for (const [category, , , s] of sources(data)) {
    const key = identity(s)
    supplemental[key] = category
    required.add(key)
    levels[key] = levelKey(s.levelId || '')
    for (const path of s.levelReplaceIds ?? []) levels['map_' + parse(path).name] = levelKey(path)
  }
  function check(reason, keys) {
    if (keys.size) errors[reason] = [...keys].sort()
  }
  check('missingNative', expected.difference(native))
  check('staleNative', native.difference(expected))
  check('missingOperations', required.difference(known))
  check('storyLeak', stories.intersection(known))
  const order = sequence(data)
  if (order !== text(sequencePath)) error('staleSequence', 'Run build_stage_order.mjs')
  const modes = {}
  for (const [, cat, group] of order.matchAll(/^  \["(\w+)","([^"]+)"/gm))
    for (const k of group.split(' ')) modes[k] = cat
  const categories = new Set([...text(join(ui, 'i18n/i18n.ts')).matchAll(/^  (\w+): \[/gm)].map((m) => m[1]))
  const files = levelFiles(data),
    resources = {},
    families = new Set(),
    status = {},
    missing = []
  function count(k) {
    status[k] = (status[k] ?? 0) + 1
  }
  for (const key of [...native.intersection(expected)].sort()) {
    const s = stages[key]
    if (!categories.has(modes[key]) && modes[key] !== 'GUIDE') error('unclassified', key)
    ;(resources[levelKey(s.levelId)] ??= []).push(key)
    families.add(familyId(key, native))
    count(modes[key] === 'DUEL' ? 'unsupported' : s.isPredefined ? 'presetCandidate' : 'customCandidate')
  }
  for (const row of rows) {
    const { id: key, category: cat, levelKey: path, parent } = row
    let want = supplemental[key]
    if (key in stages) {
      const event = key.split('_')[0],
        act = activities[event]
      want = event === 'easy' ? 'MAIN' : eventCategory(event, act?.type, act?.displayType)
    }
    if (!categories.has(cat) || (want && cat !== want)) error('wrongCategory', key)
    if (key in levels && path !== levels[key]) error('wrongResource', key)
    if (row.fileOnly && key !== 'map_' + row.zone + '_' + parse(path).name.replace(/^level_/, ''))
      error('wrongResource', key)
    if (!required.has(key) && !row.fileOnly && !(row.sourceId && key in levels)) error('obsolete', key)
    for (const field of ['parent', 'family', 'sourceId'])
      if (row[field] && !known.has(row[field])) error('orphan', [key, field])
    if (parent && modes[parent] !== cat) error('wrongParentMode', key)
    const kind = recordKind(cat, key, row.fileOnly)
    if (row.kind !== kind) error('wrongKind', key)
    if (row.preview === 'level') {
      ;(resources[path] ??= []).push(key)
      if (!files.has(path)) error('missingLevel', key)
    } else if (row.preview === 'record') missing.push(key)
    if (['asset', 'internal'].includes(kind)) count(kind)
    else {
      families.add(parent ? familyId(parent, native) : JSON.stringify([cat, row.zone, row.family || key]))
      count(row.preview === 'record' ? 'unsupported' : 'preview')
    }
  }
  const training = new Set([...files.keys()].filter((p) => /^obt\/training\/level_mechanism_[1-7]$/.test(p)))
  const unused = [...files.keys()].filter((p) => !(p in resources) && !training.has(p)).sort()
  if (training.size !== 7) error('missingTraining', training.size)
  if (coverage.baseRecords !== native.size || coverage.files !== files.size)
    error('staleCoverage', 'Incorrect base or file count')
  if (
    JSON.stringify(unused) !== JSON.stringify(coverage.unassigned) ||
    JSON.stringify(missing) !== JSON.stringify(coverage.missing) ||
    rows.length !== coverage.added
  )
    error('staleCoverage', 'Rebuild previews')
  const docs = new Set(rows.filter((r) => r.preview !== 'record').map((r) => 'stage-' + r.id + '.json'))
  check(
    'staleDocuments',
    docs.symmetricDifference(new Set(readdirSync(previews).filter((f) => /^stage-.*\.json$/.test(f)))),
  )
  const sharedLevels = Object.fromEntries(Object.entries(resources).filter(([, v]) => v.length > 1))
  return {
    native: native.size,
    supplemental: rows.length,
    families: families.size,
    training: training.size,
    excludedStories: stories.size,
    status,
    missingLevels: missing,
    unassigned: unused,
    sharedLevels,
    errors,
  }
}
if (main(import.meta.url)) {
  const opts = args({
    data: cn,
    index: 'runtime/data/resource-index.tsv',
    previews: 'runtime/data/previews-v1',
    report: 'build/catalog-audit.json',
  })
  const report = audit(opts.data, opts.index, opts.previews)
  atomic(opts.report, JSON.stringify(report, null, 2))
  console.log({
    ...report,
    sharedLevels: Object.keys(report.sharedLevels).length,
    missingLevels: report.missingLevels.length,
    unassigned: report.unassigned.length,
  })
  if (Object.keys(report.errors).length) process.exitCode = 1
}
