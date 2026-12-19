import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { table, write } from './data.mjs'

export const stripTags = (text) => text.replace(/<(?:[@$][^>]*|\/[^>]*)>/g, '')
function parseScript(source, speakers) {
  const lines = []
  for (let row of source.replace(/\\\s*\r?\n\s*/g, ' ').split(/\r?\n/)) {
    row = row.trim()
    if (!row || row.startsWith('//') || row.startsWith('#')) continue
    const [, command, args, body] = row.match(/^\[(\w+)(.*?)\]\s*(.*)$/) ?? [null, '', '', row]
    const kind = command.toLowerCase()
    if (!['', 'name', 'tutorial', 'popupdialog', 'decision', 'multiline'].includes(kind)) continue
    const attrs = {}
    for (const [, k, a, b] of (command + args).matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|([^,\s)]+))/g))
      attrs[k.toLowerCase()] = a ?? b
    const line = {}
    let text = body
    if (kind === 'decision') {
      text = (attrs.options ?? '').replaceAll(';', '\n')
      line.choice = true
    }
    if (['tutorial', 'popupdialog'].includes(kind)) {
      line.hint = true
      const avatar = attrs.dialoghead?.replace(/^\$avatar_/, '')
      if (speakers.has(avatar)) line.speaker = speakers.get(avatar)
      const focus = ['x', 'y', 'width', 'height'].map((k) => attrs['focus' + k])
      if (focus.every((v) => /^-?\d+(?:\.\d+)?$/.test(v))) {
        line.focus = focus.map(Number)
        line.circle = attrs.focusstyle === 'HighlightCircle'
        line.anchor = attrs.anchor ?? 'Center'
      }
    }
    if (attrs.name) line.speaker = stripTags(attrs.name)
    text = text.replaceAll('\\n', '\n').trim()
    if (text) lines.push({ ...line, parts: text.split(/<@tu\.kw>(.*?)<\/>/).map(stripTags) })
  }
  return lines
}

export class Briefings {
  roots = new Map()
  cache = new Map()
  events = new Map()
  constructor(data, out) {
    this.out = out
    for (const { trigger, id, disabled } of Object.values(table(data, 'story'))) {
      const phase = { BEFORE_BATTLE: 'before', AFTER_BATTLE: 'after' }[trigger?.type]
      if (!phase || disabled || trigger.useRegex) continue
      if (!this.events.has(trigger.key)) this.events.set(trigger.key, [])
      this.events.get(trigger.key).push({ phase, key: id })
    }
  }
  locale(lang, data, chars) {
    const speakers = new Map()
    for (const [key, v] of Object.entries(chars))
      if (/^char_[^_]+_/.test(key)) speakers.set(key.replace(/^char_[^_]+_/, ''), v.name)
    this.roots.set(lang, { data, speakers })
  }
  scripts(key) {
    if (this.cache.has(key)) return this.cache.get(key)
    const files = {}
    if (!key || !/^(?!\/)[\w/-]+$/.test(key)) return files
    const token = createHash('sha256').update(key).digest('hex').slice(0, 24)
    for (const [lang, { data, speakers }] of this.roots) {
      const file = join(data, 'story', key + '.txt')
      if (!existsSync(file)) continue
      const lines = parseScript(readFileSync(file, 'utf8'), speakers)
      if (lines.length) {
        files[lang] = 'brief-' + lang + '-' + token
        write(join(this.out, 'stage-' + files[lang] + '.json'), { lines })
      }
    }
    this.cache.set(key, files)
    return files
  }
  stage(stage, level) {
    const events = []
    level.waves?.forEach((w, wi) =>
      w.fragments?.forEach((f, fi) => {
        for (const a of f.actions ?? [])
          if (a?.actionType === 'STORY' && a.key)
            events.push({ phase: 'during', key: a.key, wave: wi + 1, fragment: fi + 1, delay: a.preDelay || 0 })
      }),
    )
    return events
      .concat(this.events.get(stage) ?? [])
      .map((e) => ({ ...e, files: this.scripts(e.key) }))
      .filter((e) => Object.keys(e.files).length)
  }
}
