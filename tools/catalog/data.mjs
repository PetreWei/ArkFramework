import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const root = resolve(import.meta.dirname, '../..')
export const cn = '../ArknightsGameData/zh_CN/gamedata'
export const locales = '../ArknightsGameData-i18n'
export const main = (url) => resolve(process.argv[1] ?? '') === fileURLToPath(url)
export const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
export const table = (data, name) => read(join(data, 'excel', name + '_table.json'))
export const write = (file, value) => writeFileSync(file, JSON.stringify(value))
export const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
export function args(defaults) {
  const options = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, { type: 'string', default: value }]),
  )
  const { values } = parseArgs({ options: { ...options, help: { type: 'boolean' } } })
  if (values.help) {
    console.log(
      process.argv[1],
      Object.keys(defaults)
        .map((k) => '--' + k + ' ' + (defaults[k] ?? 'PATH'))
        .join(' '),
    )
    process.exit(0)
  }
  for (const key in defaults) if (!values[key]) throw Error('Missing --' + key)
  return values
}
export function atomic(file, text) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, text, { flag: 'wx' })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
}
export function fresh(folder) {
  if (existsSync(folder)) throw Error('Choose an unused output directory: ' + folder)
  mkdirSync(folder, { recursive: true })
}
export function characters(data) {
  return Object.assign(table(data, 'character'), table(data, 'char_patch').patchChars)
}
