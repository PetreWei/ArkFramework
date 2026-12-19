import { join } from 'node:path'
import { table, write } from './data.mjs'
import { stripTags } from './briefing.mjs'
export const clean = (text) =>
  stripTags(text || '')
    .replaceAll('\\n', '\n')
    .trim()
export const elite = (gate) =>
  Number(
    String(gate?.phase ?? 0)
      .split('_')
      .at(-1),
  )
function describe(row, field = 'description') {
  const values = new Map(Object.values(row.blackboard ?? {}).map((b) => [b.key.toLowerCase(), b.value]))
  return clean(row[field]).replace(/\{(-?)([^{}:]+)(?::([^{}]*))?\}/g, (_, sign, key, fmt) => {
    const value = values.get(key.toLowerCase())
    if (typeof value !== 'number') return '—'
    const percent = fmt?.includes('%')
    const n = value * (sign ? -1 : 1) * (percent ? 100 : 1)
    return Number(n.toPrecision(6)) + (percent ? '%' : '')
  })
}
function candidates(group, field) {
  const result = []
  for (const row of Object.values(group?.candidates ?? {})) {
    if (row.isHideTalent || row.tokenKey) continue
    const text =
      ['description', 'overrideDescripton', 'additionalDescription']
        .map((k) => describe(row, k))
        .filter(Boolean)
        .join('\n') || describe(row, 'upgradeDescription')
    if (!text) continue
    const meta = {}
    if (field === 'overrideTraitDataBundle') meta.trait = row.overrideDescripton ? 'replace' : 'append'
    if (field === 'addOrOverrideTalentDataBundle' && row.talentIndex >= 0) meta.talent = row.talentIndex
    if (row.rangeId) meta.range = row.rangeId
    result.push({
      ...meta,
      elite: elite(row.unlockCondition),
      level: row.unlockCondition?.level ?? 1,
      potential: (row.requiredPotentialRank ?? 0) + 1,
      name: row.name ?? null,
      text,
    })
  }
  return result
}
function skill(row) {
  const sp = row.spData ?? {}
  return {
    name: row.name ?? null,
    text: describe(row),
    sp: sp.spCost ?? null,
    initial: sp.initSp ?? null,
    duration: row.duration ?? null,
    mode: row.skillType ?? null,
    recovery: sp.spType ?? null,
    charges: sp.maxChargeTime ?? null,
  }
}
export function inspection(data, lang, out, chars, enemies) {
  const skills = table(data, 'skill'),
    modules = table(data, 'battle_equip'),
    equip = table(data, 'uniequip').charEquip
  const buckets = {}
  function add(key, value) {
    const i = Array.from(key).reduce((sum, c) => sum + c.codePointAt(0), 0) % 128
    ;(buckets[i] ??= {})[key] = value
  }
  for (const [key, char] of Object.entries(chars)) {
    if (!/^(char|trap)_/.test(key)) continue
    const levels = Object.values(char.skills ?? {}).map((s) =>
      Object.values(skills[s.skillId]?.levels ?? {}).map(skill),
    )
    if (key.startsWith('trap_')) {
      add(key, { name: char.name, text: describe(char), skills: levels.flatMap((s) => s.slice(0, 1)) })
      continue
    }
    const ranks = {}
    for (const mid of Object.values(equip[key] ?? {})) {
      ranks[mid] = Object.values(modules[mid]?.phases ?? {}).map((phase) =>
        Object.values(phase.parts ?? {})
          .filter((p) => !p.isToken)
          .flatMap((p) =>
            ['overrideTraitDataBundle', 'addOrOverrideTalentDataBundle']
              .map((field) => candidates(p[field], field))
              .filter((rows) => rows.length),
          ),
      )
    }
    add(key, {
      text: describe(char),
      traits: candidates(char.trait),
      talents: Object.values(char.talents ?? {}).map((t) => candidates(t)),
      skills: levels,
      modules: ranks,
    })
  }
  for (const [key, enemy] of Object.entries(enemies)) {
    const parts = Object.values(enemy.abilityList ?? {})
      .filter((a) => a.text)
      .map((a) => ({ title: a.textFormat === 'TITLE', text: describe(a, 'text') }))
    add(key, { text: describe(enemy), parts })
  }
  for (const [i, rows] of Object.entries(buckets))
    write(join(out, 'stage-inspect-' + lang + '-' + i + '.json'), rows)
}
