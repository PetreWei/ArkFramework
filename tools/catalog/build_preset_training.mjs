import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { args, cn, main, read, table, write } from './data.mjs'
import { identity, levelKey, sources } from './build_previews.mjs'

export function build(data) {
  const frames = table(data, 'favor').favorFrames.map((f) => f.data)
  function member(unit) {
    const inst = unit.inst,
      mod = unit.uniEquipIds?.[0]
    const equipment = mod?.key?.startsWith('uniequip_001_') ? null : mod
    const skill = (unit.skillIndex ?? -1) + 1
    const trust = (frames.findLast((f) => f.favorPoint <= (inst.favorPoint ?? 0)) ?? frames[0]).percent
    return {
      id: inst.characterKey,
      elite: Number(String(inst.phase).split('_').at(-1)),
      level: inst.level,
      potential: (inst.potentialRank ?? 0) + 1,
      trust,
      skill,
      skillLevel: skill ? (unit.mainSkillLvl ?? 1) : 0,
      module: equipment?.key ?? '',
      moduleLevel: equipment?.level ?? 0,
    }
  }
  const rows = {}
  function collect(key, stage, hard = false) {
    if (!stage.levelId) return
    const path = join(data, 'levels', levelKey(stage.levelId) + '.json')
    if (!existsSync(path)) return
    const level = read(path)
    const fixed = (hard ? level.hardPredefines : null) ?? level.predefines ?? {}
    const builds = ['characterInsts', 'characterCards']
      .flatMap((k) => fixed[k] ?? [])
      .filter((u) => u.inst?.characterKey)
      .map(member)
    if (builds.length) rows[key] ??= builds
  }
  for (const [key, s] of Object.entries(table(data, 'stage').stages))
    if (s.isPredefined || /(^|-)TR-/.test(s.code)) collect(key, s, s.difficulty === 'FOUR_STAR')
  for (const [cat, , , s] of sources(data)) if (cat === 'STORY' || s.isPredefined) collect(identity(s), s)
  for (const [key, s] of Object.entries(table(data, 'story_review_meta').trainingCampData.stageData))
    collect(key, s)
  return rows
}
if (main(import.meta.url)) {
  const { data, output } = args({ data: cn, output: undefined })
  mkdirSync(output, { recursive: true })
  write(join(output, 'metadata.json'), build(data))
}
