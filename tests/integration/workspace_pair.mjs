import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { repo, run, temporary } from '../temp.mjs'

const [host, provider, data] = process.argv.slice(2)
temporary((base) => {
  const exe = join(base, 'ArkFramework.exe')
  const target = join(base, 'runtime/data')
  mkdirSync(target, { recursive: true })
  copyFileSync(host, exe)
  copyFileSync(provider, join(base, 'ArkWorkspace.dll'))
  for (const name of ['resource-index.tsv', 'enemy-index.json']) copyFileSync(join(data, name), join(target, name))
  run(exe, ['--check-workspace'])
  const db = new DatabaseSync(join(base, 'runtime/workspace.db'), { readOnly: true })
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3)
    assert.equal(db.prepare('SELECT count(*) AS n FROM squads').get().n, 0)
  } finally {
    db.close()
  }
  run(exe, ['--check-workspace'], { expected: 2, timeout: 10000 })
}, repo)
