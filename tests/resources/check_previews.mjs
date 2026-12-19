import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { main, read } from '../../tools/catalog/data.mjs'
export function verify(folder) {
  const rows = read(join(folder, 'metadata.json')),
    report = read(join(folder, 'coverage.json'))
  assert.equal(rows.length, new Set(rows.map((r) => r.id)).size)
  assert.equal(rows.length, report.added)
  assert.equal(report.files, report.baseLevels + report.levels + report.training + report.unassigned.length)
  for (const { id, preview } of rows) {
    const path = join(folder, 'stage-' + id + '.json')
    if (preview === 'record') {
      assert(!existsSync(path) && report.missing.includes(id), id)
      continue
    }
    assert(statSync(path).size <= 1048576, id)
    const doc = read(path)
    assert(
      doc.id === id && doc.cells[0]?.length && doc.cells.every((row) => row.length === doc.cells[0].length),
      id,
    )
    if (preview === 'map') assert(!doc.events.length && !doc.enemies.length && !doc.routes.length, id)
    for (const { enemy, route } of doc.events)
      assert(enemy >= 0 && enemy < doc.enemies.length && route >= -1 && route < doc.routes.length, id)
  }
  console.log('Verified', rows.length, 'supplemental records')
}
if (main(import.meta.url)) verify(process.argv[2])
