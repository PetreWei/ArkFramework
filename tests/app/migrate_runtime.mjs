import assert from 'node:assert/strict'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { files, put, repo, run, temporary } from '../temp.mjs'

temporary((base) => {
  const old = join(base, 'old runtime'),
    target = join(base, 'new runtime')
  const read = (name) => readFileSync(join(target, name), 'utf8')
  const migrate = (expected) =>
    run(
      process.argv[2],
      ['-Dsource=' + old, '-Dtarget=' + target, '-P', join(repo, 'cmake/migrate-runtime.cmake')],
      { expected },
    )
  for (const dir of [old, target]) put(dir, 'ArkFramework.dll')
  put(old, 'workspace.ini', 'first')
  put(old, 'web-editor-request.json', 'stale')
  put(old, 'config/web-draft.json', 'second')
  put(old, 'config/native-battle-draft.json.bak', 'backup')
  put(old, 'native-battle.log', 'log')
  put(old, 'resource-index.tsv', 'old')
  put(target, 'data/resource-index.tsv', 'new')
  put(old, 'workspace.db', 'offline fixture')
  const journal = put(old, 'workspace.db-journal')
  migrate('failure')
  assert(!existsSync(join(target, 'workspace.db')))
  unlinkSync(journal)
  const conflict = put(target, 'config/web-draft.json', 'conflict')
  migrate('failure')
  assert.equal(read('config/web-draft.json'), 'conflict')
  for (const file of ['workspace.db', 'config/workspace.ini']) assert(!existsSync(join(target, file)))
  unlinkSync(conflict)
  migrate()
  migrate()
  assert.equal(read('workspace.db'), 'offline fixture')
  assert.equal(read('data/resource-index.tsv'), 'new')
  assert.equal(read('config/web-draft.json'), 'second')
  assert(!files(target).some((file) => file.endsWith('web-editor-request.json')))
  assert(!existsSync(join(target, 'config/native-battle-draft.json.bak')))
  assert.equal(read('logs/native-battle.log'), 'log')
  assert.equal(read('config/workspace.ini'), 'first')
  put(target, 'config/workspace.ini', 'changed')
  assert.match(migrate('failure').stderr, /Conflict/)
  assert.equal(read('config/workspace.ini'), 'changed')
  assert.equal(readFileSync(join(old, 'workspace.ini'), 'utf8'), 'first')
})
