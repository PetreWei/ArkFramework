import { statSync } from 'node:fs'
import { join } from 'node:path'
import { args, atomic, characters, main, table } from './data.mjs'

export function* records(data) {
  const stages = table(data, 'stage').stages
  for (const id of Object.keys(stages).sort()) {
    const s = stages[id]
    if (!s.levelId || !s.code || s.isStoryOnly) continue
    if (!statSync(join(data, 'levels', s.levelId + '.json'), { throwIfNoEntry: false })?.isFile()) continue
    yield ['S', id, s.name, s.code, s.stageType, '0']
  }
  const chars = characters(data)
  for (const id of Object.keys(chars).sort()) {
    const c = chars[id]
    if (id.startsWith('char_') && !c.isNotObtainable)
      yield ['C', id, c.name, c.displayNumber, c.profession, String(c.rarity).replace(/^TIER_/, '')]
  }
}

export function generate(data, output) {
  const rows = [...records(data)]
  const stages = rows.filter((r) => r[0] === 'S').length,
    chars = rows.length - stages
  if (!stages || !chars) throw Error('Missing stages or characters')
  const lines = [['ark-resources-v1', stages, chars].join('\t')]
  for (const row of rows) {
    const fields = row.map((value) => value || '')
    if (
      fields.some((v, i) => Buffer.byteLength(v) >= [2, 128, 256, 128, 64, 2][i] || /[\r\n\t\0]/.test(v)) ||
      !/^\d+$/.test(fields[5]) ||
      Number(fields[5]) > 6
    )
      throw Error('Invalid resource index row ' + row[1])
    lines.push(fields.join('\t'))
  }
  atomic(output, lines.join('\n') + '\n')
  return rows
}
if (main(import.meta.url)) {
  const { data, output } = args({ data: undefined, output: undefined })
  console.log(generate(data, output).length, 'resources')
}
