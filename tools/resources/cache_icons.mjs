// Usage: node cache_icons.mjs class DEST | branch TABLE DEST | module TABLE DEST
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [kind, input, dest] = process.argv.slice(2)
const folder = kind === 'class' ? input : dest
if (!folder || !['class', 'branch', 'module'].includes(kind))
  throw Error('Expected class DEST, branch TABLE DEST or module TABLE DEST')
const urls = new Map()
if (kind === 'class') {
  const base =
    'https://raw.githubusercontent.com/Aceship/Arknight-Images/0b28f9562fcadbd644c6225f8f8aefbb500b4d22/classes/'
  for (const [id, name] of Object.entries({
    pioneer: 'vanguard',
    warrior: 'guard',
    tank: 'defender',
    sniper: 'sniper',
    caster: 'caster',
    medic: 'medic',
    support: 'supporter',
    special: 'specialist',
  }))
    urls.set(id, base + 'class_' + name + '.png')
} else {
  const table = JSON.parse(readFileSync(input, 'utf8').replace(/^\uFEFF/, ''))
  if (kind === 'branch') {
    for (const [key, row] of Object.entries(table.subProfDict)) {
      if (!/^[a-z]+$/.test(key)) continue
      const name = '职业分支图标_' + row.subProfessionName + '.png'
      // MediaWiki uses the first two MD5 digits for file storage.
      const hash = createHash('md5').update(name).digest('hex')
      urls.set(key, 'https://media.prts.wiki/' + hash[0] + '/' + hash.slice(0, 2) + '/' + encodeURIComponent(name))
    }
  } else
    for (const row of Object.values(table.equipDict)) {
      if (row.type !== 'ADVANCED') continue
      const key = row.typeIcon.toLowerCase()
      if (!/^[a-z0-9]+-[a-z0-9]+$/.test(key)) throw Error('Invalid icon key ' + key)
      urls.set(key, 'https://torappu.prts.wiki/assets/uniequip_type/' + key + '.png')
    }
}
mkdirSync(folder, { recursive: true })
const jobs = urls.entries()
async function worker() {
  for (const [key, url] of jobs) {
    const path = join(folder, key + '.png')
    if (existsSync(path)) continue
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw Error('HTTP ' + response.status)
      const chunks = []
      let bytes = 0
      for await (const chunk of response.body) {
        bytes += chunk.length
        if (bytes > 65536) throw Error('Icon too large')
        chunks.push(chunk)
      }
      const data = Buffer.concat(chunks)
      if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('Invalid PNG')
      writeFileSync(path, data, { flag: 'wx' })
    } catch (error) {
      console.warn(key, error.message)
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
const missing = [...urls.keys()].filter((key) => !existsSync(join(folder, key + '.png')))
console.log(urls.size - missing.length, 'of', urls.size, 'icons available')
if (missing.length) {
  console.warn('Missing:', ...missing)
  if (kind === 'class') process.exitCode = 1
}
