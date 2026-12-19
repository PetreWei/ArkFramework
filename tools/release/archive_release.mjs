// Only copy the verified allowlist. Never archive the live runtime directory.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const [cmake, root, ...names] = process.argv.slice(2)
const target = resolve(root) + '.zip'
const temp = mkdtempSync(join(tmpdir(), 'ark-archive-'))
const stage = join(temp, 'stage'),
  check = join(temp, 'check'),
  zip = join(temp, 'release.zip')
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const tar = (cwd, ...args) => execFileSync(cmake, ['-E', 'tar', ...args], { cwd, windowsHide: true })
try {
  const folders = ['data', 'config', 'logs', 'cache'].map((name) => 'runtime/' + name)
  for (const dir of folders) mkdirSync(join(stage, dir), { recursive: true })
  const files = [...names, 'SHA256SUMS']
  for (const name of files) {
    assert(/^[\w.-]+(?:\/[\w.-]+)*$/.test(name) && !name.split('/').includes('..') && !name.startsWith('-'))
    mkdirSync(dirname(join(stage, name)), { recursive: true })
    copyFileSync(join(root, name), join(stage, name), constants.COPYFILE_EXCL)
  }
  tar(stage, 'cf', zip, '--format=zip', ...folders, ...files)
  mkdirSync(check)
  tar(check, 'xf', zip)
  const expected = names
    .sort()
    .map((name) => hash(join(check, name)) + '  ' + name + '\n')
    .join('')
  assert.equal(readFileSync(join(check, 'SHA256SUMS'), 'utf8').replaceAll('\r\n', '\n'), expected)
  copyFileSync(zip, target, constants.COPYFILE_EXCL)
  try {
    writeFileSync(target + '.sha256', hash(target) + '  ' + basename(target) + '\n', { flag: 'wx' })
  } catch (error) {
    rmSync(target)
    throw error
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 6 })
}
