import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'

export const repo = resolve(import.meta.dirname, '..')

export function temporary(test, parent = tmpdir()) {
  const root = mkdtempSync(join(parent, 'ark-test-'))
  try {
    test(root)
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 6 })
  }
}

export function put(root, name, data = '') {
  const file = join(root, name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data)
  return file
}

export function files(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .split(sep)
        .join('/'),
    )
    .sort()
}

export function run(command, args, { expected = 0, ...options } = {}) {
  const result = spawnSync(command, args, { timeout: 30000, windowsHide: true, encoding: 'utf8', ...options })
  if (result.error) throw result.error
  assert.equal(result.signal, null)
  assert(Number.isInteger(result.status))
  const message = [command, result.stderr, result.stdout].join('\n')
  if (expected === 'failure') assert.notEqual(result.status, 0, message)
  else assert.equal(result.status, expected, message)
  return result
}
