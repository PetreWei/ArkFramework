import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { files, put, repo, run, temporary } from '../temp.mjs'

const cmake = process.argv[2]
const hash = (data) => createHash('sha256').update(data).digest('hex')
temporary((cwd) => {
  const root = join(cwd, 'test release')
  const names = [
    'ArkFramework.exe',
    'LICENSE',
    'licenses/MinHook.txt',
    'licenses/VUE-LICENSE.txt',
    'licenses/cpp-httplib.txt',
    'runtime/ArkBootstrap.dll',
    'runtime/ArkFramework.dll',
    'runtime/plugins/ArkAnalytics.dll',
  ]
  for (const name of names) put(root, name, name)
  const check = (expected) =>
    run(cmake, ['-Doutput=test release', '-P', join(repo, 'cmake/verify-release.cmake')], { cwd, expected })
  const archive = (expected) =>
    run(process.execPath, [join(repo, 'tools/release/archive_release.mjs'), cmake, root, ...names], { expected })
  const zip = root + '.zip',
    checksum = zip + '.sha256',
    manifest = join(root, 'SHA256SUMS')
  check('failure')
  assert(!existsSync(manifest))
  const original = names
    .sort()
    .map((n) => hash(n) + '  ' + n + '\n')
    .join('')
  put(root, 'SHA256SUMS', original)
  check()
  for (const eol of ['\n', '\r\n']) {
    const text = original.replaceAll('\n', eol)
    put(root, 'SHA256SUMS', text)
    const extra = put(root, 'runtime/workspace.db')
    archive()
    archive('failure')
    unlinkSync(extra)
    const dir = join(cwd, 'check-' + eol.length)
    mkdirSync(dir)
    run(cmake, ['-E', 'tar', 'xf', zip], { cwd: dir })
    assert.deepEqual(files(dir), [...names, 'SHA256SUMS'].sort())
    assert.equal(readFileSync(join(dir, 'SHA256SUMS'), 'utf8'), text)
    assert(existsSync(join(dir, 'runtime/data')))
    assert.equal(readFileSync(checksum, 'utf8').split('  ')[0], hash(readFileSync(zip)))
    unlinkSync(zip)
    unlinkSync(checksum)
  }
  put(root, 'SHA256SUMS', original)
  for (const name of [
    'ArkWorkspace.dll',
    'runtime/workspace.db',
    'runtime/workspace.db-wal',
    'runtime/plugins/ArkOperation.dll',
    'runtime/private.json',
    'debug.pdb',
  ]) {
    const extra = put(root, name)
    check('failure')
    unlinkSync(extra)
  }
  put(root, 'LICENSE', 'tamper')
  archive('failure')
  assert(!existsSync(zip) && !existsSync(checksum))
  check('failure')
  assert.equal(readFileSync(manifest, 'utf8'), original)
  unlinkSync(join(root, 'LICENSE'))
  check('failure')
})
